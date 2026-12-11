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
    /* A font with no /ToUnicode map draws its text as hex codes that are plain one-byte
     * characters in the font's own encoding. The standard 14 fonts carry no such map, and
     * they are what most CV exporters embed, so this is the common case rather than an
     * edge one. With no table to consult there is nothing to look up and the codes are the
     * characters; before this, such a run decoded to nothing and a text-based PDF was
     * reported as carrying no text at all. */
    if (!Object.keys(map1).length && !Object.keys(map2).length) {
      var plain = '';
      for (var i = 0; i + 2 <= hex.length; i += 2) plain += String.fromCharCode(parseInt(hex.substr(i, 2), 16));
      return plain;
    }
    var two = run(2);
    var one = run(1);
    if (two.ratio > 0.5 && two.ratio >= one.ratio) return two.out;
    if (one.ratio > 0.5) return one.out;
    if (two.out.length) return two.out;
    return one.out;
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
  function textFromContent(txt, map1, map2) {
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
        out += decodeHex(txt.slice(i + 1, close), map1, map2);
        i = close + 1;
        continue;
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
      if (ch === "'" || ch === '"') { newline(); nums = []; i++; continue; }
      i++;
    }
    return out;
  }

  function pdfText(file) {
    return readAsBytes(file).then(function (bytes) {
      var raw = latin1(bytes);
      var map1 = {}, map2 = {};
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
        streams.push({ flate: flate, data: chunk, head: head });
        idx = end + 9;
      }
      if (!streams.length) return '';
      return Promise.all(streams.map(function (s) {
        if (!s.flate) return Promise.resolve(latin1(s.data));
        return inflate(s.data, 'deflate').then(function (b) { return latin1(b); }, function () { return null; });
      })).then(function (texts) {
        texts.forEach(function (t) { if (t) parseCMaps(t, map1, map2); });
        var pieces = [];
        texts.forEach(function (t) {
          if (!t) return;
          if (t.indexOf('Tj') < 0 && t.indexOf('TJ') < 0) return;
          pieces.push(textFromContent(t, map1, map2));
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
