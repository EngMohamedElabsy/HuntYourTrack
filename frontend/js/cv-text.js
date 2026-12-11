/* Reading a CV in the browser, and scoring it with text.
 *
 * The matching service takes text (POST /cv/analyze with {"text": "..."}), so the text
 * has to come out of the file here, on the visitor's machine, before anything is sent.
 *   .txt / .md / .csv : read as UTF-8.
 *   .docx             : the words live in word/document.xml inside the zip; inflated natively.
 *   .pdf              : the text operators are pulled out of the content streams, inflating
 *                       FlateDecode streams with the platform's own DecompressionStream.
 * A PDF can genuinely carry no text (a scan), and then this says so instead of guessing.
 * Nothing here invents a score: when the service does not answer, the caller is told.
 */
(function () {
  'use strict';

  var API = (function () {
    var b = window.HYT_API_BASE;
    if (b === undefined || b === null || b === '') b = '/api/v1';
    return String(b).replace(/\/+$/, '');
  })();

  function apiBase() {
    var b = window.HYT_API_BASE;
    if (b === undefined || b === null || b === '') b = '/api/v1';
    return String(b).replace(/\/+$/, '');
  }

  function readAsText(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result || '')); };
      r.onerror = function () { reject(new Error('read')); };
      r.readAsText(file);
    });
  }

  function readAsBytes(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(new Uint8Array(r.result)); };
      r.onerror = function () { reject(new Error('read')); };
      r.readAsArrayBuffer(file);
    });
  }

  function inflate(bytes, format) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('no-inflate'));
    function attempt(data) {
      try {
        var stream = new Blob([data]).stream().pipeThrough(new DecompressionStream(format));
        return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
      } catch (e) {
        return Promise.reject(e);
      }
    }
    // a stream often carries a byte or two of padding before its endstream marker
    return attempt(bytes)
      .catch(function () { return attempt(bytes.subarray(0, Math.max(0, bytes.length - 1))); })
      .catch(function () { return attempt(bytes.subarray(0, Math.max(0, bytes.length - 2))); });
  }

  function latin1(bytes) {
    var out = '';
    var step = 8192;
    for (var i = 0; i < bytes.length; i += step) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + step, bytes.length)));
    }
    return out;
  }

  /* ── docx ─────────────────────────────────────────────────────────────── */

  function zipEntry(buf, name) {
    var u8 = new Uint8Array(buf);
    var dv = new DataView(buf);
    var eocd = -1;
    for (var i = u8.length - 22; i >= 0 && i > u8.length - 66000; i--) {
      if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 0x05 && u8[i + 3] === 0x06) { eocd = i; break; }
    }
    if (eocd < 0) return null;
    var count = dv.getUint16(eocd + 10, true);
    var off = dv.getUint32(eocd + 16, true);
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(off, true) !== 0x02014b50) return null;
      var method = dv.getUint16(off + 10, true);
      var compSize = dv.getUint32(off + 20, true);
      var nameLen = dv.getUint16(off + 28, true);
      var extraLen = dv.getUint16(off + 30, true);
      var commentLen = dv.getUint16(off + 32, true);
      var localOff = dv.getUint32(off + 42, true);
      var entryName = new TextDecoder().decode(u8.subarray(off + 46, off + 46 + nameLen));
      if (entryName === name) {
        var lNameLen = dv.getUint16(localOff + 26, true);
        var lExtraLen = dv.getUint16(localOff + 28, true);
        var start = localOff + 30 + lNameLen + lExtraLen;
        return { method: method, data: u8.subarray(start, start + compSize) };
      }
      off += 46 + nameLen + extraLen + commentLen;
    }
    return null;
  }

  function xmlToText(xml) {
    return xml
      .replace(/<w:p[ >]/g, '\n<w:p ')
      .replace(/<w:br\/>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function docxText(file) {
    return readAsBytes(file).then(function (bytes) {
      var entry = zipEntry(bytes.buffer, 'word/document.xml');
      if (!entry) throw new Error('docx:shape');
      var body = entry.method === 0 ? Promise.resolve(entry.data) : inflate(entry.data, 'deflate-raw');
      return body.then(function (data) { return xmlToText(new TextDecoder().decode(data)); });
    });
  }

  /* ── pdf ──────────────────────────────────────────────────────────────── */

  function hexToStr(hex) {
    var out = '';
    for (var i = 0; i + 4 <= hex.length; i += 4) {
      var c = parseInt(hex.substr(i, 4), 16);
      if (c) out += String.fromCharCode(c);
    }
    if (hex.length % 4) {
      var last = parseInt(hex.substr(hex.length - (hex.length % 4)), 16);
      if (last) out += String.fromCharCode(last);
    }
    return out;
  }

  // the font's own code -> character table, as every PDF export carries for embedded fonts
  function parseCMaps(text, map1, map2) {
    var m;
    var reChar = /beginbfchar([\s\S]*?)endbfchar/g;
    while ((m = reChar.exec(text))) {
      var pair = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g, p;
      while ((p = pair.exec(m[1]))) {
        var code = parseInt(p[1], 16);
        var uni = hexToStr(p[2]);
        if (!uni) continue;
        if (p[1].length <= 2) map1[code] = uni; else map2[code] = uni;
      }
    }
    var reRange = /beginbfrange([\s\S]*?)endbfrange/g;
    while ((m = reRange.exec(text))) {
      var re3 = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([\s\S]*?)\])/g, r;
      while ((r = re3.exec(m[1]))) {
        var lo = parseInt(r[1], 16), hi = parseInt(r[2], 16);
        var wide = r[1].length > 2;
        var target = wide ? map2 : map1;
        if (hi < lo || hi - lo > 65535) continue;
        if (r[3] !== undefined) {
          var base = parseInt(r[3], 16);
          var width = r[3].length;
          for (var c = lo; c <= hi; c++) {
            var v = base + (c - lo);
            var hx = v.toString(16);
            while (hx.length < width) hx = '0' + hx;
            target[c] = hexToStr(hx);
          }
        } else if (r[4] !== undefined) {
          var items = r[4].match(/<([0-9A-Fa-f]+)>/g) || [];
          for (var i = 0; i < items.length; i++) {
            target[lo + i] = hexToStr(items[i].replace(/[<>]/g, ''));
          }
        }
      }
    }
  }

  function decodeHits(hex, map1, map2) {
    var width = Object.keys(map2).length > Object.keys(map1).length ? 2 : 1;
    var map = width === 2 ? map2 : map1;
    var hits = 0;
    for (var i = 0; i + width * 2 <= hex.length; i += width * 2) {
      if (map[parseInt(hex.substr(i, width * 2), 16)]) hits++;
    }
    return hits;
  }

  function decodeHex(hex, map1, map2) {
    hex = hex.replace(/[^0-9A-Fa-f]/g, '');
    if (!hex.length) return '';
    function run(width) {
      var map = width === 2 ? map2 : map1;
      var out = '', hits = 0, total = 0;
      for (var i = 0; i + width * 2 <= hex.length; i += width * 2) {
        total++;
        var code = parseInt(hex.substr(i, width * 2), 16);
        if (map[code]) { out += map[code]; hits++; }
      }
      return { out: out, ratio: total ? hits / total : 0 };
    }
    var two = run(2);
    var one = run(1);
    if (two.ratio > 0.5 && two.ratio >= one.ratio) return two.out;
    if (one.ratio > 0.5) return one.out;
    if (two.out.length) return two.out;
    return one.out;
  }

  /* One code -> character table per font object.
   *
   * A PDF that bolds a heading embeds a second font, and each embedded subset numbers its
   * glyphs from 1 again. One table for the whole file therefore decodes the body with the
   * last font's characters: a CV exported from Word or LibreOffice came back as
   * "PRUD yEsSQLEsXGcOA" for "Python, SQL, Excel" and scored nothing, while the same text
   * with no bold read perfectly. So read each font's own /ToUnicode table, and follow the
   * Tf operator, which names the font the next run of text is drawn in.
   *
   * The merged table is kept as the fallback: a file whose fonts cannot be resolved still
   * decodes the way it did before, rather than losing its text entirely. */
  function objectRanges(raw) {
    var out = [];
    var re = /(\d+)\s+0\s+obj/g;
    var m;
    while ((m = re.exec(raw))) out.push({ id: m[1], at: m.index });
    return out;
  }

  function rangeOf(starts, id) {
    for (var i = 0; i < starts.length; i++) {
      if (starts[i].id !== id) continue;
      return { from: starts[i].at, to: i + 1 < starts.length ? starts[i + 1].at : Infinity };
    }
    return null;
  }

  function fontTables(raw, streams, texts) {
    var merged = { map1: {}, map2: {} };
    var byName = new Map();
    var byObject = {};
    var starts = objectRanges(raw);
    var dicts = {};
    var resourceDicts = [];
    for (var i = 0; i < starts.length; i++) {
      var body = raw.slice(starts[i].at, i + 1 < starts.length ? starts[i + 1].at : raw.length);
      // a resources object names the font dictionary indirectly: /Font 20 0 R
      var ind = /\/Font\s+(\d+)\s+0\s+R/.exec(body);
      if (ind) resourceDicts.push(ind[1]);
      // the font dictionary itself: <</F1 14 0 R/F2 9 0 R/F3 19 0 R>>
      var inner = /^[\s\S]*?<<([\s\S]*?)>>/.exec(body);
      if (inner && /^\s*(\/[^\s\/<>\[\]()]+\s+\d+\s+0\s+R\s*)+$/.test(inner[1])) {
        var names = {};
        var refs = /\/([^\s\/<>\[\]()]+)\s+(\d+)\s+0\s+R/g;
        var r;
        while ((r = refs.exec(inner[1]))) names[r[1]] = r[2];
        dicts[starts[i].id] = names;
      }
      if (!/\/Type\s*\/Font/.test(body)) continue;
      var uni = /\/ToUnicode\s+(\d+)\s+0\s+R/.exec(body);
      if (uni) byObject[starts[i].id] = uni[1];
    }
    var sources = resourceDicts.length ? resourceDicts : Object.keys(dicts);
    sources.forEach(function (id) {
      var names = dicts[id];
      if (!names) return;
      Object.keys(names).forEach(function (name) { byName.set(name, names[name]); });
    });
    Object.keys(byObject).forEach(function (fontId) {
      var range = rangeOf(starts, byObject[fontId]);
      if (!range) { delete byObject[fontId]; return; }
      var table = { map1: {}, map2: {} };
      for (var s = 0; s < streams.length; s++) {
        if (!texts[s] || streams[s].at < range.from || streams[s].at >= range.to) continue;
        parseCMaps(texts[s], table.map1, table.map2);
      }
      if (Object.keys(table.map1).length || Object.keys(table.map2).length) byObject[fontId] = table;
      else delete byObject[fontId];
    });
    // the whole file's tables, merged: what this reader used before, kept as the fallback
    texts.forEach(function (t) { if (t) parseCMaps(t, merged.map1, merged.map2); });
    return { merged: merged, byName: byName, byObject: byObject };
  }

  /* A run of text is drawn in one font, so the table that explains most of its codes is
   * the font it was drawn in. That is the answer even when the resource names could not be
   * resolved, which is why it is tried before the merged table. */
  function bestFontText(hex, tables) {
    var best = null;
    var bestHits = 0;
    Object.keys(tables.byObject).forEach(function (id) {
      var table = tables.byObject[id];
      var hits = decodeHits(hex, table.map1, table.map2);
      if (hits > bestHits) { bestHits = hits; best = decodeHex(hex, table.map1, table.map2); }
    });
    return bestHits ? best : null;
  }

  function decodeWith(hex, table, tables) {
    if (table) {
      var own = decodeHex(hex, table.map1, table.map2);
      if (own) return own;
    }
    var best = bestFontText(hex, tables);
    if (best) return best;
    return tables.merged ? decodeHex(hex, tables.merged.map1, tables.merged.map2) : '';
  }

  function unescapePdf(s) {
    return s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, function (m, g) {
      if (g === 'n') return '\n';
      if (g === 'r') return '\r';
      if (g === 't') return '\t';
      if (g === 'b') return '\b';
      if (g === 'f') return '\f';
      if (g === '(' || g === ')' || g === '\\') return g;
      return String.fromCharCode(parseInt(g, 8));
    });
  }

  // walk a content stream and take the text out, in the order it is drawn
  function textFromContent(txt, tables) {
    // a caller that hands over one map for the file (the old shape) still works
    if (tables && tables.map1 && !tables.merged) tables = { merged: tables, byName: new Map(), byObject: {} };
    var active = null;
    var pendingFont = null;
    var out = '';
    var i = 0;
    var n = txt.length;
    var inArray = false;
    var nums = [];
    function newline() { if (out && out.slice(-1) !== '\n') out += '\n'; }
    function space() { if (out && out.slice(-1) !== ' ' && out.slice(-1) !== '\n') out += ' '; }
    while (i < n) {
      var ch = txt[i];
      if (ch === '(') {
        var j = i + 1, depth = 1, buf = '';
        while (j < n && depth > 0) {
          var c = txt[j];
          if (c === '\\') { buf += c + (txt[j + 1] || ''); j += 2; continue; }
          if (c === '(') depth++;
          else if (c === ')') { depth--; if (!depth) break; }
          buf += c;
          j++;
        }
        out += unescapePdf(buf);
        i = j + 1;
        continue;
      }
      if (ch === '<' && txt[i + 1] !== '<') {
        var close = txt.indexOf('>', i);
        if (close < 0) break;
        out += decodeWith(txt.slice(i + 1, close), active, tables);
        i = close + 1;
        continue;
      }
      if (ch === '/') {
        // a name token: the font a following Tf selects
        var name = /^\/([^\s\/<>\[\]()]+)/.exec(txt.substr(i, 64));
        if (name) { pendingFont = name[1]; i += name[0].length; continue; }
      }
      if (ch === '[') { inArray = true; i++; continue; }
      if (ch === ']') { inArray = false; i++; continue; }
      var num = /^[+-]?(\d+\.?\d*|\.\d+)/.exec(txt.substr(i, 16));
      if (num) {
        var v = parseFloat(num[0]);
        // inside a TJ array a wide negative kern is the gap between words
        if (inArray) { if (v <= -200) space(); }
        else { nums.push(v); if (nums.length > 8) nums.shift(); }
        i += num[0].length;
        continue;
      }
      var op = txt.substr(i, 2);
      if (op === 'Td' || op === 'TD') {
        // a Td is often just the advance of the run before it, so only a vertical
        // move means a new line; a word gap is either a space glyph or a wide kern
        var ty = nums.length ? nums[nums.length - 1] : 0;
        if (Math.abs(ty) > 0.5) newline();
        nums = [];
        i += 2;
        continue;
      }
      if (op === 'Tm' || op === 'T*' || op === 'ET') {
        newline();
        nums = [];
        i += 2;
        continue;
      }
      if (op === 'Tf') {
        // /F2 11 Tf: everything drawn from here is in that font, with that font's table
        var fontId = pendingFont ? tables.byName.get(pendingFont) : null;
        active = fontId && tables.byObject[fontId] ? tables.byObject[fontId] : null;
        nums = [];
        i += 2;
        continue;
      }
      if (ch === "'" || ch === '"') { newline(); nums = []; i++; continue; }
      i++;
    }
    return out;
  }

  function pdfText(file) {
    return readAsBytes(file).then(function (bytes) {
      var raw = latin1(bytes);
      var jobs = [];
      var idx = 0;
      var streams = [];
      while (true) {
        var start = raw.indexOf('stream', idx);
        if (start < 0) break;
        var end = raw.indexOf('endstream', start);
        if (end < 0) break;
        var head = raw.slice(Math.max(0, start - 600), start);
        var dataStart = start + 6;
        if (raw[dataStart] === '\r') dataStart++;
        if (raw[dataStart] === '\n') dataStart++;
        var chunk = bytes.subarray(dataStart, end);
        var flate = /\/FlateDecode/.test(head);
        streams.push({ flate: flate, data: chunk, head: head, at: start });
        idx = end + 9;
      }
      if (!streams.length) return '';
      return Promise.all(streams.map(function (s) {
        if (!s.flate) return Promise.resolve(latin1(s.data));
        return inflate(s.data, 'deflate').then(function (b) { return latin1(b); }, function () { return null; });
      })).then(function (texts) {
        var tables = fontTables(raw, streams, texts);
        var pieces = [];
        texts.forEach(function (t) {
          if (!t) return;
          if (t.indexOf('Tj') < 0 && t.indexOf('TJ') < 0) return;
          pieces.push(textFromContent(t, tables));
        });
        return pieces.join('\n')
          .replace(/[ \t]+/g, ' ')
          .replace(/ ?\n ?/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
      });
    });
  }

  /* ── the public surface ───────────────────────────────────────────────── */

  function ext(name) {
    return String(name || '').split('.').pop().toLowerCase();
  }

  // resolves to { text, kind } and never rejects: a failure is a result the page can explain
  function fromFile(file) {
    if (!file) return Promise.resolve({ text: '', kind: 'none', reason: 'empty' });
    var kind = ext(file.name);
    if (kind === 'txt' || kind === 'md' || kind === 'csv' || kind === 'text' || kind === 'rtf') {
      return readAsText(file).then(function (t) {
        return { text: String(t || '').trim(), kind: kind };
      }, function () { return { text: '', kind: kind, reason: 'read' }; });
    }
    if (kind === 'docx') {
      return docxText(file).then(function (t) {
        return { text: String(t || '').trim(), kind: kind };
      }, function () { return { text: '', kind: kind, reason: 'shape' }; });
    }
    if (kind === 'pdf') {
      return pdfText(file).then(function (t) {
        return { text: String(t || '').trim(), kind: kind };
      }, function () { return { text: '', kind: kind, reason: 'shape' }; });
    }
    return Promise.resolve({ text: '', kind: kind, reason: 'type' });
  }

  // POST the text the service accepts; a page instead of JSON means no service is behind it
  function score(cvText) {
    return fetch(apiBase() + '/cv/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cvText })
    }).then(function (res) {
      return res.text().then(function (body) {
        var payload = null;
        try { payload = body ? JSON.parse(body) : null; } catch (e) { payload = null; }
        if (!payload) { var err = new Error('service'); err.kind = 'service'; throw err; }
        if (!res.ok) { var e2 = new Error('status'); e2.kind = 'status'; e2.status = res.status; e2.payload = payload; throw e2; }
        return payload;
      });
    }, function () {
      var err = new Error('service');
      err.kind = 'service';
      throw err;
    });
  }

  window.hytCvText = { fromFile: fromFile, score: score, apiBase: apiBase, _textFromContent: textFromContent };
})();
