/* Roadmap files, the way he described them: open documents in the strip, no box under it.
 *
 * The strip carries what you are in. Each open roadmap is a chip with an icon that says what it is -
 * a folder-with-a-document when the roadmap sits inside a folder, a plain document when it stands on
 * its own - and its own close control. The picker is a select in the same strip, grouped by folder,
 * so nothing opens as a panel under the row: choosing a roadmap opens it into the plan, and the tools
 * bar follows the strip directly.
 *
 * Move and + New Roadmap stay reachable from the strip: Move writes the open roadmap's folder through
 * an inline field with the existing folders as suggestions (a folder exists by receiving a roadmap),
 * and + New Roadmap opens the naming form that was already on the page.
 *
 * The button and the chips are added to the strip by this file rather than drawn in the surface's
 * markup: the surface is mounted by the dashboard too, and this belongs to the roadmap page.
 */
(function () {
  'use strict';

  var STORE = 'hyt_roadmap_open_docs';

  function token() {
    try { return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || ''; } catch (e) { return ''; }
  }
  function base() {
    var b = window.HYT_API_BASE;
    if (b === undefined || b === null || b === '') b = '/api/v1';
    return String(b).replace(/\/+$/, '');
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function trackLabel(track) {
    var L = window.HYT_LABELS;
    if (L && typeof L.trackLabel === 'function') {
      var label = L.trackLabel(track);
      if (label) return label;
    }
    return String(track || '');
  }
  function nameOf(row) { return String((row && row.name) || trackLabel(row && row.track) || 'Untitled roadmap'); }
  function countOf(row) {
    var boxes = Number(row && row.boxes) || 0, done = Number(row && row.done) || 0;
    return boxes ? done + ' of ' + boxes + ' steps' : 'No steps yet';
  }
  function graph() { return window.HYT_ROADMAP || null; }
  function currentId() {
    var R = graph();
    return R && typeof R.projectId === 'function' ? String(R.projectId() || '') : '';
  }
  function rowFor(id) {
    return rows.filter(function (r) { return String(r.projectId) === String(id); })[0] || null;
  }
  function folderOfRow(id) {
    var row = rowFor(id);
    return row ? String(row.folder || '') : '';
  }

  /* Two glyphs, drawn the way the dock draws its own: 24-unit box, 2px stroke, currentColor, no
     fill. The folder glyph carries a document when the roadmap it stands for is inside a folder. */
  function iconFile(size) {
    var n = size || 14;
    return '<svg class="hyt-ico" width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none"'
      + ' stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
  }
  function iconFiled(size) {
    var n = size || 14;
    return '<svg class="hyt-ico" width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none"'
      + ' stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'
      + '<path d="M9 13h6M9 16h4"/></svg>';
  }

  var pick = null;        /* the select in the strip */
  var docsHost = null;    /* the chips: what is open */
  var moveBtn = null;
  var moveField = null;
  var rows = [];
  var openDocs = [];
  var closed = {};
  var readState = 'idle';
  var lastDocs = '';
  var lastPick = '';
  var pressedId = '';
  var pressedAt = 0;

  function saveDocs() {
    try { window.sessionStorage.setItem(STORE, JSON.stringify(openDocs)); } catch (e) { /* private mode */ }
  }
  function loadDocs() {
    try {
      var raw = window.sessionStorage.getItem(STORE);
      var list = raw ? JSON.parse(raw) : [];
      openDocs = Array.isArray(list) ? list.filter(function (d) { return d && d.id; }) : [];
    } catch (e) { openDocs = []; }
    var id = currentId();
    if (id && !closed[id] && !openDocs.some(function (d) { return String(d.id) === id; })) {
      openDocs.push({ id: id, name: '' });
    }
    saveDocs();
  }
  function docName(d) {
    var row = rowFor(d.id);
    return row ? nameOf(row) : (d.name || 'Roadmap');
  }

  /* ── the chips: what is open ────────────────────────────────────────────── */
  function paintDocs() {
    if (!docsHost) return;
    var active = currentId();
    if (!openDocs.length) {
      if (lastDocs !== '') { lastDocs = ''; docsHost.innerHTML = ''; }
      docsHost.hidden = true;
      return;
    }
    docsHost.hidden = false;
    var html = openDocs.map(function (d) {
      var isOn = String(d.id) === active;
      var folder = folderOfRow(d.id);
      var label = docName(d);
      var icon = folder ? iconFiled() : iconFile();
      var title = folder ? label + ' - in ' + folder : label + ' - stands on its own';
      return '<span class="hyt-doc' + (isOn ? ' is-on' : '') + '">'
        + '<button type="button" class="hyt-doc-name" data-open="' + esc(d.id) + '"'
        + (isOn ? ' aria-current="true"' : '')
        + ' title="' + esc(title) + '" aria-label="' + esc(title) + '">'
        + icon + '<span class="hyt-doc-label">' + esc(label) + '</span>'
        + (folder ? '<span class="hyt-doc-folder">' + esc(folder) + '</span>' : '')
        + '</button>'
        + '<button type="button" class="hyt-doc-close" data-close="' + esc(d.id) + '" aria-label="Close ' + esc(label) + '">'
        + '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
        + '</button></span>';
    }).join('');
    if (html === lastDocs) return;
    lastDocs = html;
    docsHost.innerHTML = html;
  }

  function wireDocs() {
    if (!docsHost || docsHost.getAttribute('data-hyt-wired')) return;
    docsHost.setAttribute('data-hyt-wired', '1');
    docsHost.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var closeBtn = t.closest('[data-close]');
      if (closeBtn) { e.preventDefault(); e.stopPropagation(); closeDoc(closeBtn.getAttribute('data-close')); return; }
      var openBtn = t.closest('[data-open]');
      var pressed = pressedId && (Date.now() - pressedAt) < 5000 ? pressedId : '';
      pressedId = '';
      var wanted = pressed || (openBtn ? String(openBtn.getAttribute('data-open') || '') : '');
      if (wanted) openDoc(wanted);
    });
    docsHost.addEventListener('pointerdown', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('[data-open]') : null;
      pressedId = row ? String(row.getAttribute('data-open') || '') : '';
      pressedAt = Date.now();
    }, true);
  }

  function openDoc(id) {
    var R = graph();
    if (!id || !R || typeof R.openProject !== 'function') return;
    delete closed[String(id)];
    if (!openDocs.some(function (d) { return String(d.id) === String(id); })) {
      openDocs.push({ id: String(id), name: '' });
      saveDocs();
      paintDocs();
    }
    if (String(R.projectId()) === String(id)) return;
    R.openProject(id).then(function (opened) {
      if (!opened) say('That roadmap could not be opened just now.');
      paintAll();
      load();
    });
  }

  function closeDoc(id) {
    var wasActive = String(currentId()) === String(id);
    closed[String(id)] = true;
    openDocs = openDocs.filter(function (d) { return String(d.id) !== String(id); });
    saveDocs();
    if (!wasActive) { paintAll(); return; }
    var next = openDocs[openDocs.length - 1];
    if (next) { openDoc(next.id); return; }
    var R = graph();
    if (R && typeof R.clearProject === 'function') R.clearProject();
    paintAll();
  }

  function say(text) {
    var status = document.getElementById('hyt-rm-status');
    if (status) status.textContent = text;
  }

  /* ── the picker: a select in the strip, grouped by folder ───────────────── */
  function paintPick() {
    if (!pick) return;
    var active = currentId();
    var byFolder = {};
    var loose = [];
    rows.forEach(function (r) {
      var f = String(r.folder || '');
      if (f) { (byFolder[f] = byFolder[f] || []).push(r); } else { loose.push(r); }
    });
    function option(r) {
      /* The folder a roadmap is filed in is part of its line: the list groups by folder, and a row
         that only read its name and its steps made a move into a folder invisible - the row looked
         exactly the same before and after. */
      var folder = String(r.folder || '');
      return '<option value="' + esc(r.projectId) + '"'
        + (String(r.projectId) === active ? ' selected' : '') + '>'
        + esc(nameOf(r)) + (folder ? ' \u00b7 ' + esc(folder) : '') + ' - ' + esc(countOf(r)) + '</option>';
    }
    /* The select carries the read's own answer: reading, failed and empty are three different
       first options, so a page with no backend says the read failed instead of claiming the
       account holds nothing. */
    var head;
    if (readState === 'idle') head = '<option value="" disabled>Reading your roadmaps\u2026</option>';
    else if (readState === 'failed') head = '<option value="" disabled>Your roadmaps could not be read</option>';
    /* The first option says the one thing the select knows: there is no roadmap yet. It used to
       carry the whole sentence "\u2014 + New Roadmap starts one", and the control beside it is that
       button: inside the strip the sentence was cut at every width ("No roadmaps yet \u2014 + New R..."),
       which reads as a broken control rather than an empty list. The way in is the button; the
       select only has to say what it holds. */
    else if (!rows.length) head = '<option value="" selected>No roadmaps yet</option>';
    else head = '<option value=""' + (active ? '' : ' selected') + '>First Roadmap</option>';
    var html = head;
    Object.keys(byFolder).sort(function (a, b) { return a.localeCompare(b); }).forEach(function (f) {
      html += '<optgroup label="' + esc(f) + '">' + byFolder[f].map(option).join('') + '</optgroup>';
    });
    if (loose.length) {
      html += Object.keys(byFolder).length
        ? '<optgroup label="Not in a folder">' + loose.map(option).join('') + '</optgroup>'
        : loose.map(option).join('');
    }
    if (html === lastPick) return;
    lastPick = html;
    pick.innerHTML = html;
    pick.value = active || '';
  }

  /* ── moving the open roadmap into a folder ──────────────────────────────── */
  function paintMove() {
    if (!moveBtn) return;
    var open = !!currentId();
    moveBtn.hidden = !open;
    if (!open && moveField) { moveField.hidden = true; }
    var list = document.getElementById('hyt-folder-list');
    if (!list) return;
    var names = [];
    rows.forEach(function (r) {
      var f = String(r.folder || '');
      if (f && names.indexOf(f) < 0) names.push(f);
    });
    names.sort();
    var html = names.map(function (f) { return '<option value="' + esc(f) + '"></option>'; }).join('');
    if (list.innerHTML !== html) list.innerHTML = html;
  }

  function openMoveField() {
    if (!moveField) return;
    var open = currentId();
    if (!open) return;
    moveField.hidden = false;
    var input = moveField.querySelector('input');
    if (input) {
      input.value = folderOfRow(open);
      try { input.focus(); input.select(); } catch (e) { /* still usable */ }
    }
  }

  function applyMove(folder) {
    var id = currentId();
    if (!id || !token()) return;
    fetch(base() + '/roadmap/projects/' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      credentials: 'omit',
      body: JSON.stringify({ folder: String(folder || '') }),
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (body) {
      if (!body) { say('That roadmap could not be moved just now.'); return; }
      say(folder ? 'Moved into ' + folder + '.' : 'Taken out of its folder.');
      if (moveField) moveField.hidden = true;
      lastPick = '';
      load();
    }).catch(function () { say('That roadmap could not be moved just now.'); });
  }

  function load() {
    if (!token()) { readState = 'ok'; rows = []; paintAll(); return; }
    fetch(base() + '/roadmaps', { headers: { Authorization: 'Bearer ' + token() }, credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) {
        if (!body || !body.roadmaps) { readState = 'failed'; paintAll(); return; }
        rows = body.roadmaps.filter(function (r) { return r && r.projectId; })
          /* newest first, by the id's own digits: the ids read p12, p9, so a plain numeric cast is
             NaN and a plain string compare puts p9 above p12. */
          .sort(function (a, b) { return String(b.projectId).localeCompare(String(a.projectId), undefined, { numeric: true }); });
        readState = 'ok';
        loadDocs();
        paintAll();
      })
      .catch(function () { readState = 'failed'; paintAll(); });
  }

  /* The press id is captured at pointerdown, so a redraw during the press can no longer send the
     press somewhere else - which is why there is no need to hold painting back while the pointer is
     down, and no pending paint that a select's change could leave stranded. */
  function paintAll() {
    paintPick();
    paintDocs();
    paintMove();
  }

  /* ── the controls in the strip ──────────────────────────────────────────── */
  function mountControl() {
    if (document.getElementById('hyt-roadmap-pick')) return;
    var tabs = document.querySelector('.hyt-rm-tabs');
    if (!tabs || !tabs.parentNode) return;

    var wrap = document.createElement('span');
    wrap.className = 'hyt-roadmap-controls';
    wrap.innerHTML = '<label class="hyt-sr-only" for="hyt-roadmap-pick">Open a roadmap</label>'
      + '<select class="hyt-roadmap-pick" id="hyt-roadmap-pick"></select>'
      + '<button type="button" class="hyt-roadmap-move" id="hyt-roadmap-move" hidden>Move</button>'
      + '<span class="hyt-roadmap-move-field" id="hyt-roadmap-move-field" hidden>'
      + '<input type="text" maxlength="80" id="hyt-roadmap-folder" list="hyt-folder-list" placeholder="Folder name" aria-label="Folder for this roadmap">'
      + '<datalist id="hyt-folder-list"></datalist>'
      + '</span>'
      + '<button type="button" class="hyt-roadmap-new" id="hyt-roadmap-new">+ New Roadmap</button>';
    var planTab = document.getElementById('hyt-tab-plan');
    if (planTab && planTab.parentNode === tabs && planTab.nextSibling) tabs.insertBefore(wrap, planTab.nextSibling);
    else tabs.appendChild(wrap);

    /* the chips sit under the strip, and the tools bar follows them: no panel between */
    docsHost = document.createElement('div');
    docsHost.className = 'hyt-open-docs';
    docsHost.id = 'hyt-open-docs';
    docsHost.setAttribute('aria-label', 'Open roadmaps');
    docsHost.hidden = true;
    tabs.parentNode.insertBefore(docsHost, tabs.nextSibling);

    pick = document.getElementById('hyt-roadmap-pick');
    moveBtn = document.getElementById('hyt-roadmap-move');
    moveField = document.getElementById('hyt-roadmap-move-field');

    pick.addEventListener('change', function () {
      var id = pick.value;
      if (!id) {
        var R = graph();
        if (R && typeof R.clearProject === 'function') R.clearProject();
        paintAll();
        return;
      }
      openDoc(id);
    });
    moveBtn.addEventListener('click', openMoveField);
    var input = moveField.querySelector('input');
    if (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); applyMove(input.value); }
        if (e.key === 'Escape') { moveField.hidden = true; }
      });
      input.addEventListener('blur', function () { setTimeout(function () { if (moveField && !moveField.hidden) applyMove(input.value); }, 120); });
    }
    var newBtn = document.getElementById('hyt-roadmap-new');
    if (newBtn) {
      newBtn.addEventListener('click', function () {
        var S = window.HYT_ROADMAP_SURFACE;
        if (S && typeof S.openProjectForm === 'function') { S.openProjectForm(); return; }
        var form = document.getElementById('hyt-project-form');
        if (form) form.hidden = false;
      });
    }
  }

  function start() {
    mountControl();
    docsHost = docsHost || document.getElementById('hyt-open-docs');
    wireDocs();
    paintAll();
    load();
    var reloadTimer = 0;
    document.addEventListener('hyt:roadmap-change', function () {
      paintAll();
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(load, 1200);
    });
    document.addEventListener('hyt:roadmap-project', function () { load(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
    [600, 1600, 3200].forEach(function (ms) { setTimeout(load, ms); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
