/* Roadmap files, the way he described them: open documents, not a catalogue.
 *
 * The button beside "My plan" is the picker. Press it and the plan files on the account are listed;
 * choosing one opens it into the plan. What is open behaves like a tab: several at once, each
 * closable, and the row under the strip shows what is OPEN rather than every file that exists.
 * Close them all and the page is back on First Roadmap, which is the state it starts in. A new one
 * can be made from inside an open one.
 *
 * The button is added to the strip by this file rather than drawn in the surface's markup: the
 * surface is mounted by the dashboard too, and the picker belongs to the roadmap page.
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

  var host = null;        /* the picker's list of plan files */
  var docsHost = null;    /* the row of open documents */
  var rows = [];
  var openDocs = [];      /* [{ id, name }] - what is open, in the order it was opened */
  var readState = 'idle'; /* idle | ok | failed */
  var closed = {};         /* documents the person closed, so a read cannot put them back */
  var lastPicker = '';
  /* A press on the picker must not be spent on a row that was replaced under it: the list is
     redrawn when the account's answer arrives, and a redraw between press and release put the press
     on whatever landed at that point - the wrong roadmap, or none at all. While the pointer is down
     the redraw waits; it runs on release. */
  var pressing = false;
  var pendingPaint = false;
  /* The roadmap the press went down on. A press belongs to the row it started on, whatever the list
     does before it is released: the id is read at pointerdown and the open uses that id, not the
     element that happens to be under the cursor at release. */
  var pressedId = '';
  var pressedAt = 0;
  var lastDocs = '';

  function loadDocs() {
    try {
      var raw = window.sessionStorage.getItem(STORE);
      var list = raw ? JSON.parse(raw) : [];
      openDocs = Array.isArray(list) ? list.filter(function (d) { return d && d.id; }) : [];
    } catch (e) { openDocs = []; }
    /* Whatever the page has open is a tab: the one it opened on, and the one just made or opened
       from the picker. A document the person closed is not put back by the next read - that is what
       the closed map is for. */
    var id = currentId();
    if (id && !closed[id] && !openDocs.some(function (d) { return String(d.id) === id; })) {
      var row = rows.filter(function (r) { return String(r.projectId) === id; })[0];
      openDocs.push({ id: id, name: row ? nameOf(row) : '' });
    }
    saveDocs();
  }
  function saveDocs() {
    try { window.sessionStorage.setItem(STORE, JSON.stringify(openDocs)); } catch (e) { /* private mode */ }
  }
  function docName(d) {
    if (d.name) return d.name;
    var row = rows.filter(function (r) { return String(r.projectId) === String(d.id); })[0];
    return row ? nameOf(row) : 'Roadmap';
  }

  /* ── what is open ───────────────────────────────────────────────────────── */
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
      return '<span class="hyt-doc' + (isOn ? ' is-on' : '') + '">'
        + '<button type="button" class="hyt-doc-name" data-open="' + esc(d.id) + '"'
        + (isOn ? ' aria-current="true"' : '') + ' title="Open ' + esc(docName(d)) + '">' + esc(docName(d)) + '</button>'
        + '<button type="button" class="hyt-doc-close" data-close="' + esc(d.id) + '" aria-label="Close ' + esc(docName(d)) + '">'
        + '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
        + '</button></span>';
    }).join('');
    if (html === lastDocs) return;
    lastDocs = html;
    docsHost.innerHTML = html;
  }

  /* One listener on the row, not one per chip: the row is redrawn whenever the plan changes, and a
     listener attached to the node that was there a moment ago is a press that does nothing. */
  function wireDocs() {
    if (!docsHost || docsHost.getAttribute('data-hyt-wired')) return;
    docsHost.setAttribute('data-hyt-wired', '1');
    docsHost.addEventListener('click', function (e) {
      var t = e.target;
      var closeBtn = t && t.closest ? t.closest('[data-close]') : null;
      if (closeBtn) { e.preventDefault(); e.stopPropagation(); closeDoc(closeBtn.getAttribute('data-close')); return; }
      var openBtn = t && t.closest ? t.closest('[data-open]') : null;
      if (openBtn) openDoc(openBtn.getAttribute('data-open'));
    });
  }

  function openDoc(id) {
    var R = graph();
    if (!id || !R || typeof R.openProject !== 'function') return;
    /* Opening a document is what puts it in the row: the tab carries the name it was opened under,
       so a closed tab cannot leave its name behind on the one that took over. */
    delete closed[String(id)];
    if (!openDocs.some(function (d) { return String(d.id) === String(id); })) {
      var row = rows.filter(function (r) { return String(r.projectId) === String(id); })[0];
      openDocs.push({ id: String(id), name: row ? nameOf(row) : '' });
      saveDocs();
      paintDocs();
    }
    if (String(R.projectId()) === String(id)) return;
    R.openProject(id).then(function (opened) {
      if (!opened) say('That roadmap could not be opened just now.');
      paintDocs();
      load();
    });
  }

  function closeDoc(id) {
    var wasActive = String(currentId()) === String(id);
    closed[String(id)] = true;
    openDocs = openDocs.filter(function (d) { return String(d.id) !== String(id); });
    saveDocs();
    if (!wasActive) { paintDocs(); return; }
    var next = openDocs[openDocs.length - 1];
    if (next) { openDoc(next.id); return; }
    /* nothing open: back to First Roadmap, the state the page starts in */
    var R = graph();
    if (R && typeof R.clearProject === 'function') R.clearProject();
    paintDocs();
  }

  /* ── the picker ─────────────────────────────────────────────────────────── */

  /* Two glyphs, drawn the way the dock draws its own: 24-unit box, 2px stroke, currentColor, no
     fill. A folder is a folder because of its shape, not because its name is in capitals. */
  function iconFolder(size) {
    var n = size || 15;
    return '<svg class="hyt-ico" width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none"'
      + ' stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
  }
  function iconFile(size) {
    var n = size || 15;
    return '<svg class="hyt-ico" width="' + n + '" height="' + n + '" viewBox="0 0 24 24" fill="none"'
      + ' stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
  }
  function say(text) {
    var status = document.getElementById('hyt-rm-status');
    if (status) status.textContent = text;
  }

  function fileRow(row) {
    var isOn = String(row.projectId) === currentId();
    var meta = [trackLabel(row.track), countOf(row)].filter(Boolean).join(' \u00b7 ');
    return '<div class="hyt-roadmap-row' + (isOn ? ' is-on' : '') + '">'
      + '<button type="button" class="hyt-roadmap-entry" data-open="' + esc(row.projectId) + '"'
      + (isOn ? ' aria-current="true"' : '')
      + ' title="Open ' + esc(nameOf(row)) + '">'
      + '<span class="hyt-roadmap-entry-head">' + iconFile() + '<span class="hyt-roadmap-entry-name">' + esc(nameOf(row)) + '</span></span>'
      + '<span class="hyt-roadmap-entry-meta">' + esc(meta) + '</span>'
      + '</button>'
      + '<button type="button" class="hyt-roadmap-move" data-move="' + esc(row.projectId) + '"'
      + ' aria-expanded="false" aria-label="Move ' + esc(nameOf(row)) + ' to a folder">Move</button>'
      + '<div class="hyt-move-menu" data-move-menu="' + esc(row.projectId) + '" hidden></div>'
      + '</div>';
  }

  /* Where a roadmap can be moved to: the folders that exist, an input that makes a new one, and -
     for a roadmap already in a folder - the way back out. A folder comes into being by receiving a
     roadmap, so there is no control here that makes an empty one. */
  function moveMenu(row) {
    var folders = [];
    rows.forEach(function (r) {
      var f = String(r.folder || '');
      if (f && folders.indexOf(f) < 0) folders.push(f);
    });
    folders.sort();
    var html = '';
    folders.forEach(function (f) {
      if (f === String(row.folder || '')) return;
      html += '<button type="button" class="hyt-move-to" data-move-to="' + esc(f) + '">' + esc(f) + '</button>';
    });
    if (row.folder) html += '<button type="button" class="hyt-move-to" data-move-to="">No folder</button>';
    html += '<span class="hyt-move-new">'
      + '<input type="text" maxlength="80" class="hyt-move-input" data-move-input="' + esc(row.projectId) + '"'
      + ' placeholder="New folder\u2026" aria-label="New folder name">'
      + '<button type="button" class="hyt-move-add" data-move-add="' + esc(row.projectId) + '">Add</button>'
      + '</span>';
    return html;
  }

  function paintPicker() {
    if (!host) return;
    if (pressing) { pendingPaint = true; return; }
    var html = '';
    /* The sentence under the list is about the read, and only says "none" when the account
       answered and the answer was none. A read that has not landed, or one that failed, is a
       different sentence - the page must not report an absence it has not established. */
    if (readState === 'idle') {
      html += '<p class="hyt-roadmap-empty" id="hyt-roadmap-read">Reading your roadmaps\u2026</p>';
    } else if (readState === 'failed') {
      html += '<p class="hyt-roadmap-empty" id="hyt-roadmap-read">Your roadmaps could not be read just now. Reload to try again.</p>';
    } else if (!rows.length) {
      html += '<p class="hyt-roadmap-empty" id="hyt-roadmap-read">No roadmaps on your account yet. + New Roadmap starts the first one.</p>';
    }
    /* Folders hold roadmaps; a roadmap with no folder stands on its own. Both are drawn the same
       way - the same row, the same name and count, the same Move control - so the grouping is a
       heading over a list rather than two kinds of thing. The roadmap you are in is marked wherever
       it sits. */
    var byFolder = {};
    var loose = [];
    rows.forEach(function (r) {
      var f = String(r.folder || '');
      if (f) { (byFolder[f] = byFolder[f] || []).push(r); } else { loose.push(r); }
    });
    Object.keys(byFolder).sort(function (a, b) { return a.localeCompare(b); }).forEach(function (f) {
      html += '<div class="hyt-folder" role="group" aria-label="Folder ' + esc(f) + '">'
        + '<span class="hyt-folder-name">' + iconFolder() + '<span>' + esc(f) + '</span></span>'
        + byFolder[f].map(fileRow).join('')
        + '</div>';
    });
    if (loose.length) {
      html += '<div class="hyt-folder hyt-folder-loose" role="group" aria-label="Roadmaps not in a folder">';
      if (Object.keys(byFolder).length) html += '<span class="hyt-folder-name">' + iconFolder() + '<span>Not in a folder</span></span>';
      html += loose.map(fileRow).join('') + '</div>';
    }
    if (html === lastPicker) return;
    lastPicker = html;
    host.innerHTML = html;
  }

  function wirePicker() {
    if (!host || host.getAttribute('data-hyt-wired')) return;
    host.setAttribute('data-hyt-wired', '1');
    host.addEventListener('pointerdown', function (e) {
      pressing = true;
      var row = e.target && e.target.closest ? e.target.closest('[data-open]') : null;
      pressedId = row ? String(row.getAttribute('data-open') || '') : '';
      pressedAt = Date.now();
    }, true);
    document.addEventListener('pointerup', function () {
      setTimeout(function () {
        pressing = false;
        if (pendingPaint) { pendingPaint = false; paintPicker(); }
      }, 0);
    }, true);
    host.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var moveBtn = t.closest('[data-move]');
      if (moveBtn) {
        var id = moveBtn.getAttribute('data-move');
        var menu = host.querySelector('[data-move-menu="' + id + '"]');
        var row = rows.filter(function (r) { return String(r.projectId) === String(id); })[0];
        if (!menu || !row) return;
        var opening = menu.hidden;
        host.querySelectorAll('[data-move-menu]').forEach(function (m) { m.hidden = true; });
        host.querySelectorAll('[data-move]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
        if (opening) {
          menu.innerHTML = moveMenu(row);
          menu.hidden = false;
          moveBtn.setAttribute('aria-expanded', 'true');
        }
        return;
      }
      var toFolder = t.closest('[data-move-to]');
      if (toFolder) {
        var rowEl = toFolder.closest('[data-move-menu]');
        if (rowEl) moveTo(rowEl.getAttribute('data-move-menu'), toFolder.getAttribute('data-move-to'));
        return;
      }
      var addBtn = t.closest('[data-move-add]');
      if (addBtn) {
        var wanted = addBtn.getAttribute('data-move-add');
        var input = host.querySelector('[data-move-input="' + wanted + '"]');
        var name = input ? String(input.value || '').trim() : '';
        if (!name) { if (input) input.focus(); return; }
        moveTo(wanted, name);
        return;
      }
      /* the press decides which roadmap opens, and the press was the pointerdown: what the list did
         in between is not the person's choice */
      var openBtn = t.closest('[data-open]');
      var pressed = pressedId && (Date.now() - pressedAt) < 5000 ? pressedId : '';
      pressedId = '';
      var wanted = pressed || (openBtn ? String(openBtn.getAttribute('data-open') || '') : '');
      if (!wanted) return;
      if (window.HYT_ROADMAP_MENU) window.HYT_ROADMAP_MENU.close();
      openDoc(wanted);
    });
  }

  /* A move is the PATCH the route already answers: the roadmap keeps its name and its plan, and the
     folder it lands in exists because this row is in it. */
  function moveTo(id, folder) {
    if (!token()) { say('Sign in to organise your roadmaps.'); return; }
    fetch(base() + '/roadmap/projects/' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      credentials: 'omit',
      body: JSON.stringify({ folder: String(folder || '') }),
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (body) {
      if (!body) { say('That roadmap could not be moved just now.'); return; }
      say(folder ? 'Moved into ' + folder + '.' : 'Taken out of its folder.');
      lastPicker = '';
      load();
    }).catch(function () { say('That roadmap could not be moved just now.'); });
  }

  function load() {
    if (!token()) { readState = 'ok'; rows = []; paintPicker(); paintDocs(); return; }
    fetch(base() + '/roadmaps', { headers: { Authorization: 'Bearer ' + token() }, credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) {
        if (!body || !body.roadmaps) { readState = 'failed'; paintPicker(); paintDocs(); return; }
        /* Newest first by the row's own id, never by the account's last-activity order: a save
           moves updated_at, so a list ordered by it reorders itself under the cursor the moment the
           document you opened is written - at a phone width that is the row moving between press
           and release, and the press lands on whatever took its place. */
        rows = body.roadmaps.filter(function (r) { return r && r.projectId; })
          .sort(function (a, b) { return Number(b.projectId) - Number(a.projectId); });
        readState = 'ok';
        loadDocs();
        paintPicker();
        paintDocs();
      })
      .catch(function () { readState = 'failed'; paintPicker(); paintDocs(); });
  }

  /* ── the control in the strip ───────────────────────────────────────────── */
  function mountControl() {
    if (document.getElementById('hyt-roadmap-files')) return;
    var tabs = document.querySelector('.hyt-rm-tabs');
    if (!tabs || !tabs.parentNode) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hyt-rm-files';
    btn.id = 'hyt-roadmap-files';
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'hyt-roadmap-menu');
    btn.innerHTML = '<span>Roadmaps</span>';
    var planTab = document.getElementById('hyt-tab-plan');
    if (planTab && planTab.parentNode === tabs && planTab.nextSibling) tabs.insertBefore(btn, planTab.nextSibling);
    else tabs.appendChild(btn);

    /* the row of open documents, under the strip: what is open, not what exists */
    docsHost = document.createElement('div');
    docsHost.className = 'hyt-open-docs';
    docsHost.id = 'hyt-open-docs';
    docsHost.setAttribute('aria-label', 'Open roadmaps');
    docsHost.hidden = true;
    tabs.parentNode.insertBefore(docsHost, tabs.nextSibling);

    var panel = document.createElement('div');
    panel.className = 'hyt-roadmap-menu';
    panel.id = 'hyt-roadmap-menu';
    panel.hidden = true;
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', 'Open a roadmap file');
    panel.innerHTML = '<div class="hyt-roadmap-menu-items" id="hyt-roadmap-list-items"></div>'
      + '<button type="button" class="hyt-roadmap-new" id="hyt-roadmap-new">+ New Roadmap</button>';
    docsHost.parentNode.insertBefore(panel, docsHost.nextSibling);

    function close() { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
    function openPanel() {
      panel.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      var first = panel.querySelector('.hyt-roadmap-entry');
      if (first) { try { first.focus({ preventScroll: true }); } catch (e) { /* still usable */ } }
    }
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      if (panel.hidden) openPanel(); else close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !panel.hidden) { close(); btn.focus(); }
    });
    document.addEventListener('click', function (e) {
      if (panel.hidden) return;
      if (panel.contains(e.target) || btn.contains(e.target)) return;
      close();
    });
    window.HYT_ROADMAP_MENU = { close: close, open: openPanel };
  }

  function start() {
    mountControl();
    host = document.getElementById('hyt-roadmap-list-items');
    docsHost = docsHost || document.getElementById('hyt-open-docs');
    var newBtn = document.getElementById('hyt-roadmap-new');
    if (newBtn && !newBtn.getAttribute('data-hyt-wired')) {
      newBtn.setAttribute('data-hyt-wired', '1');
      newBtn.addEventListener('click', function () {
        if (window.HYT_ROADMAP_MENU) window.HYT_ROADMAP_MENU.close();
        var S = window.HYT_ROADMAP_SURFACE;
        if (S && typeof S.openProjectForm === 'function') { S.openProjectForm(); return; }
        var form = document.getElementById('hyt-project-form');
        if (form) form.hidden = false;
      });
    }
    wirePicker();
    wireDocs();
    paintPicker();
    paintDocs();
    load();
    var reloadTimer = 0;
    document.addEventListener('hyt:roadmap-change', function () {
      /* the marking follows the plan immediately: the read behind the list is debounced, and a
         canvas that keeps rendering resets that timer, so a marked row that waited for the read
         could wait until the plan went quiet */
      paintDocs();
      paintPicker();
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
