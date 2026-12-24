/* Achievements: what a student finished, and how much of it this browser can show for them.
 *
 * The hole this fills: a student with no CV has nowhere to say what they have done. The CV
 * reader starts from a file that may not exist, and the "Record a Course Completion" card asks
 * the server to check a URL - on the static build there is no server, so that card answers 501
 * and the student is left with nothing at all.
 *
 * Three things this file refuses to do.
 *
 *   1. Pretend a file was uploaded. There is no server behind the static build and nothing here
 *      leaves the machine, so a certificate is copied into this browser's own storage as a data
 *      URL. If it does not fit, the file is NOT kept, the record keeps its name, size and date,
 *      and the card says so in a sentence. It never says "uploaded" about a file it dropped.
 *
 *   2. Call a claim proof. Every record carries one of three states and the card always says
 *      which, in words and in colour:
 *        checked  - the link is on the issuer's own verification page. We checked the ADDRESS,
 *                   not that the person finished anything.
 *        attached - a certificate file is kept in this browser and nobody has checked it.
 *        claimed  - the student's word, with nothing behind it.
 *
 *   3. Invent a check we cannot perform. The only verification available without a server is a
 *      URL pattern match against issuers whose certificate pages this file knows. That list is
 *      the server's own list (backend/lib/completion-verification.js, CERTIFICATE_PATTERNS), and
 *      tests/achievements.test.js fails when the two drift apart.
 *
 * Where it shows: this section of the student dashboard, and the roadmap canvas, where every
 * record with evidence is drawn as a done box (js/roadmap-graph.js reads roadmapItems()).
 */
