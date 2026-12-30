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

  var pick = null;        /* the combobox in the strip: chooses a roadmap, or names a new one */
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
  /* THE PRESS ALREADY HONOURED, AND WHEN. The press is taken at pointerdown and used by the click
     that follows it; if the same click is delivered twice - a second listener, a repaint that
     re-dispatches, a spec that sends both events itself - the second delivery finds pressedId
     already cleared and opens the row the pointer ENDED on, which is the row the person did not
     press. Measured on a desktop shard, 29 December: pointerdown on the first chip, click on the
     second, and the page opened the second. So the honoured press is remembered for a moment, and a
     delivery that lands on a different row inside that moment is the same press arriving twice. */
  var pressUsed = '';
  var pressUsedAt = 0;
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
  /* THE CHIPS ARE PATCHED WHERE THEY STAND, NOT REBUILT. This used to assign docsHost.innerHTML in
     one go, which replaced every chip node - the node a press is on, the node a drag started from,
     and the plus with the date under it - every time any chip's words changed. The words change on
     their own schedule: a new chip says "Roadmap" until the account's list answers with the plan's
     name, and the read that answers is debounced 1200ms behind the last change event, so the strip
     rebuilt itself about 1.2s after a plan was created - inside the window the specs act in, and
     inside the window a person acts in too. A chip is now updated where it is: the label, the
     folder and the is-on class are set on the node that is already there, and a node is created or
     removed only when a roadmap is opened or closed. */
  function chipInner(d, isOn) {
    var folder = folderOfRow(d.id);
    var label = docName(d);
    var icon = folder ? iconFiled() : iconFile();
    var title = folder ? label + ' - in ' + folder : label + ' - stands on its own';
    return '<button type="button" class="hyt-doc-name" data-open="' + esc(d.id) + '"'
      + (isOn ? ' aria-current="true"' : '')
      + ' title="' + esc(title) + '" aria-label="' + esc(title) + '">'
      + icon + '<span class="hyt-doc-label">' + esc(label) + '</span>'
      + (folder ? '<span class="hyt-doc-folder">' + esc(folder) + '</span>' : '')
      + '</button>'
      + '<button type="button" class="hyt-doc-close" data-close="' + esc(d.id) + '" aria-label="Close ' + esc(label) + '">'
      + '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
      + '</button>';
  }

  function chipHtml(d, active) {
    var isOn = String(d.id) === String(active);
    return '<span class="hyt-doc' + (isOn ? ' is-on' : '') + '" draggable="true" data-doc="' + esc(d.id) + '">'
      + chipInner(d, isOn) + '</span>';
  }

  function paintDocs() {
    if (!docsHost) return;
    var active = currentId();
    /* The plus is the file row's own new-file control, so it is there even when no file is open:
       he asked for it beside the open files, where a file manager puts it. */
    /* The plus, and the day this plan was written under it. The two travel together in one column so
       the date sits under the button rather than beside it in the strip, and the row of chips keeps
       the height it had. The date is written by the canvas, in the same function that names the
       file, so the name and the date cannot come from two different days. */
    var plus = '<span class="hyt-doc-plus-wrap">'
      + '<button type="button" class="hyt-doc-plus" id="hyt-open-docs-plus" title="New roadmap" aria-label="New roadmap">'
      + '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'
      + '</button>'
      + '<span class="hyt-doc-plus-date" id="hyt-rm-plan-date" hidden></span>'
      + '</span>';
    docsHost.hidden = false;
    var html = openDocs.map(function (d) { return chipHtml(d, active); }).join('') + plus;
    if (html === lastDocs) return;
    lastDocs = html;
    syncDocs(active, plus);
  }

  /* The same markup, applied to the nodes that are already in the strip. */
  function syncDocs(active, plusHtml) {
    var wanted = openDocs.map(function (d) { return String(d.id); });
    var held = {};
    Array.prototype.forEach.call(docsHost.querySelectorAll('.hyt-doc'), function (node) {
      held[String(node.getAttribute('data-doc'))] = node;
    });
    Object.keys(held).forEach(function (id) {
      if (wanted.indexOf(id) < 0) docsHost.removeChild(held[id]);
    });
    /* The plus and the date under it are one node, and the canvas writes the date into it: it is
       kept rather than rebuilt, so the date does not vanish on every repaint. */
    var plusWrap = docsHost.querySelector('.hyt-doc-plus-wrap');
    if (!plusWrap) {
      var box = document.createElement('span');
      box.innerHTML = plusHtml;
      plusWrap = box.firstChild;
      docsHost.appendChild(plusWrap);
    } else if (docsHost.lastChild !== plusWrap) {
      docsHost.appendChild(plusWrap);
    }
    openDocs.forEach(function (d, i) {
      var id = String(d.id);
      var isOn = id === String(active);
      var node = held[id];
      if (!node) {
        var shell = document.createElement('span');
        shell.innerHTML = chipHtml(d, active);
        node = shell.firstChild;
      }
      if (node.classList.contains('is-on') !== isOn) node.classList.toggle('is-on', isOn);
      var inner = chipInner(d, isOn);
      if (node.getAttribute('data-hyt-inner') !== inner) {
        node.innerHTML = inner;
        node.setAttribute('data-hyt-inner', inner);
      }
      var at = docsHost.children[i] || null;
      if (at !== node) docsHost.insertBefore(node, at);
    });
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
      var held = !!(pressedId && (Date.now() - pressedAt) < 5000);
      var pressed = held ? pressedId : '';
      pressedId = '';
      var clicked = openBtn ? String(openBtn.getAttribute('data-open') || '') : '';
      /* A CLICK THAT IS NOT THE PRESS, ARRIVING AS THE SAME PRESS A SECOND TIME. Nothing was pressed
         for this delivery, and it lands on a row other than the one the press just opened: it is the
         same click delivered again, and honouring it opens the row the pointer ended on. A real
         second press has its own pointerdown, so it is never in this position. */
      if (!held && pressUsed && clicked && clicked !== pressUsed && (Date.now() - pressUsedAt) < 1000) return;
      var wanted = pressed || clicked;
      if (wanted) {
        pressUsed = wanted;
        pressUsedAt = Date.now();
        openDoc(wanted, { press: true, from: 'strip-click' });
      }
    });
    docsHost.addEventListener('pointerdown', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('[data-open]') : null;
      pressedId = row ? String(row.getAttribute('data-open') || '') : '';
      pressedAt = Date.now();
      dragSeen = false;
      refusedNoted = false;
    }, true);
    docsHost.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (!t.closest('#hyt-open-docs-plus')) return;
      e.preventDefault();
      var S = window.HYT_ROADMAP_SURFACE;
      if (S && typeof S.openProjectForm === 'function') { S.openProjectForm(); return; }
      var form = document.getElementById('hyt-project-form');
      if (form) form.hidden = false;
    });
    /* A tab dragged onto another tab joins that tab's folder: the file metaphor he asked for - a
       file goes into the folder it is dropped on, and onto a file that stands alone it comes out of
       whatever folder it was in. */
    /* WHAT THE DRAG SAW, WHEN SOMEONE ASKS. A drop the browser refuses (no dragstart ever reached
       the strip, so nothing called preventDefault) and a drop that lands on a chip whose roadmap
       has no folder both leave the roadmap exactly where it was, and the poll watching for the move
       cannot tell the two apart - both read as an empty folder. With window.HYT_DRAG_LOG set
       before the page loads, which no page sets and only a spec does, each ending records what it
       saw. Off by default: nothing is recorded and nothing behaves differently. */
    var dragSeen = false;
    var refusedNoted = false;
    function dragNote(what, extra) {
      try {
        /** @type {any[]|undefined} */
        var log = window.HYT_DRAG_LOG;
        if (!log) return;
        if (!Array.isArray(log)) {
          log = /** @type {any[]} */ ([]);
          window.HYT_DRAG_LOG = log;
        }
        var row = { at: Math.round(performance.now()), what: what };
        if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) row[k] = extra[k];
        log.push(row);
      } catch (e) { /* a note is not worth a broken drag */ }
    }
    var dragging = '';
    docsHost.addEventListener('dragstart', function (e) {
      var chip = e.target && e.target.closest ? e.target.closest('[data-doc]') : null;
      if (!chip) return;
      dragging = String(chip.getAttribute('data-doc') || '');
      dragSeen = true;
      refusedNoted = false;
      dragNote('dragstart', { doc: dragging });
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', dragging); } catch (err) { /* older browser */ }
      }
      chip.classList.add('is-dragging');
    });
    docsHost.addEventListener('dragend', function () {
      dragNote('dragend', { dragging: dragging, sawStart: dragSeen });
      dragging = '';
      dragSeen = false;
      refusedNoted = false;
      Array.prototype.forEach.call(docsHost.querySelectorAll('.hyt-doc'), function (n) { n.classList.remove('is-dragging', 'is-drop-on'); });
    });
    docsHost.addEventListener('dragover', function (e) {
      var chip = e.target && e.target.closest ? e.target.closest('[data-doc]') : null;
      if (!chip || !dragging || String(chip.getAttribute('data-doc')) === dragging) {
        /* once per drag: the browser will refuse this drop, and this says why */
        if (!refusedNoted) {
          refusedNoted = true;
          dragNote('dragover-refused', {
            onto: chip ? String(chip.getAttribute('data-doc') || '') : '',
            dragging: dragging,
            sawStart: dragSeen,
            same: !!(chip && dragging && String(chip.getAttribute('data-doc')) === dragging)
          });
        }
        return;
      }
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      chip.classList.add('is-drop-on');
    });
    docsHost.addEventListener('dragleave', function (e) {
      var chip = e.target && e.target.closest ? e.target.closest('[data-doc]') : null;
      if (chip) chip.classList.remove('is-drop-on');
    });
    docsHost.addEventListener('drop', function (e) {
      var chip = e.target && e.target.closest ? e.target.closest('[data-doc]') : null;
      if (!chip) return;
      e.preventDefault();
      var onto = String(chip.getAttribute('data-doc') || '');
      var from = dragging || (e.dataTransfer ? String(e.dataTransfer.getData('text/plain') || '') : '');
      var carried = dragging;
      dragging = '';
      var folder = folderOfRow(onto);
      dragNote('drop', { from: from, onto: onto, folder: folder, sawStart: dragSeen, carried: carried });
      if (!from || !onto || from === onto) return;
      if (!folder) dragNote('drop-no-folder', { from: from, onto: onto });
      moveTo(from, folder);
    });
  }

  /* Put a roadmap into a folder (or out of one, with an empty name) - the same write Move makes,
     used by a tab dropped on another tab. */
  function moveTo(id, folder) {
    if (!id || !token()) return;
    fetch(base() + '/roadmap/projects/' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      credentials: 'omit',
      body: JSON.stringify({ folder: String(folder || '') })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (body) {
      if (!body) { say('That roadmap could not be moved just now.'); return; }
      say(folder ? 'Moved into ' + folder + '.' : 'Taken out of its folder.');
      lastPick = '';
      load();
    }).catch(function () { say('That roadmap could not be moved just now.'); });
  }

  function openDoc(id, opts) {
    var R = graph();
    if (!id || !R || typeof R.openProject !== 'function') return;
    delete closed[String(id)];
    if (!openDocs.some(function (d) { return String(d.id) === String(id); })) {
      openDocs.push({ id: String(id), name: '' });
      saveDocs();
      paintDocs();
    }
    if (String(R.projectId()) === String(id)) return;
    R.openProject(id, opts).then(function (opened) {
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
    if (next) { openDoc(next.id, { from: 'close-next' }); return; }
    var R = graph();
    if (R && typeof R.clearProject === 'function') R.clearProject();
    paintAll();
  }

  function say(text) {
    var status = document.getElementById('hyt-rm-status');
    if (status) status.textContent = text;
  }

  /* ── the picker: one control that chooses and creates ──────────────────────
     He asked for the list he chooses from to take typing: type a name and it becomes a new
     roadmap, type a few letters and the list narrows to the ones he has. So it is a combobox -
     an input that opens a listbox - and the first row, when what he typed matches no roadmap he
     owns, is that name offered as a new one. Choosing that row goes through the same Name +
     Create path the form owns: the name is put in the form's field and its Create is pressed, so
     there is one place a project is begun and this control cannot grow a second, different one. */
  var pickOpen = false;
  var pickActive = 0;
  var pickRows = [];
  /* A press has two halves, and the list must not be rebuilt between them. A save landing, a read
     finishing, or one of the boot timers repainted this list under a held press, and the row the
     person was pressing was replaced by a new element before they let go: the press landed on
     nothing. So a repaint that arrives while a pointer is down on the list waits for the release,
     and a repaint that would draw the same list does not happen at all. */
  var pickTyped = false;
  var lastPickHtml = '';
  var lastPickOpen = false;
  /* true between the press on a row and its release: see paintPick */
  var pressDown = false;
  var paintHeld = false;

  function pickList() { return document.getElementById('hyt-roadmap-pick-list'); }
  function pickCombo() { return document.getElementById('hyt-roadmap-combo'); }

  function pickMatches(text) {
    var q = String(text || '').trim().toLowerCase();
    if (!q) return rows.slice();
    return rows.filter(function (r) { return nameOf(r).toLowerCase().indexOf(q) >= 0; });
  }

  function paintPick() {
    if (!pick) return;
    var active = currentId();
    var open = pickOpen;
    /* The field holds the name of the roadmap you are in when the list is closed, so what is in it
       is a selection, not a query. Only text typed since the list opened narrows it: opening the
       picker on "Other plan" used to filter the list down to that one plan, and every other
       roadmap disappeared the moment a person looked for it. */
    var text = (open && pickTyped) ? String(pick.value || '') : '';
    /* what the control says when it is closed: the roadmap he is in, by name */
    if (!open) {
      var here = active ? rowFor(active) : null;
      var label = here ? nameOf(here) : '';
      if (pick.value !== label) pick.value = label;
      if (here) pick.title = nameOf(here); else pick.removeAttribute('title');
    }
    var matches = pickMatches(text);
    var typed = String(text || '').trim();
    var exact = typed && matches.some(function (r) { return nameOf(r).toLowerCase() === typed.toLowerCase(); });
    pickRows = [];
    var html = '';
    /* The way out of the document, and the select's own first option: choosing it leaves the plan
       you are in without closing any of the roadmaps you have open, so the tabs stay as they are
       and none of them is the one you are in. It sits first, above the roadmaps, exactly where the
       select carried it. */
    if (readState === 'ok') {
      /* This row read "First Roadmap" and it does not open a roadmap: it leaves the plan you are in
         and clears the canvas. A student looking for their first roadmap pressed the one thing
         named that and lost the plan on screen. The label now says what the row does, in the words
         its own sub-label already used. */
      pickRows.push({ kind: 'first', name: 'Leave this plan' });
      html += '<button type="button" class="hyt-roadmap-pick-row is-first' + (active ? '' : ' is-current')
        + '" role="option" data-pick="first" aria-selected="' + (active ? 'false' : 'true') + '">'
        + '<span class="hyt-roadmap-pick-row-name">Leave this plan</span>'
        + '<span class="hyt-roadmap-pick-row-meta">Your open roadmaps stay open</span></button>';
    }
    if (readState === 'idle') {
      html = '<p class="hyt-roadmap-pick-note">Reading your roadmaps\u2026</p>';
    } else if (readState === 'failed') {
      html = '<p class="hyt-roadmap-pick-note">Your roadmaps could not be read.</p>';
    }
    if (typed && !exact) {
      pickRows.push({ kind: 'create', name: typed });
      html += '<button type="button" class="hyt-roadmap-pick-row is-create" role="option" data-pick="create" data-name="' + esc(typed) + '">'
        + '<span class="hyt-roadmap-pick-row-name">Create \u201c' + esc(typed) + '\u201d</span>'
        + '<span class="hyt-roadmap-pick-row-meta">A new roadmap with this name</span></button>';
    }
    var byFolder = {};
    var loose = [];
    matches.forEach(function (r) {
      var f = String(r.folder || '');
      if (f) { (byFolder[f] = byFolder[f] || []).push(r); } else { loose.push(r); }
    });
    function row(r) {
      pickRows.push({ kind: 'doc', id: String(r.projectId), name: nameOf(r) });
      var n = pickRows.length - 1;
      return '<button type="button" class="hyt-roadmap-pick-row' + (String(r.projectId) === active ? ' is-current' : '')
        + '" role="option" data-pick="doc" data-id="' + esc(r.projectId) + '" data-n="' + n + '"'
        + (String(r.projectId) === active ? ' aria-selected="true"' : ' aria-selected="false"') + '>'
        + '<span class="hyt-roadmap-pick-row-name">' + esc(nameOf(r)) + '</span>'
        + '<span class="hyt-roadmap-pick-row-meta">' + esc(countOf(r)) + '</span></button>';
    }
    Object.keys(byFolder).sort(function (a, b) { return a.localeCompare(b); }).forEach(function (f) {
      html += '<p class="hyt-roadmap-pick-group">' + esc(f) + '</p>' + byFolder[f].map(row).join('');
    });
    if (loose.length) html += loose.map(row).join('');
    if (!typed && !matches.length && readState === 'ok') {
      html += '<p class="hyt-roadmap-pick-note">No roadmaps yet \u2014 type a name to make your first one.</p>';
    }
    var list = pickList();
    if (list) {
      /* The list is only rewritten when it would look different. A repaint that changes nothing
         leaves the rows as they are, so the element under a pointer is the same element a moment
         later - which is what keeps a press landing on the row it was aimed at.
         AND NOT AT ALL WHILE A PRESS IS DOWN. Rewriting the rows resets the list's scroll, so a
         row that had been scrolled out of view lands under a pointer that is already pressing -
         the press then lands on the wrong roadmap. A press is one gesture: the list it was aimed
         at is the list it gets, and a repaint that arrived in the middle of it is drawn on
         release. */
      if ((html !== lastPickHtml || open !== lastPickOpen) && !pressDown) {
        list.innerHTML = html;
        lastPickHtml = html;
        lastPickOpen = open;
      } else if ((html !== lastPickHtml || open !== lastPickOpen) && pressDown) {
        paintHeld = true;
      }
      list.hidden = !open;
    }
    var combo = pickCombo();
    if (combo) combo.classList.toggle('is-open', !!open);
    pick.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) { pickActive = 0; return; }
    paintPickActive();
  }

  function paintPickActive() {
    var list = pickList();
    if (!list) return;
    var nodes = list.querySelectorAll('.hyt-roadmap-pick-row');
    if (!nodes.length) return;
    if (pickActive >= nodes.length) pickActive = nodes.length - 1;
    if (pickActive < 0) pickActive = 0;
    Array.prototype.forEach.call(nodes, function (n, i) {
      var on = i === pickActive;
      n.classList.toggle('is-active', on);
      if (on) {
        if (!n.id) n.id = 'hyt-roadmap-pick-row-' + i;
        pick.setAttribute('aria-activedescendant', n.id);
        try { n.scrollIntoView({ block: 'nearest' }); } catch (e) { /* no smooth scroll */ }
      }
    });
  }

  /* What the keyboard is on when the list opens: the roadmap he is in, so Enter keeps him where he
     is rather than leaving the document. With nothing open it is the first row, which is the way
     out. */
  function activeRowOf(id) {
    for (var i = 0; i < pickRows.length; i++) {
      if (pickRows[i].kind === 'doc' && String(pickRows[i].id) === String(id)) return i;
    }
    return 0;
  }

  function openPick() {
    if (pickOpen) return;
    pickTyped = false;
    pickOpen = true;
    pickActive = 0;
    paintPick();
    pickActive = activeRowOf(currentId());
    paintPickActive();
  }

  function closePick() {
    if (!pickOpen) return;
    pickOpen = false;
    paintPick();
  }

  /* Choosing a row: a roadmap opens into the plan, or the typed name is begun through the form
     that already owns beginning one.

     THE ROW IS THE ONE THE PERSON PRESSED, NOT WHATEVER SITS AT ITS INDEX NOW. The list is rebuilt
     from a read that can land at any moment, and a press used to be resolved by reading an index
     back out of the rebuilt array: when the list had been redrawn between the aim and the press,
     the index named a different roadmap than the one under the pointer. Measured on 2026-12-26 in a
     full run of the suite - press "Leave this plan" and a roadmap opens; press a roadmap and the
     plan is left - and it was the same two failures the browser job had been re-running for. So a
     pressed element answers for itself, out of its own data-pick/data-id/data-name, and the index
     is only the keyboard's way in. */
  function chooseRow(row) {
    if (!row) return;
    if (row.kind === 'first') {
      /* the select's empty value, kept: out of the document, tabs untouched */
      pick.value = '';
      pickTyped = false;
      closePick();
      var G = graph();
      if (G && typeof G.clearProject === 'function') G.clearProject();
      paintAll();
      return;
    }
    if (row.kind === 'doc') {
      pick.value = row.name;
      pickTyped = false;
      closePick();
      openDoc(row.id, { press: true, from: 'picker-row' });
      return;
    }
    var form = document.getElementById('hyt-project-form');
    var nameField = document.getElementById('hyt-project-name');
    var create = document.getElementById('hyt-project-create');
    if (!form || !nameField || !create) return;
    nameField.value = row.name;
    closePick();
    var S = window.HYT_ROADMAP_SURFACE;
    if (S && typeof S.openProjectForm === 'function') S.openProjectForm();
    else form.hidden = false;
    create.click();
    /* the form keeps the name it was given, so a person who then picks a track sees the same
       name rather than an empty box */
    if (!nameField.value) nameField.value = row.name;
  }

  /* The keyboard's way in: Enter takes the row it is on, by index, and that index is read from the
     list the same event just painted. */
  function choosePickRow(n) {
    chooseRow(pickRows[n]);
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
      /* The field starts empty, with the folder the roadmap is in now as its placeholder. It used to
         hold that folder with the caret dropped into it, so typing "Certifications" into a plan
         already in Certifications spliced the new text into the middle of the old -
         "CertificatCertificationsions" reached the account. An empty field cannot splice, and Enter
         on an empty field still means "take it out of its folder". */
      var now = folderOfRow(open);
      input.value = '';
      input.placeholder = now ? 'Folder (now: ' + now + ')' : 'Folder name';
      try { input.focus(); } catch (e) { /* still usable */ }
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

  /* One read at a time. The page asked for this list five times while it started - the first read,
     one per timer in the ladder below, and one from the plan change - and every one of them asked
     the same question of the same account. Nothing needs the answer twice: a read in flight is the
     answer the next caller would have asked for. */
  var loading = false;

  /* Oldest first: the row reads left to right as the account was built, so the project just made
     lands at the right-hand end, beside the control that made it. The rule before this sorted
     newest-first by the id's digits, which put the newest project at the left and the control that
     made it at the other end of the row.
     The stamp is the account's own creation time, not a save: the full route answers savedAt from
     user_roadmaps.created_at and the lite route from the record's createdAt, so opening a project
     does not move it. The id's digits are the tie-break because two projects can be created inside
     one second, and the ids are issued in order in both modes - a serial column in full mode, p1,
     p2 in lite. A row old enough to predate createdAt falls back to its updatedAt on the lite
     route, and that one does move when it is touched; it is the only case where it can.
     The ids read p12 and p9, so the tie-break keeps the numeric compare: a plain string compare
     puts p9 above p12. */
  function byCreation(a, b) {
    var sa = String(a.savedAt || '');
    var sb = String(b.savedAt || '');
    if (sa !== sb) return sa < sb ? -1 : 1;
    return String(a.projectId).localeCompare(String(b.projectId), undefined, { numeric: true });
  }

  function load() {
    if (!token()) { readState = 'ok'; rows = []; paintAll(); return; }
    if (loading) return;
    loading = true;
    fetch(base() + '/roadmaps', { headers: { Authorization: 'Bearer ' + token() }, credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) {
        loading = false;
        if (!body || !body.roadmaps) { readState = 'failed'; paintAll(); return; }
        rows = body.roadmaps.filter(function (r) { return r && r.projectId; }).sort(byCreation);
        readState = 'ok';
        loadDocs();
        paintAll();
      })
      .catch(function () { loading = false; readState = 'failed'; paintAll(); });
  }

  /* The press id is captured at pointerdown, so a redraw during the press can no longer send the
     press somewhere else - which is why there is no need to hold painting back while the pointer is
     down, and no pending paint that a select's change could leave stranded. */
  function paintAll() {
    paintPick();
    paintDocs();
    paintMove();
    paintFirstButton();
  }

  /* ── the way in: the first roadmap, before the plan itself ────────────────
     He asked for a control before the roadmap that opens "my first roadmap", so his plan is one
     file he can find again. It sits in the page head, above the surface, because that is where
     "before the roadmap" is: the strip and the canvas are the roadmap.

     It is not a second "+ New Roadmap". That control begins a blank plan under a name the student
     types; this one opens the roadmap the product would give them - the first one already on the
     account, or the track's own authored ladder made into their first roadmap. Two controls, two
     jobs, rather than one job twice. */
  var FIRST_NAME = 'My first roadmap';

  function firstRow() {
    /* the list is oldest first, so the first roadmap the account ever made is the first row */
    return rows.length ? rows[0] : null;
  }

  /* The track the account already carries, for a student who chose one when they signed up: the
     page's own menu starts on "Choose a track" and does not read the account, so without this the
     first roadmap of a student who does have a track would be built from nothing. */
  function accountTrack() {
    var raw = null;
    try {
      raw = window.sessionStorage.getItem('hyt_session_user') || window.localStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_mock_user');
    } catch (e) { return ''; }
    if (!raw) return '';
    try {
      var u = JSON.parse(raw);
      return String((u && (u.careerTrack || u.track)) || '');
    } catch (e) { return ''; }
  }

  function pageTrack() {
    var sel = document.getElementById('hyt-rm-track');
    return sel ? String(sel.value || '') : '';
  }

  function paintFirstButton() {
    var btn = document.getElementById('hyt-rm-first');
    if (!btn) return;
    var signedIn = !!token();
    btn.disabled = !signedIn;
    btn.setAttribute('aria-disabled', signedIn ? 'false' : 'true');
    var first = firstRow();
    btn.title = !signedIn
      ? 'Sign in to keep a roadmap on your account.'
      : (first ? 'Open "' + nameOf(first) + '", the first roadmap on your account' : 'Open your first roadmap');
    /* The tile says the name of the roadmap it opens. It was built once with the words "My first
       roadmap" and never repainted, so after a plan was renamed the page named the same plan twice:
       "My first roadmap" on this button and the real name on the chip below it, and the one at the
       top was the name the plan no longer had. The account's first roadmap is the one this button
       opens, so its own name is what belongs on it. */
    var label = btn.querySelector('span');
    if (label) label.textContent = first ? nameOf(first) : FIRST_NAME;
  }

  function saveFirst(name) {
    var R = graph();
    if (!R || typeof R.saveProject !== 'function') return;
    /* the naming form belongs to a plan that has no name; this button has just given it one, so an
       empty Name/Create box left open under the strip would be a question already answered */
    var form = document.getElementById('hyt-project-form');
    if (form) form.hidden = true;
    var saved = R.saveProject();
    if (saved && typeof saved.then === 'function') {
      saved.then(function (made) {
        say(made && made.ok
          ? 'Saved "' + name + '" as your first roadmap. Export plan hands you the file.'
          : 'That roadmap could not be saved to your account just now.');
        paintAll();
      });
    }
  }

  function openFirstRoadmap() {
    if (!token()) return;
    if (readState === 'failed') {
      say('Your roadmaps could not be read just now, so this cannot tell which one is your first.');
      return;
    }
    var first = firstRow();
    if (first) {
      openDoc(String(first.projectId), { from: 'load-first' });
      say('Opened "' + nameOf(first) + '".');
      return;
    }
    var R = graph();
    if (!R || !R.state) return;
    /* A plan already on the canvas is the student's own work: it is named and saved, never
       replaced, so pressing this can never take a box off the board. */
    var boxes = R.state.ids ? R.state.ids.length : 0;
    var unsaved = boxes && !(typeof R.projectId === 'function' && R.projectId());
    if (unsaved) {
      var own = String(R.state.folderName || '').trim();
      var name = own || FIRST_NAME;
      if (!own && typeof R.namePlan === 'function') R.namePlan(FIRST_NAME);
      saveFirst(name);
      return;
    }
    var track = pageTrack() || accountTrack();
    if (!track) {
      say('Pick your track beside the search box first: your first roadmap is built from it.');
      var sel = document.getElementById('hyt-rm-track');
      if (sel) { try { sel.focus(); } catch (e) { /* still usable */ } }
      return;
    }
    /* The roadmap the product gives a student on this track: the track's authored ladder, put on
       the board by the same rule the questions page writes a new account's plan with. The press is
       the choice - the board never fills itself. */
    if (typeof R.seedTrack !== 'function' || typeof R.namePlan !== 'function') return;
    R.seedTrack(track);
    R.namePlan(FIRST_NAME);
    saveFirst(FIRST_NAME);
  }

  function mountFirstButton() {
    if (document.getElementById('hyt-rm-first')) return;
    var head = document.querySelector('#roadmap-workspace-main .hyt-section-head');
    if (!head) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'hyt-rm-first';
    btn.className = 'btn btn-outline btn-sm hyt-rm-first';
    btn.innerHTML = iconFile(14) + '<span>My first roadmap</span>';
    btn.addEventListener('click', openFirstRoadmap);
    head.appendChild(btn);
    paintFirstButton();
  }

  /* ── the controls in the strip ──────────────────────────────────────────── */
  function mountControl() {
    if (document.getElementById('hyt-roadmap-pick')) return;
    var tabs = document.querySelector('.hyt-rm-tabs');
    if (!tabs || !tabs.parentNode) return;

    var wrap = document.createElement('span');
    wrap.className = 'hyt-roadmap-controls';
    wrap.innerHTML = '<label class="hyt-sr-only" for="hyt-roadmap-pick">Open a roadmap, or type a name for a new one</label>'
      + '<span class="hyt-roadmap-combo" id="hyt-roadmap-combo">'
      + '<input class="hyt-roadmap-pick" id="hyt-roadmap-pick" type="text" role="combobox" aria-expanded="false"'
      + ' aria-controls="hyt-roadmap-pick-list" aria-autocomplete="list" autocomplete="off" spellcheck="false"'
      + ' placeholder="Open a plan">'
      + '<button type="button" class="hyt-roadmap-pick-toggle" id="hyt-roadmap-pick-toggle" aria-label="Show your roadmaps" tabindex="-1"></button>'
      + '<div class="hyt-roadmap-pick-list" id="hyt-roadmap-pick-list" role="listbox" aria-label="Your roadmaps" hidden></div>'
      + '</span>'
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

    pick.addEventListener('focus', openPick);
    pick.addEventListener('click', openPick);
    /* Typing makes the typed name the row Enter takes. The way out stays the first row on screen -
       the list reads the same at every keystroke - but the keyboard is on Create, because that is
       what a person typing a name is doing. */
    pick.addEventListener('input', function () {
      pickTyped = true;
      pickOpen = true;
      pickActive = 0;
      paintPick();
      for (var i = 0; i < pickRows.length; i++) {
        if (pickRows[i].kind === 'create') { pickActive = i; break; }
      }
      paintPickActive();
    });
    pick.addEventListener('keydown', function (e) {
      var list = pickList();
      var nodes = list ? list.querySelectorAll('.hyt-roadmap-pick-row') : [];
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!pickOpen) { openPick(); return; }
        pickActive = Math.min(pickActive + 1, nodes.length - 1);
        paintPickActive();
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        pickActive = Math.max(pickActive - 1, 0);
        paintPickActive();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!pickOpen) { openPick(); return; }
        choosePickRow(pickActive);
        return;
      }
      if (e.key === 'Escape') {
        if (!pickOpen) return;
        e.preventDefault();
        closePick();
        pick.blur();
      }
    });
    /* A press on a row is taken at pointerdown: the input's blur would close the list first and the
       row under the pointer would be gone before the click landed. */
    var listHost = pickList();
    if (listHost) {
      /* A row is chosen on the click, and the press that precedes it holds nothing: no flag, no
         timer, no state that outlives one event. That is deliberate - a picker whose press path
         carries state across events is a picker that can be re-entered by a repaint, and a page
         that re-enters its own press path is a page that can stop answering. mousedown is stopped
         so the field keeps focus and the list does not close before the click arrives. */
      var release = function () {
        if (!pressDown) return;
        pressDown = false;
        if (paintHeld) { paintHeld = false; paintPick(); }
      };
      window.addEventListener('pointerup', release, true);
      window.addEventListener('pointercancel', release, true);
      listHost.addEventListener('pointerdown', function (e) {
        var row = e.target && e.target.closest ? e.target.closest('[data-pick]') : null;
        if (!row) return;
        e.preventDefault();
        pressDown = true;
        var kind = String(row.getAttribute('data-pick') || '');
        var label = row.querySelector ? row.querySelector('.hyt-roadmap-pick-row-name') : null;
        if (kind === 'doc') {
          chooseRow({ kind: 'doc', id: String(row.getAttribute('data-id') || ''), name: String((label && label.textContent) || '') });
        } else if (kind === 'first') {
          chooseRow({ kind: 'first' });
        } else if (kind === 'create') {
          chooseRow({ kind: 'create', name: String(row.getAttribute('data-name') || '') });
        }
      });
    }
    pick.addEventListener('blur', function () { setTimeout(function () { if (pickOpen) closePick(); }, 120); });
    var pickToggle = document.getElementById('hyt-roadmap-pick-toggle');
    if (pickToggle) {
      pickToggle.addEventListener('click', function () {
        if (pickOpen) { closePick(); return; }
        openPick();
        try { pick.focus(); } catch (e) { /* still usable */ }
      });
    }
    document.addEventListener('click', function (e) {
      if (!pickOpen) return;
      var combo = pickCombo();
      if (combo && e.target && combo.contains(e.target)) return;
      closePick();
    });

    moveBtn.addEventListener('click', openMoveField);
    var input = moveField.querySelector('input');
    if (input) {
      /* Enter submits once. The blur handler below submits too, so a press of Enter used to send a
         second PATCH - with the field already emptied by the first one - which is how a folder that
         had just been set was cleared again a moment later. */
      var submitted = false;
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); submitted = true; applyMove(input.value); }
        if (e.key === 'Escape') { submitted = true; moveField.hidden = true; }
      });
      input.addEventListener('blur', function () {
        setTimeout(function () {
          if (submitted) { submitted = false; return; }
          if (moveField && !moveField.hidden) applyMove(input.value);
        }, 120);
      });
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
    mountFirstButton();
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
    document.addEventListener('hyt:roadmap-project', function (e) {
      /* A project that has just been created or opened arrives here with its id. It goes through
         openDoc(), which is the one function that does the whole job of opening a project - the
         chip, the current id and the read - so a tab is added where tabs are added rather than in
         a third place that would drift from it. Measured 27 December: this listener called load(),
         which refreshed the row list and never added a chip, so a project created by name had no
         tab and nothing ever added one. */
      var id = e && e.detail && e.detail.projectId ? String(e.detail.projectId) : '';
      if (id) openDoc(id, { from: 'project-event' }); else load();
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
    /* No ladder of blind retries. Three timed re-reads asked the same question whether or not the
       first had answered, and the only case they were there for is a session that arrives a beat
       after the page: watch for the token instead, once. */
    if (!token()) {
      var waited = 0;
      var watch = setInterval(function () {
        waited += 150;
        if (token()) { clearInterval(watch); load(); }
        else if (waited >= 3000) clearInterval(watch);
      }, 150);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