(function (window) {
  'use strict';

  var KEY_PREFIX = 'hyt_achievements_v1';
  var VERSION = 1;
  /* localStorage is about five million characters for the whole origin and the site keeps its
     other keys there too, so one file is capped well below that and the whole set below the
     rest. A file over the cap is not kept; it is never silently truncated into a broken file. */
  var MAX_FILE_CHARS = 1800000;
  var MAX_TOTAL_CHARS = 4000000;
  /* An image certificate goes to the account's own image store, which takes 2 MB, and a phone
     writes two to five: the picture is fitted to that before it is sent, the same way the profile
     photo is, rather than refused and the whole achievement lost with it. A file that is not an
     image keeps the server's older 300 KB, and this browser's own store keeps its 1.8 million
     characters. All three are counted in characters of base64, which is the form the bytes travel
     in. */
  var MEDIA_MAX_CHARS = 2800000;      /* 2 MB of bytes, base64-expanded */
  var SERVER_FILE_CHARS_MAX = 420000; /* what the server keeps of a file that is not an image */
  var IMAGE_MAX_DIM = 1600;
  var IMAGE_QUALITY = 0.85;

  /* The issuers whose certificate pages can be recognised from the URL alone. `page` is what
     the card calls the address in its sentence, so the sentence stays true if the list grows. */
  var ISSUERS = [
    {
      name: 'Coursera',
      aliases: ['coursera', 'coursera project network'],
      test: /^https:\/\/(www\.)?coursera\.org\/(verify|account\/accomplishments)\/[A-Za-z0-9_-]+/i,
      page: 'a Coursera verification page'
    },
    {
      name: 'edX',
      aliases: ['edx'],
      test: /^https:\/\/courses\.edx\.org\/certificates\/[A-Za-z0-9_-]+/i,
      page: 'an edX certificate page'
    },
    {
      name: 'CS50',
      aliases: ['cs50', 'harvard', 'harvard university', 'harvardx'],
      test: /^https:\/\/cs50\.harvard\.edu\/certificates\/[A-Za-z0-9_-]+/i,
      page: 'a CS50 certificate page'
    },
    {
      name: 'Credly',
      aliases: ['credly'],
      test: /^https:\/\/(www\.)?credly\.com\/badges\/[A-Za-z0-9-]+/i,
      page: 'a Credly badge page'
    },
    {
      name: 'freeCodeCamp',
      aliases: ['freecodecamp', 'free code camp'],
      test: /^https:\/\/(www\.)?freecodecamp\.org\/certification\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_-]+/i,
      page: 'a freeCodeCamp certification page'
    }
  ];

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function storage() {
    try { return window.localStorage || null; } catch (err) { return null; }
  }

  /* One record set per account, keyed the way the roadmap keys its plans: an account that signs
     out on a shared machine leaves its achievements behind it, and a visitor with no session
     writes under 'guest' rather than into the next person's list. */
  function userKey() {
    var raw = null;
    try {
      raw = window.sessionStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_mock_user')
        || window.localStorage.getItem('hyt_user');
    } catch (e) { raw = null; }
    if (!raw) return 'guest';
    var id = raw;
    try {
      var u = JSON.parse(raw);
      if (u && typeof u === 'object') id = u.id || u.userId || u.email || u.username || 'guest';
      else if (typeof u === 'string') id = u;
    } catch (e) { /* a plain string id */ }
    return String(id || 'guest').replace(/[^A-Za-z0-9._@-]/g, '_').slice(0, 80) || 'guest';
  }

  function storeKey() { return KEY_PREFIX + '::' + userKey(); }

  function blank() { return { version: VERSION, items: [] }; }

  function read() {
    var store = storage();
    if (!store) return blank();
    var raw = null;
    try { raw = store.getItem(storeKey()); } catch (e) { return blank(); }
    if (!raw) return blank();
    var doc = null;
    try { doc = JSON.parse(raw); } catch (e) { return blank(); }
    if (!doc || typeof doc !== 'object' || !Array.isArray(doc.items)) return blank();
    return { version: VERSION, items: doc.items.filter(function (r) { return r && typeof r === 'object' && r.id; }) };
  }

  /* A write that does not fit is not a write. The caller is told, so the card can say what
     happened instead of drawing a list that is gone on the next reload. */
  function write(doc) {
    var store = storage();
    if (!store) return { ok: false, reason: 'blocked' };
    try {
      store.setItem(storeKey(), JSON.stringify(doc));
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: 'full' };
    }
  }

  function fileChars(doc) {
    return doc.items.reduce(function (n, r) {
      return n + (r.file && r.file.kept && r.file.data ? String(r.file.data).length : 0);
    }, 0);
  }

  function normalizeIssuer(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function matchesIssuer(entry, typed) {
    var name = normalizeIssuer(typed);
    if (!name) return true; /* no issuer typed: the link itself names the issuer */
    for (var i = 0; i < entry.aliases.length; i++) {
      var alias = normalizeIssuer(entry.aliases[i]);
      if (!alias) continue;
      if (name === alias) return true;
      if (name.indexOf(alias) >= 0) return true;
    }
    return false;
  }

  /* What the product can actually check about a link: that it is a full web address, that it
     matches a known issuer's certificate-page shape, and that the issuer it names is the one
     the student typed. It cannot open the page (no server, and a cross-origin read is blocked
     in the browser), so this is an address check and every sentence says so. */
  function checkLink(url, issuerName) {
    var raw = String(url || '').trim();
    if (!raw) return { checked: false, reason: 'empty' };
    var parsed = null;
    try { parsed = new URL(raw); } catch (err) { parsed = null; }
    if (!parsed || !/^https?:$/.test(parsed.protocol)) return { checked: false, reason: 'not-a-url' };
    var hit = null;
    for (var i = 0; i < ISSUERS.length; i++) {
      if (ISSUERS[i].test.test(raw)) { hit = ISSUERS[i]; break; }
    }
    if (!hit) return { checked: false, reason: 'unknown' };
    if (!matchesIssuer(hit, issuerName)) {
      return { checked: false, reason: 'mismatch', issuer: hit.name, page: hit.page };
    }
    return { checked: true, issuer: hit.name, page: hit.page };
  }

  /* What a row proves. The account's rows arrive with the answer already in them: the backend
     decides issuer_checked once, in SQL, and the demo store answers with the same block, so this
     function reads it rather than testing the URL a second time. A second copy of that rule is
     exactly how the strip and a badge come to count the same account differently.
     A row with no evidence block is one from the browser-only store, written when nobody was
     signed in; there is no server behind it, so the browser is the only thing that can read it and
     checkLink is still the rule for that store alone. */
  function stateOf(record) {
    if (!record) return 'claimed';
    var ev = record.evidence;
    if (ev && typeof ev === 'object') {
      if (ev.issuer_checked) return 'checked';
      if (ev.present && (ev.kind === 'file' || ev.kind === 'both')) return 'attached';
      return 'claimed';
    }
    if (record.link && checkLink(record.link, record.issuer).checked) return 'checked';
    if (record.file && record.file.kept) return 'attached';
    return 'claimed';
  }

  /* ── the store ─────────────────────────────────────────────────────────── */

  /* Two stores, one shape. When the page is served by the app and somebody is signed in, the
   * rows live on the account and every device sees them; on the static build there is no server
   * to ask, so they live in this browser exactly as before. Which one is in use is not left for
   * the reader to guess: storeLine() says it on the card, and every save says it again.
   *
   * The row shape is identical either way, so stateOf(), whyOf(), the list, the roadmap and the
   * share page all read one thing. What the server stores is the evidence; the state is still
   * derived from it here, never asserted by the server. */

  var remote = null; /* null: not loaded; array: the account's rows */

  function apiBase() {
    var b = window.HYT_API_BASE;
    return String(b === undefined || b === null || b === '' ? '/api/v1' : b).replace(/\/+$/, '');
  }

  function apiToken() {
    try {
      if (window.HYT_SERVER && typeof window.HYT_SERVER.token === 'function') return window.HYT_SERVER.token() || '';
      return window.localStorage.getItem('hyt_token') || '';
    } catch (err) { return ''; }
  }

  function onAccount() {
    try {
      if (!(window.HYT_SERVER && typeof window.HYT_SERVER.on === 'function' && window.HYT_SERVER.on())) return false;
      return !!apiToken();
    } catch (err) { return false; }
  }

  function fromServer(row) {
    return {
      id: row.id,
      title: row.title,
      issuer: row.issuer || '',
      finished: row.finished || '',
      completed_on: row.completed_on || '',
      started_on: row.started_on || '',
      ended_on: row.ended_on || '',
      hours: row.hours === null || row.hours === undefined ? null : Number(row.hours),
      repo_url: row.repo_url || '',
      linkedin_url: row.linkedin_url || '',
      link: row.evidence_url || '',
      /* the catalogue course this record is for. The save path sends course_id and the server
         stores it; without this line the row came back from the account with no course on it, so
         roadmapItems() handed the plan an empty course and a proven completion had nothing to
         tick - the tick existed in code and could never happen in the product. */
      courseId: String(row.course_id || ''),
      /* An image the account keeps has an address (file.url); a file kept in this browser, or one
         kept before the account had an image store, carries its bytes (file.data). */
      file: row.file ? { name: row.file.name, type: row.file.type || '', size: Number(row.file.size) || 0, kept: !!row.file.kept, url: row.file.url || '', data: row.file.data || '' } : null,
      createdAt: row.created_at || null
    };
  }

  /* Every account call goes through the page's own server transport. On the static build that
     transport is the demo store answering in the browser; calling fetch() directly posted to the
     host and came back 404, and the card printed "Not saved: The account answered 404." */
  function send(method, path, body) {
    if (window.HYT_SERVER && typeof window.HYT_SERVER.request === 'function'
        && !(typeof window.HYT_SERVER.on === 'function' && !window.HYT_SERVER.on())) {
      return window.HYT_SERVER.request(method, path, body === undefined ? undefined : body);
    }
    var opts = { method: method, headers: { authorization: 'Bearer ' + apiToken() }, credentials: 'omit' };
    if (body !== undefined) {
      opts.headers['content-type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch(apiBase() + path, opts).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (out) {
        if (!res.ok) {
          var why = (out && (out.error || out.message)) || ('The account answered ' + res.status + '.');
          var err = new Error(why);
          err.status = res.status;
          throw err;
        }
        return out;
      });
    });
  }

  function loadRemote() {
    if (!onAccount()) { remote = null; return Promise.resolve(null); }
    return send('GET', '/achievements')
      .then(function (body) {
        if (!body) { remote = null; return null; }
        remote = (body.achievements || []).map(fromServer);
        return remote;
      })
      .catch(function (err) {
        /* The card then draws the browser's copy and says nothing about the account's rows. That
           is the right fallback; it is not the same thing as an account with no achievements. */
        console.warn('[hyt] the achievements on the account could not be read; this browser copy is what is on the card', err);
        remote = null;
        return null;
      });
  }

  /* Which store is answering, in the three cases there are. A served build keeps the rows on the
     account, so they follow the student to another device. The static build answers through the
     same transport but the rows are in this browser, so the sentence must not promise a device it
     cannot reach - it said "these follow you to any device you sign in on" over rows that would
     be gone on another machine. With nobody signed in, the browser-only store answers. */
  function storeWhere() {
    if (!onAccount()) return 'browser';
    try {
      if (window.HYT_SERVER && typeof window.HYT_SERVER.live === 'function' && window.HYT_SERVER.live()) return 'server';
    } catch (err) { /* a page without the transport is the browser case */ }
    return 'demo';
  }

  function storeLine() {
    var where = storeWhere();
    if (where === 'server') {
      return 'Saved to your account: these follow you to any device you sign in on, and a certificate you attach is kept with them.';
    }
    if (where === 'demo') {
      return 'Saved to this browser\'s demo account: it stays in this browser, nothing reaches another device, and clearing this site\'s data deletes it.';
    }
    return 'Saved in this browser only: nothing here reaches your account or another device, and clearing this site\'s data deletes it.';
  }

  /* Every sentence that says where a certificate is kept reads this, so the card cannot say
     "in this browser" while the row is on the account. */
  function whereKept() {
    return storeWhere() === 'server' ? 'with your account' : 'in this browser';
  }

  function list() {
    if (onAccount() && remote) return remote;
    return read().items;
  }

  function newId() {
    return 'ach-' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  }

  function bytes(n) {
    var size = Number(n) || 0;
    if (size >= 1048576) return (size / 1048576).toFixed(1) + ' MB';
    if (size >= 1024) return Math.round(size / 1024) + ' KB';
    return size + ' bytes';
  }

  function monthLabel(value) {
    var m = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
    if (!m) return '';
    var d = new Date(Number(m[1]), Number(m[2]) - 1, 1);
    if (isNaN(d.getTime())) return '';
    try {
      return d.toLocaleString(undefined, { month: 'long', year: 'numeric' });
    } catch (err) {
      return m[1] + '-' + m[2];
    }
  }

  function isImage(meta) {
    return !!meta && /^image\//i.test(String(meta.type || ''));
  }

  /* The two types the account's store keeps beside the pictures (backend/lib/media.js): a
     certificate that is a document has the same right to travel as one that is a photograph. */
  function isStored(meta) {
    return isImage(meta) || /^(application\/pdf|text\/plain)$/i.test(String((meta && meta.type) || ''));
  }

  /* The address of a kept file: the account's URL when there is one, this browser's copy
     otherwise. Both go straight into an <img src>. */
  function fileSrc(file) {
    return String((file && (file.url || file.data)) || '');
  }

  /* An image, fitted to the account's store: 1600px on the long side as a JPEG. A 4 MB phone
     photo lands around 300 KB, and a picture that was already small is left alone - the result is
     only used when it is smaller than what came in. */
  function fitImage(dataUrl) {
    return new Promise(function (resolve) {
      var img = new window.Image();
      img.onload = function () {
        try {
          var scale = Math.min(1, IMAGE_MAX_DIM / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * scale));
          var h2 = Math.max(1, Math.round(img.height * scale));
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h2;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h2);
          resolve(canvas.toDataURL('image/jpeg', IMAGE_QUALITY));
        } catch (err) { resolve(''); }
      };
      img.onerror = function () { resolve(''); };
      img.src = dataUrl;
    });
  }

  function readFile(file) {
    return new Promise(function (resolve) {
      if (!file) return resolve('');
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { resolve(''); };
      reader.readAsDataURL(file);
    });
  }

  /* Add one record. Resolves with { ok, record, notes } and never rejects: a file that could not
     be read, kept or fitted is a note on a record that still exists, which is the honest outcome
     for a student who typed a real achievement and attached something this browser cannot hold. */
  function add(input) {
    input = input || {};
    var title = String(input.title || '').trim().slice(0, 120);
    if (!title) return Promise.resolve({ ok: false, message: 'Give the achievement a name first.' });

    /* Only http and https links are kept. The form checks this too, but a link reaches an href
       and an href is a place a page can navigate to, so the store refuses anything else rather
       than relying on the one control that happened to ask. */
    var rawLink = String(input.link || '').trim().slice(0, 500);
    var safeLink = /^https?:\/\//i.test(rawLink) ? rawLink : '';
    var record = {
      id: newId(),
      title: title,
      /* the catalogue course this record is for, or empty: a course finished outside the catalogue
         has no id and simply never matches a plan box */
      courseId: String(input.course_id || '').trim().slice(0, 160),
      issuer: String(input.issuer || '').trim().slice(0, 80),
      finished: /^\d{4}-\d{2}$/.test(String(input.finished || '')) ? input.finished : '',
      /* The day it finished, the days it ran, and the hours spent. Each is the reader's own
         answer: a date they did not pick stays empty, and hours they did not type stay null. */
      completed_on: /^\d{4}-\d{2}-\d{2}$/.test(String(input.completed_on || '')) ? input.completed_on : '',
      started_on: /^\d{4}-\d{2}-\d{2}$/.test(String(input.started_on || '')) ? input.started_on : '',
      ended_on: /^\d{4}-\d{2}-\d{2}$/.test(String(input.ended_on || '')) ? input.ended_on : '',
      hours: String(input.hours === undefined || input.hours === null ? '' : input.hours).trim() === ''
        ? null : (Number.isFinite(Number(input.hours)) ? Math.round(Number(input.hours) * 10) / 10 : null),
      /* Addresses the reader gave, or empty. The server holds them to the same rule; the store only
         refuses what it can see is not an address at all. */
      repo_url: /^https:\/\/(www\.)?github\.com\/[^\s]+\/[^\s]+$/i.test(String(input.repo_url || '').trim()) ? String(input.repo_url).trim().slice(0, 300) : '',
      linkedin_url: /^https:\/\/(www\.)?linkedin\.com\/(posts|pulse|feed\/update)\//i.test(String(input.linkedin_url || '').trim()) ? String(input.linkedin_url).trim().slice(0, 300) : '',
      link: safeLink,
      file: null,
      createdAt: new Date().toISOString()
    };
    var notes = [];
    if (rawLink && !safeLink) notes.push('That link was not saved: only http and https addresses are kept.');
    var file = input.file || null;
    if (!file) return Promise.resolve(finish());

    return readFile(file).then(function (dataUrl) {
      var meta = { name: String(file.name || 'certificate').slice(0, 140), type: String(file.type || ''), size: Number(file.size) || 0 };
      if (!dataUrl) {
        record.file = Object.assign(meta, { kept: false, why: 'unreadable' });
        notes.push('The file could not be read, so only its name and date are saved.');
        return finish();
      }
      if (!onAccount() || !isImage(meta)) return keep(meta, dataUrl);
      return fitImage(dataUrl).then(function (fitted) {
        if (fitted && fitted.length && fitted.length < dataUrl.length) {
          dataUrl = fitted;
          meta.type = 'image/jpeg';
          meta.size = Math.round((fitted.length - String(fitted).indexOf(',') - 1) * 3 / 4);
        }
        return keep(meta, dataUrl);
      });
    });

    /* What the store can hold, said in the unit the reader chose the file in. A file over the cap
       is not kept and the record says so: the achievement itself still saves, with its name, its
       dates and its link. */
    function keep(meta, dataUrl) {
      var account = onAccount();
      var image = isImage(meta);
      var cap = account ? (isStored(meta) ? MEDIA_MAX_CHARS : SERVER_FILE_CHARS_MAX) : MAX_FILE_CHARS;
      if (dataUrl.length > cap) {
        record.file = Object.assign(meta, { kept: false, why: 'too-large' });
        notes.push(account
          ? 'The file is ' + bytes(meta.size) + ', over the ' + (isStored(meta) ? '2 MB a certificate can be' : '300 KB a file can be')
            + ', so only its name and date are saved.'
          : 'The file is ' + bytes(meta.size) + ', too large to keep in this browser, so only its name and date are saved.');
        return finish();
      }
      record.file = Object.assign(meta, { kept: true, data: dataUrl });
      return finish();
    }

    function finish() {
      if (onAccount()) return saveToAccount(record, notes);
      var doc = read();
      if (record.file && record.file.kept) {
        var used = fileChars(doc);
        if (used + record.file.data.length > MAX_TOTAL_CHARS) {
          record.file = Object.assign({}, record.file, { kept: false, why: 'full' });
          delete record.file.data;
          notes.push('This browser is out of room for another certificate file, so only its name and date are saved.');
        }
      }
      doc.items.push(record);
      var saved = write(doc);
      if (!saved.ok && record.file && record.file.kept) {
        /* One more try without the bytes: the record is worth keeping, the file is what did not
           fit. Saying so is better than a save button that appears to work and does nothing. */
        record.file = Object.assign({}, record.file, { kept: false, why: 'full' });
        delete record.file.data;
        notes.push(saved.reason === 'blocked'
          ? 'This browser is not letting the site store anything, so this list will be gone when you close the tab.'
          : 'This browser had no room for the certificate file, so only its name and date are saved.');
        write(doc);
      }
      if (!saved.ok && saved.reason === 'blocked' && !notes.length) {
        notes.push('This browser is not letting the site store anything, so this list will be gone when you close the tab.');
      }
      announce();
      return { ok: true, record: record, notes: notes };
    }
  }

  /* The account write. A refusal is reported, not swallowed: a save that appears to work and
     is not on the account is the fault this whole change exists to remove. */
  function saveToAccount(record, notes) {
    var body = {
      title: record.title,
      issuer: record.issuer,
      finished: record.finished,
      completed_on: record.completed_on || '',
      started_on: record.started_on || '',
      ended_on: record.ended_on || '',
      hours: record.hours === null || record.hours === undefined ? null : record.hours,
      repo_url: record.repo_url || '',
      linkedin_url: record.linkedin_url || '',
      link: record.link,
      /* What you add here is part of your profile: the kind is what puts the row on the shared
         profile, and this card used to post none, so everything added here was invisible on the
         profile page while the card showed it. The two surfaces now read one record, and an item
         added on either is on the profile unless the student takes it off. */
      profile_kind: record.profile_kind || 'achievement',
      /* the catalogue course this record is for: the plan box for the same course is marked done
         by a proven record, so the identity has to reach the account and come back on every read */
      course_id: record.courseId || '',
      file: record.file && record.file.kept
        ? { name: record.file.name, type: record.file.type, size: record.file.size, data: record.file.data }
        : null
    };
    return send('POST', '/achievements', body).then(function (out) {
      var saved = fromServer(out.achievement);
      if (!remote) remote = [];
      remote.push(saved);
      announce();
      return { ok: true, record: saved, notes: notes };
    }).catch(function (err) {
      var why = (err && err.message) || 'the account could not be reached.';
      return { ok: false, message: 'Not saved: ' + why, notes: notes };
    });
  }

  function remove(id) {
    if (onAccount()) {
      var had = (remote || []).some(function (r) { return r.id === id; });
      if (!had) return false;
      remote = (remote || []).filter(function (r) { return r.id !== id; });
      announce();
      send('DELETE', '/achievements/' + encodeURIComponent(id))
        .catch(function () { /* the next load tells the truth */ });
      return true;
    }
    var doc = read();
    var before = doc.items.length;
    doc.items = doc.items.filter(function (r) { return r.id !== id; });
    if (doc.items.length === before) return false;
    write(doc);
    announce();
    return true;
  }

  function announce() {
    try { window.dispatchEvent(new CustomEvent('hyt:achievements-changed')); } catch (err) { /* older browser */ }
  }

  /* What the roadmap draws. A claim with nothing behind it is not a completion and is not drawn
     as one: only a record with evidence (a checked issuer address, or a certificate on file)
     becomes a box, and the box carries which of the two it is. */
  function roadmapItems() {
    return list().map(function (record) {
      var state = stateOf(record);
      if (state === 'claimed') return null;
      return {
        id: 'ach:' + record.id,
        ach: true,
        proof: state,
        /* the catalogue course this record is for, so the plan box for the same course can be
           marked done by it rather than only drawn beside it */
        courseId: String(record.courseId || ''),
        title: record.title,
        provider: record.issuer || 'Achievement',
        finished: record.finished,
        url: record.link || '',
        track: 'achievement'
      };
    }).filter(Boolean);
  }

  /* ── the card ──────────────────────────────────────────────────────────── */

  /* The badge carries the honesty a sentence under the row used to carry, in three words that
     stay true: the address on the link was read, and it sits on the issuer's own verification
     page. It cannot say the completion was verified, because nothing here opens that page.
     "Certificate on file" says where the proof is, not what it proves. "Not proven" says what
     the row is, not what to do about it. */
  var STATE_LABEL = {
    checked: 'Link checked',
    attached: 'Certificate on file',
    claimed: 'Not proven'
  };

  function pill(state) {
    return '<span class="hyt-ach-pill" data-state="' + esc(state) + '">' + esc(STATE_LABEL[state] || state) + '</span>';
  }

  function metaLine(record) {
    var bits = [];
    if (record.issuer) bits.push(esc(record.issuer));
    var when = monthLabel(record.finished);
    if (when) bits.push('finished ' + esc(when));
    else if (record.createdAt) {
      var added = window.HYT_TIME ? window.HYT_TIME.day(record.createdAt, 'achievement created_at') : '';
      if (added) bits.push('added ' + esc(added));
    }
    return bits.join(' &middot; ');
  }

  /* When it ran and how long it took, in the reader's own answers. An empty field prints
     nothing: the row never invents a date, and never turns the catalogue's sentence into hours. */
  /* One reader for dates, so a moment cannot read two ways on two pages. A day with no time is
     a calendar day; an instant is rendered in the reader's own zone; a value with no zone is the
     source's bug and prints nothing. */
  function shortDate(iso) {
    if (window.HYT_TIME) return window.HYT_TIME.day(iso, 'achievement date');
    var d = new Date(String(iso) + 'T00:00:00');
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function whenLine(record) {
    var out = [];
    if (record.started_on && record.ended_on) out.push(shortDate(record.started_on) + ' to ' + shortDate(record.ended_on));
    else if (record.completed_on) out.push('Finished ' + shortDate(record.completed_on));
    else if (record.started_on) out.push('Started ' + shortDate(record.started_on));
    if (record.hours !== null && record.hours !== undefined && Number.isFinite(Number(record.hours))) {
      out.push(Number(record.hours) + (Number(record.hours) === 1 ? ' hour' : ' hours'));
    }
    return out.length ? '<p class="hyt-ach-when">' + esc(out.join(' \u00b7 ')) + '</p>' : '';
  }

  function evidenceLine(record) {
    var out = [];
    if (record.file) {
      var kept = record.file.kept;
      out.push('<span class="hyt-ach-file">' + esc(record.file.name) + ' &middot; ' + esc(bytes(record.file.size)) +
        (kept ? '' : ' &middot; not kept') + '</span>');
      if (kept) out.push('<button type="button" class="hyt-ach-link" data-open="' + esc(record.id) + '">Open the certificate</button>');
    }
    /* Where the project lives and where the student wrote about it. Nothing here when the student
       gave neither, which is the common case. */
    if (record.repo_url) out.push('<a class="hyt-ach-link" href="' + esc(record.repo_url) + '" target="_blank" rel="noopener noreferrer">Repository</a>');
    if (record.linkedin_url) out.push('<a class="hyt-ach-link" href="' + esc(record.linkedin_url) + '" target="_blank" rel="noopener noreferrer">LinkedIn post</a>');
    if (record.link) {
      out.push('<span class="hyt-tag-pill hyt-ach-kind">Link</span>');
      out.push('<a class="hyt-ach-link" href="' + esc(record.link) + '" target="_blank" rel="noopener noreferrer">Open the link</a>');
    }
    return out.length ? '<div class="hyt-ach-evidence">' + out.join('') + '</div>' : '';
  }

  function rowHtml(record) {
    var state = stateOf(record);
    return '<li class="hyt-ach-row" data-state="' + esc(state) + '" data-id="' + esc(record.id) + '">' +
        '<span class="hyt-ach-mark" aria-hidden="true"></span>' +
        '<div class="hyt-ach-body">' +
          '<div class="hyt-ach-head"><h3 class="hyt-ach-title">' + esc(record.title) + '</h3>' + pill(state) + '</div>' +
          (metaLine(record) ? '<p class="hyt-ach-meta">' + metaLine(record) + '</p>' : '') +
          whenLine(record) +
          evidenceLine(record) +
        '</div>' +
        '<button type="button" class="hyt-ach-remove" data-remove="' + esc(record.id) + '" aria-label="Remove ' + esc(record.title) + '">Remove</button>' +
      '</li>';
  }

  function legendHtml() {
    return '<ul class="hyt-ach-legend" aria-label="What the three states mean">' +
        '<li data-state="checked"><b>Checked at the issuer</b> \u2014 the link is on the issuer\'s own verification page. We checked the address, not your completion.</li>' +
        '<li data-state="attached"><b>Certificate on file</b> \u2014 a file is kept ' + whereKept() + '. Nobody has checked it.</li>' +
        '<li data-state="claimed"><b>Not proven</b> \u2014 your word only, with nothing behind it.</li>' +
      '</ul>';
  }

  /* ── the three views ──────────────────────────────────────────────────────
   One record, read three ways: what the tracks finished, who he finished with, and the
   certificates themselves. Each view is fed by a read that owns its answer - /roadmaps and
   /roadmap?track= for the plans, /providers for the names that really exist on the site, and the
   rows the account has already answered with. Nothing here invents a row: a provider that the
   site does not hold is not a filter, and a box that is not marked done is not a completion. */
  var views = { current: 'track', plans: null, providers: null, term: { track: '', providers: '' } };

  function boxTitle(plan, id) {
    var text = plan.cardText && typeof plan.cardText === 'object' ? plan.cardText : {};
    var custom = plan.custom && typeof plan.custom === 'object' ? plan.custom : {};
    var t = (text[id] && text[id].title) || (custom[id] && (custom[id].title || custom[id].name)) || '';
    return String(t || '').trim();
  }

  /* The boxes marked done in every plan this account has saved, with the track they belong to.
     A box that is not done is not a completion; an achievement card on the canvas (`ach:`) is left
     out for the same reason the API leaves it out of its count. */
  function loadPlans() {
    /* No session, no question. The account's plans sit behind a token, and the page already knows
       it has none - asking anyway sent GET /roadmaps with an empty Bearer and put a 401 in the
       console of a page a signed-out visitor opens in front of other people. The 401 was never the
       way this page learns it is signed out: apiToken() answers that from the browser. */
    if (!apiToken()) { views.plans = []; return Promise.resolve(views.plans); }
    return send('GET', '/roadmaps').then(function (body) {
      var tracks = (body && Array.isArray(body.roadmaps)) ? body.roadmaps : [];
      var wanted = tracks.map(function (row) { return String(row.track || ''); }).filter(Boolean);
      return Promise.all(wanted.map(function (track) {
        return send('GET', '/roadmap?track=' + encodeURIComponent(track)).then(function (doc) {
          var plan = (doc && doc.roadmap) || null;
          if (!plan) return { track: track, done: [] };
          var ids = Array.isArray(plan.ids) ? plan.ids : [];
          var doneMap = plan.done && typeof plan.done === 'object' ? plan.done : {};
          var done = [];
          ids.forEach(function (id) {
            if (!Object.prototype.hasOwnProperty.call(doneMap, id) || !doneMap[id]) return;
            if (String(id).indexOf('ach:') === 0) return;
            var entry = doneMap[id];
            var at = entry && typeof entry === 'object' ? entry.at : entry;
            done.push({ track: track, title: boxTitle(plan, id), at: at ? String(at).slice(0, 10) : '' });
          });
          return { track: track, done: done };
        }).catch(function () { return { track: track, done: [] }; });
      })).then(function (list) {
        views.plans = (list || []).filter(function (p) { return p && p.track; });
        return views.plans;
      });
    }).catch(function () { views.plans = []; return views.plans; });
  }

  /* The provider names are asked of the catalogue, one issuer at a time: the list is 5,347 rows
     and paged, so reading page one and hoping his issuers are on it would answer "no provider"
     for a provider the site holds. Each name that comes back is a real row with a slug, which is
     what makes the view a filter over the catalogue rather than free text he typed. */
  function loadProviders() {
    var issuers = [];
    var seen = {};
    list().forEach(function (r) {
      var name = String(r.issuer || '').trim();
      var key = normalizeIssuer(name);
      if (!key || seen[key]) return;
      seen[key] = 1;
      issuers.push(name);
    });
    if (!issuers.length) { views.providers = []; return Promise.resolve(views.providers); }
    return Promise.all(issuers.map(function (name) {
      return send('GET', '/providers?q=' + encodeURIComponent(name) + '&limit=50').then(function (body) {
        var rows = Array.isArray(body) ? body : ((body && body.providers) || []);
        var wanted = normalizeIssuer(name);
        for (var i = 0; i < rows.length; i++) {
          var rowName = String((rows[i] && (rows[i].name || rows[i].slug)) || '').trim();
          var key = normalizeIssuer(rowName);
          if (!key) continue;
          if (key === wanted || key.indexOf(wanted) >= 0 || wanted.indexOf(key) >= 0) {
            return { name: rowName, slug: rows[i].slug || '', key: wanted };
          }
        }
        return null;
      }).catch(function () { return null; });
    })).then(function (hits) {
      views.providers = (hits || []).filter(Boolean);
      return views.providers;
    }).catch(function () { views.providers = []; return views.providers; });
  }

  /* Every completion the account holds, as one list: the boxes its plans mark done, and the rows
     it recorded itself. A course marked done and then given a certificate is ONE row - the row,
     because it is the one with evidence - so the page never counts the same course twice. */
  function completions() {
    var rows = list();
    var seen = {};
    var out = [];
    rows.forEach(function (r) {
      var key = normalizeIssuer(r.title);
      if (key && seen[key] === undefined) seen[key] = out.length;
      out.push({ kind: 'row', record: r, title: r.title, track: '', at: r.finished || r.completed_on || '' });
    });
    (views.plans || []).forEach(function (plan) {
      (plan.done || []).forEach(function (box) {
        var key = normalizeIssuer(box.title);
        if (key && seen[key] !== undefined) return;          /* the row already carries it */
        if (!box.title) return;                              /* a box with no title is not a name */
        if (key) seen[key] = out.length;
        out.push({ kind: 'box', title: box.title, track: box.track, at: box.at || '' });
      });
    });
    return out;
  }

  function matchesTerm(parts, term) {
    var q = String(term || '').trim().toLowerCase();
    if (!q) return true;
    return parts.some(function (v) { return String(v || '').toLowerCase().indexOf(q) >= 0; });
  }

  function trackRowHtml(item) {
    var bits = [item.track, monthLabel(item.at) || item.at].filter(Boolean);
    return '<li class="ach-row ach-row--box">' +
        '<div class="ach-row-body">' +
          '<p class="ach-row-title">' + esc(item.title) + '</p>' +
          (bits.length ? '<p class="ach-row-meta">' + esc(bits.join(' \u00b7 ')) + '</p>' : '') +
        '</div>' +
      '</li>';
  }

  function providerRows() {
    var rows = list();
    var known = views.providers || [];
    var byKey = {};
    known.forEach(function (p) { byKey[p.key] = p; });
    var grouped = {};
    rows.forEach(function (r) {
      var typed = normalizeIssuer(r.issuer);
      if (!typed) return;
      var hit = byKey[typed];
      if (!hit) {
        /* a typed name that is not a provider row on the site is not a filter: it is matched to a
           real row by containment, and if nothing contains it, it is left out of this view */
        for (var i = 0; i < known.length; i++) {
          if (typed.indexOf(known[i].key) >= 0 || known[i].key.indexOf(typed) >= 0) { hit = known[i]; break; }
        }
      }
      if (!hit) return;
      var bucket = grouped[hit.key] || (grouped[hit.key] = { name: hit.name, count: 0, titles: [] });
      bucket.count += 1;
      bucket.titles.push(r.title);
    });
    return Object.keys(grouped).map(function (k) { return grouped[k]; })
      .sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
  }

  function fileRows() {
    return list().filter(function (r) {
      return (r.file && r.file.kept) || !!r.link;
    });
  }

  function emptyLine(text) {
    return '<p class="ach-empty-line">' + esc(text) + '</p>';
  }

  function renderProviderView() {
    var host = document.getElementById('ach-provider-list');
    if (!host) return;
    var term = views.term.providers;
    var rows = providerRows().filter(function (p) { return matchesTerm([p.name], term); });
    host.innerHTML = rows.length
      ? '<ul class="ach-providers">' + rows.map(function (p) {
          return '<li class="ach-provider">' +
              '<span class="ach-provider-name">' + esc(p.name) + '</span>' +
              '<span class="ach-provider-count">' + p.count + '</span>' +
            '</li>';
        }).join('') + '</ul>'
      : emptyLine(term ? 'No provider here matches that.' : 'No provider yet.');
  }

  function renderFileView() {
    var host = document.getElementById('ach-file-grid');
    if (!host) return;
    var rows = fileRows();
    if (!rows.length) { host.innerHTML = emptyLine('No certificate or file yet.'); return; }
    host.innerHTML = '<ul class="ach-gallery">' + rows.map(function (r) {
      var kind = r.file && r.file.kept ? 'file' : 'link';
      var line = kind === 'file'
        ? esc(r.file.name) + (r.file.size ? ' \u00b7 ' + esc(bytes(r.file.size)) : '')
        : esc(hostOf(r.link));
      var action = kind === 'file'
        ? '<button type="button" class="ach-gallery-open" data-open="' + esc(r.id) + '">Open the certificate</button>'
        : '<a class="ach-gallery-open" href="' + esc(r.link) + '" target="_blank" rel="noopener noreferrer">Open the link</a>';
      /* The certificate itself, when it is a picture. A name, a size and a button is not the thing
         the student uploaded, and a picture of a certificate is the one piece of evidence a reader
         can check at a glance. A button rather than a link because a copy this browser holds is a
         data: URL, which no browser will navigate to from a link; openFile() knows both cases. */
      var src = kind === 'file' ? fileSrc(r.file) : '';
      var picture = kind === 'file' && src && (/^image\//i.test(String(r.file.type || '')) || /^data:image\//i.test(src));
      /* A file the account keeps is read with the session this page already has: the public
         address of a certificate answers only while its row is on the public profile, and this
         card is where a student works on rows that may not be published yet. */
      var own = onAccount() && r.file && r.file.kept ? apiBase() + '/achievements/' + encodeURIComponent(r.id) + '/file' : '';
      var shot = picture
        ? '<button type="button" class="ach-gallery-shot" data-open="' + esc(r.id) + '">'
          + '<img ' + (own ? 'data-own="' + esc(own) + '"' : 'src="' + esc(src) + '"')
          + ' alt="' + esc(r.title) + ' certificate" loading="lazy" decoding="async" /></button>'
        : '';
      return '<li class="ach-gallery-item" data-kind="' + kind + '">' + shot +
          '<p class="ach-gallery-title">' + esc(r.title) + '</p>' +
          (r.issuer ? '<p class="ach-gallery-meta">' + esc(r.issuer) + '</p>' : '') +
          '<p class="ach-gallery-file">' + line + '</p>' +
          action +
        '</li>';
    }).join('') + '</ul>';
  }

  /* The pictures the account holds, filled in from their own bytes with the session this page has:
     an <img> cannot send it, and a data URL is not an address. */
  function hydrateOwnShots() {
    var host = document.getElementById('ach-file-grid');
    if (!host || !host.querySelectorAll) return;
    Array.prototype.forEach.call(host.querySelectorAll('img[data-own]'), function (img) {
      var url = img.getAttribute('data-own');
      if (!url) return;
      fetch(url, { headers: { authorization: 'Bearer ' + apiToken() }, credentials: 'omit' })
        .then(function (res) {
          if (!res.ok) throw new Error('no file');
          return res.blob();
        })
        .then(function (blob) { img.src = URL.createObjectURL(blob); })
        .catch(function () { img.removeAttribute('data-own'); });
    });
  }

  function hostOf(url) {
    try { return new URL(url).host; } catch (err) { return String(url || ''); }
  }

  function setCounts() {
    var pairs = [['ach-count-track', completions().length], ['ach-count-providers', providerRows().length], ['ach-count-files', fileRows().length]];
    pairs.forEach(function (pair) {
      var el = document.getElementById(pair[0]);
      if (el) el.textContent = pair[1] ? String(pair[1]) : '';
    });
  }

  function showView(name) {
    views.current = name;
    var bar = document.getElementById('ach-subbar');
    if (bar) {
      Array.prototype.forEach.call(bar.querySelectorAll('[data-ach-view]'), function (btn) {
        var on = btn.getAttribute('data-ach-view') === name;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }
    ['track', 'providers', 'files'].forEach(function (v) {
      var panel = document.getElementById('ach-view-' + v);
      if (panel) panel.hidden = v !== name;
    });
  }

  function render() {
    var host = document.getElementById('ach-list');
    if (!host) return;
    var rows = list().slice().sort(function (a, b) {
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
    /* One list: the boxes his plans mark done, then the rows he recorded. Sorted so the record
       he added is the row that carries the evidence, and a course that is both is one line. */
    var merged = completions().filter(function (item) {
      return matchesTerm([item.title, item.track, item.kind === 'row' ? (item.record.issuer || '') : ''], views.term.track);
    });
    var recordRows = merged.filter(function (i) { return i.kind === 'row'; }).map(function (i) { return i.record; });
    var boxRows = merged.filter(function (i) { return i.kind === 'box'; });

    if (!merged.length) {
      host.innerHTML = emptyLine(views.term.track ? 'Nothing here matches that.' : 'Nothing finished yet.');
    } else {
      host.innerHTML = '<ul class="hyt-ach-list">' + boxRows.map(trackRowHtml).join('') +
        recordRows.map(rowHtml).join('') + '</ul>';
    }
    renderProviderView();
    renderFileView();
    hydrateOwnShots();
    setCounts();
  }

  function fillStrip(counts) {
    var C = window.HYT_CHARTS;
    var host = document.getElementById('student-strip-achievements');
    if (!host || !C || typeof C.strip !== 'function') return;
    /* The three figures are counts over rows the account has just answered with, and a zero is
       said in words: "None checked at the issuer" is the same reading as 0 and is the voice the
       badges panel beside it uses ("No verified course yet"). `always` asks the strip component to
       draw the band even when all three are absent - on an empty account this band is the answer,
       not an absence, and a band that vanishes leaves the page a different shape per seat.
       The first figure carries no line under it: its label says the check was at the issuer, and
       the line that stood under it said the address was the issuer's own - one fact, twice. */
    var items = [
      { value: counts.checked, label: 'checked at the issuer', one: 'checked at the issuer', goto: 'ach-list', empty: 'None checked at the issuer' },
      { value: counts.attached, label: 'certificates on file', one: 'certificate on file', basis: 'kept ' + whereKept() + ', not checked', goto: 'ach-list', empty: 'No certificates on file' },
      { value: counts.claimed, label: 'claims with nothing behind them', one: 'claim with nothing behind it', goto: 'ach-list', empty: 'No claims with nothing behind them' }
    ];
    items.always = true;
    host.innerHTML = C.strip(items);
  }

  /* The account's own copy of one file, in a new tab.
   *
   * The window is opened in the click itself, because a window opened after an await is a popup the
   * browser blocks, and a control that "does nothing" is exactly what this was. The tab is then
   * pointed at the blob when the bytes arrive, and if the browser refused the tab the file is
   * offered as a download instead of vanishing. */
  function openAccountFile(id) {
    var tab = null;
    try { tab = window.open('', '_blank'); } catch (err) { tab = null; }
    fetch(apiBase() + '/achievements/' + encodeURIComponent(id) + '/file', {
      headers: { authorization: 'Bearer ' + apiToken() },
      credentials: 'omit'
    }).then(function (res) {
      if (!res.ok) throw new Error(res.status === 404 ? 'that file is no longer on the account' : 'the account answered ' + res.status);
      return res.blob();
    }).then(function (blob) {
      var url = URL.createObjectURL(blob);
      if (tab && !tab.closed) { tab.location = url; return; }
      var a = document.createElement('a');
      a.href = url;
      a.download = 'certificate';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }).catch(function (err) {
      if (tab && !tab.closed) tab.close();
      status('That file could not be opened: ' + ((err && err.message) || 'unknown reason') + '.', 'warn');
    });
  }

  /* A certificate is a data URL in this browser's storage. Chrome will not navigate to a data:
     URL from a link, so the bytes are turned into a blob URL at the moment the student asks to
     see it - the file opens in a tab, and nothing about it left the machine. */
  function openFile(id) {
    var record = list().filter(function (r) { return r.id === id; })[0];
    if (!record || !record.file || !record.file.kept) return;
    /* An account row opens through the account's own read of the file: the session rides the
       request and the bytes become a blob in the new tab. One path for every case the card
       supports - a picture in the store, a PDF in the store, a file kept in the row before the
       store existed - and it also covers a row that is not on the public profile, whose public
       address answers nothing. */
    if (onAccount()) { openAccountFile(record.id); return; }
    if (!record.file.data) return;
    var parts = String(record.file.data).split(',');
    var meta = /^data:([^;,]*)/.exec(parts[0]);
    var type = (meta && meta[1]) || record.file.type || 'application/octet-stream';
    var binary = window.atob(parts[1] || '');
    var bytesOut = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytesOut[i] = binary.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([bytesOut], { type: type }));
    var opened = window.open(url, '_blank', 'noopener');
    if (!opened) {
      /* a blocked popup is not a failure of the file: offer the same bytes as a download */
      var a = document.createElement('a');
      a.href = url;
      a.download = record.file.name || 'certificate';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  }

  function status(text, kind) {
    var el = document.getElementById('ach-status');
    if (!el) return;
    el.textContent = text || '';
    el.setAttribute('data-kind', kind || 'info');
  }

  function submit(form) {
    var button = document.getElementById('ach-save');
    var title = (document.getElementById('ach-title') || {}).value || '';
    var issuer = (document.getElementById('ach-issuer') || {}).value || '';
    var completedOn = (document.getElementById('ach-finished') || {}).value || '';
    var startedOn = (document.getElementById('ach-started') || {}).value || '';
    var endedOn = (document.getElementById('ach-ended') || {}).value || '';
    var hoursRaw = (document.getElementById('ach-hours') || {}).value || '';
    /* The month the certificate prints is still what `finished` holds: it is derived from the day
       the reader picked, not asked for twice. A date they left empty leaves the month empty. */
    var finished = /^\d{4}-\d{2}-\d{2}$/.test(completedOn) ? completedOn.slice(0, 7) : '';
    var link = (document.getElementById('ach-link') || {}).value || '';
    var repoUrl = (document.getElementById('ach-repo') || {}).value || '';
    var postUrl = (document.getElementById('ach-post') || {}).value || '';
    var picker = document.getElementById('ach-file');
    var file = picker && picker.files && picker.files[0] ? picker.files[0] : null;

    if (!String(title).trim()) {
      status('Give the achievement a name first.', 'warn');
      var field = document.getElementById('ach-title');
      if (field && field.focus) field.focus();
      return;
    }
    if (link && !/^https?:\/\//i.test(String(link).trim())) {
      status('The link has to start with http:// or https://.', 'warn');
      return;
    }
    /* Said out loud rather than dropped quietly: an address the row will not keep is worth one
       sentence now, not a field that looks filled and saves nothing. */
    if (String(repoUrl).trim() && !/^https:\/\/(www\.)?github\.com\/[^\s\/]+\/[^\s\/]+\/?(\.git)?$/i.test(String(repoUrl).trim())) {
      status('The repository has to be the project itself, like https://github.com/you/project, not your profile.', 'warn');
      var repoField = document.getElementById('ach-repo');
      if (repoField && repoField.focus) repoField.focus();
      return;
    }
    if (String(postUrl).trim() && !/^https:\/\/(www\.)?linkedin\.com\/(posts|pulse|feed\/update)\//i.test(String(postUrl).trim())) {
      status('The LinkedIn address has to be the post itself, like https://www.linkedin.com/posts/...', 'warn');
      var postField = document.getElementById('ach-post');
      if (postField && postField.focus) postField.focus();
      return;
    }
    /* Hours the route would refuse are said here, in the form's own words, rather than sent and
       answered with a 400: the box takes a number, but a number can still be out of range. */
    var hoursNumber = String(hoursRaw).trim() === '' ? null : Number(hoursRaw);
    if (String(hoursRaw).trim() !== '' && (!Number.isFinite(hoursNumber) || hoursNumber < 0 || hoursNumber > 100000)) {
      status('Hours has to be a number of hours between 0 and 100000, or left empty.', 'warn');
      var hoursField = document.getElementById('ach-hours');
      if (hoursField && hoursField.focus) hoursField.focus();
      return;
    }
    if (button) { button.disabled = true; button.textContent = 'Saving...'; }
    status('Saving ' + whereKept() + '...', 'info');

    /* The catalogue course the reader picked in the title box, if they picked one. It is the only
       link between this record and the plan box for the same course: without it a proven
       completion can only be drawn beside the path, never tick it. */
    var titleField = document.getElementById('ach-title');
    var courseId = titleField && titleField.getAttribute ? String(titleField.getAttribute('data-course-id') || '') : '';
    add({
      title: title, issuer: issuer, finished: finished, link: link, file: file, course_id: courseId,
      completed_on: completedOn, started_on: startedOn, ended_on: endedOn, hours: hoursRaw,
      repo_url: repoUrl, linkedin_url: postUrl
    }).then(function (result) {
      if (button) { button.disabled = false; button.textContent = 'Save this achievement'; }
      if (!result.ok) { status(result.message || 'That could not be saved.', 'warn'); return; }
      if (form && form.reset) form.reset();
      var nameLine = document.getElementById('ach-file-name');
      if (nameLine) nameLine.textContent = 'No file chosen yet';
      /* The form reset clears the boxes; the sentences under them are not boxes. A catalogue hint
         left standing after a save describes the row that was just stored, under the empty form
         for the next one. */
      var courseLine = document.getElementById('ach-course');
      if (courseLine) { courseLine.textContent = ''; courseLine.hidden = true; }
      var hoursLine = document.getElementById('ach-hours-note');
      if (hoursLine) { hoursLine.textContent = ''; hoursLine.hidden = true; }
      render();
      var state = stateOf(result.record);
      /* A stored link whose address belongs to another issuer is still a claim, and the toast
         says which page the link is on rather than what to do about it. */
      var given = result.record && result.record.link ? checkLink(result.record.link, result.record.issuer) : null;
      var line = state === 'checked'
        ? 'Saved. The link is on ' + (checkLink(result.record.link, result.record.issuer).issuer || 'the issuer') + '\'s verification page.'
        : state === 'attached'
          ? (onAccount() ? 'Saved to your account, with the certificate.' : 'Saved in this browser, with the certificate.')
          : given && given.reason === 'mismatch'
            ? 'Saved as a claim: that link is ' + given.page + ', not the issuer you named.'
            : given && given.reason === 'unknown'
              ? 'Saved as a claim: that address is not one this page can check.'
              : 'Saved as a claim.';
      if (result.notes && result.notes.length) line += ' ' + result.notes.join(' ');
      status(line, state === 'claimed' ? 'warn' : 'ok');
      var row = document.querySelector('.hyt-ach-row[data-id="' + result.record.id + '"]');
      if (row && row.scrollIntoView) row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  function mount() {
    try { loadViews(); } catch (err) { /* a view that cannot read its plan still draws the rows */ }
    /* The provider view asks the catalogue for the names on his rows, so it can only run after
       the rows have arrived: run at mount, it asked about nobody and answered "no provider". */
    if (onAccount()) loadRemote().then(function () { render(); loadViews(); });
    document.addEventListener('hyt:session-ready', function () {
      if (onAccount()) loadRemote().then(function () { render(); loadViews(); });
    });
    var form = document.getElementById('ach-form');
    if (!form || form.getAttribute('data-mounted') === '1') return;
    form.setAttribute('data-mounted', '1');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      submit(form);
    });
    /* The picker's own chrome is hidden, so this button is what a student presses and this line
       is what says which file was chosen. A form reset after a save clears the file, so the line
       goes back to its first reading rather than naming a file that is no longer there. */
    var choose = document.getElementById('ach-choose-btn');
    var picker = document.getElementById('ach-file');
    var pickerName = document.getElementById('ach-file-name');
    if (choose && picker) {
      choose.addEventListener('click', function () { picker.click(); });
    }
    if (picker && pickerName) {
      picker.addEventListener('change', function () {
        var chosen = picker.files && picker.files[0];
        pickerName.textContent = chosen ? chosen.name : 'No file chosen yet';
      });
    }
    /* The rows and the certificates gallery are two hosts, and the handler was on the first one
       only: "Open the certificate" was a button nothing listened to, so pressing it did nothing at
       all. One handler, on both. */
    ['ach-list', 'ach-file-grid'].forEach(function (hostId) {
      var host = document.getElementById(hostId);
      if (!host || host.getAttribute('data-wired-open') === '1') return;
      host.setAttribute('data-wired-open', '1');
      host.addEventListener('click', function (e) {
        var target = e.target && e.target.closest ? e.target.closest('[data-remove],[data-open]') : null;
        if (!target) return;
        var removeId = target.getAttribute('data-remove');
        if (removeId) {
          if (remove(removeId)) {
            render();
            status('Removed. It is off your roadmap too.', 'info');
          }
          return;
        }
        var openId = target.getAttribute('data-open');
        if (openId) openFile(openId);
      });
    });
    window.addEventListener('hyt:achievements-changed', render);
    render();
  }

  function wireViews() {
    var bar = document.getElementById('ach-subbar');
    if (bar && bar.getAttribute('data-wired') !== '1') {
      bar.setAttribute('data-wired', '1');
      bar.addEventListener('click', function (event) {
        var btn = event.target && event.target.closest ? event.target.closest('[data-ach-view]') : null;
        if (!btn) return;
        showView(btn.getAttribute('data-ach-view'));
      });
    }
    [['ach-q-track', 'track'], ['ach-q-providers', 'providers']].forEach(function (pair) {
      var input = document.getElementById(pair[0]);
      if (!input || input.getAttribute('data-wired') === '1') return;
      input.setAttribute('data-wired', '1');
      input.addEventListener('input', function () {
        views.term[pair[1]] = input.value || '';
        render();
      });
    });
    var open = document.getElementById('ach-add-open');
    var card = document.getElementById('ach-add-card');
    if (open && card && open.getAttribute('data-wired') !== '1') {
      open.setAttribute('data-wired', '1');
      open.addEventListener('click', function () {
        var show = card.hidden;
        card.hidden = !show;
        open.setAttribute('aria-expanded', show ? 'true' : 'false');
        if (show && card.scrollIntoView) card.scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
    }
    showView(views.current);
  }

  /* One read at a time: mount asks for the views, and the session-ready event asks again a beat
     later, so the account was asked for the same plans twice on every load. A read in flight is
     the answer the second caller would have asked for. */
  var viewsLoading = null;
  /* the session whose plans and providers are already in views: mount asks, then the session-ready
     event asks again a beat later, and the second ask was the same question about the same account */
  var viewsFor = null;

  function loadViews() {
    if (viewsLoading) return viewsLoading;
    if (viewsFor !== null && viewsFor === apiToken()) return Promise.resolve();
    wireViews();
    viewsLoading = Promise.all([loadPlans(), loadProviders()]).then(function () {
      render();
      wireViews();
      viewsFor = apiToken();
      viewsLoading = null;
    }).catch(function () { viewsLoading = null; render(); });
    return viewsLoading;
  }

  window.HYT_ACHIEVEMENTS = {
    list: list,
    add: add,
    remove: remove,
    stateOf: stateOf,
    checkLink: checkLink,
    roadmapItems: roadmapItems,
    whereKept: whereKept,
    onAccount: onAccount,
    monthLabel: monthLabel,
    mount: mount,
    render: render,
    ISSUERS: ISSUERS,
    KEY_PREFIX: KEY_PREFIX,
    MAX_FILE_CHARS: MAX_FILE_CHARS,
    MAX_TOTAL_CHARS: MAX_TOTAL_CHARS,
    storeKey: storeKey
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})(window);
