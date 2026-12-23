/* His roadmaps: a button beside "My plan" in the strip, and pressing it lists every roadmap file on
   the account - the one you are in first, called "First Roadmap", then the others by their own
   names, then the action that makes a new one. Pressing an entry opens that roadmap and the page
   stays where it is: the same canvas, the same tools, the plan laid out the way it was left, which
   is what "walking into a folder" means here.

   The button is added to the strip by this file rather than drawn in the surface's markup: the
   surface is mounted by the dashboard too, and the shelf of roadmaps belongs to the roadmap page.

   The list is the account's answer and nothing else. A roadmap appears because it is saved, and the
   page says so plainly when the read fails instead of drawing an empty row. */
(function () {
  'use strict';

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
  function currentId() {
    var R = window.HYT_ROADMAP;
    return R && typeof R.projectId === 'function' ? String(R.projectId() || '') : '';
  }

  var host = null;
  var rows = [];
  var open = '';
  var lastHtml = '';

  function entry(row, isOpen) {
    var label = isOpen ? 'First Roadmap' : nameOf(row);
    var meta = [];
    var track = trackLabel(row && row.track);
    if (track) meta.push(track);
    if (isOpen && row && row.name) meta.unshift(nameOf(row));
    meta.push(countOf(row));
    return '<button type="button" class="hyt-roadmap-entry' + (isOpen ? ' is-open' : '') + '"'
      + ' data-roadmap="' + esc(row && row.projectId ? row.projectId : '') + '"'
      + (isOpen ? ' aria-current="true"' : '')
      + ' title="Open ' + esc(nameOf(row)) + '">'
      + '<span class="hyt-roadmap-entry-name">' + esc(label) + '</span>'
      + '<span class="hyt-roadmap-entry-meta">' + esc(meta.join(' \u00b7 ')) + '</span>'
      + '</button>';
  }

  function countBadge(n) {
    var badge = document.getElementById('hyt-roadmap-files-count');
    if (badge) badge.textContent = n ? String(n) : '';
  }

  function paint() {
    if (!host) return;
    open = currentId();
    var sorted = rows.slice().sort(function (a, b) {
      /* newest first by the row's own id: a roadmap made a minute ago is the one near the top, and a
         roadmap edited a minute ago keeps its place - a list that reordered itself while somebody
         worked inside a roadmap would move the entry under their cursor */
      return Number(b.projectId) - Number(a.projectId);
    });
    var current = sorted.filter(function (r) { return String(r.projectId) === open; })[0] || null;
    var others = sorted.filter(function (r) { return String(r.projectId) !== open; });
    var html = '';
    /* the one you are in first, always - a plan with nothing saved yet still has one, and it is this
       browser's own. With nothing on the account at all, the panel says so plainly instead of
       showing an empty list. */
    if (!sorted.length) {
      html += '<p class="hyt-roadmap-empty">No roadmaps on your account yet. + New Roadmap starts the first one.</p>';
    }
    html += entry(current || { projectId: '', name: '', track: '', boxes: 0, done: 0 }, true);
    others.forEach(function (r) { html += entry(r, false); });
    countBadge(sorted.length);
    /* The list is redrawn only when its own answer changes. The canvas publishes hyt:roadmap-change
       on every render, and a list that rebuilt its buttons on each one replaced the entry under the
       cursor between press and release: the press was lost, and a keyboard user lost focus every
       time the plan moved. Same answer, same DOM. */
    if (html === lastHtml) return;
    lastHtml = html;
    host.innerHTML = html;

    Array.prototype.forEach.call(host.querySelectorAll('[data-roadmap]'), function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-roadmap');
        var R = window.HYT_ROADMAP;
        if (!id || !R || typeof R.openProject !== 'function') return;
        if (String(R.projectId()) === String(id)) return;
        if (window.HYT_ROADMAP_MENU) window.HYT_ROADMAP_MENU.close();
        R.openProject(id).then(function (opened) {
          if (!opened) {
            var status = document.getElementById('hyt-rm-status');
            if (status) status.textContent = 'That roadmap could not be opened just now.';
          }
          load();
        });
      });
    });
  }

  function load() {
    if (!host) return;
    if (!token()) { rows = []; paint(); return; }
    fetch(base() + '/roadmaps', { headers: { Authorization: 'Bearer ' + token() }, credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) {
        /* a read that answers nothing keeps the last answer: the list used to empty itself whenever
           one read lost a race with another, and the entry under the cursor vanished between press
           and release */
        if (!body || !body.roadmaps) { paint(); return; }
        rows = body.roadmaps.filter(function (r) { return r && r.projectId; });
        paint();
      })
      .catch(function () { paint(); });
  }

  /* The button beside "My plan", and the panel it opens. Built here so the control lives with the
     page that owns it, and injected into the strip so it reads as one row of tabs. */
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
    btn.innerHTML = '<span>Roadmaps</span><span class="hyt-rm-files-count" id="hyt-roadmap-files-count"></span>';
    var planTab = document.getElementById('hyt-tab-plan');
    if (planTab && planTab.parentNode === tabs && planTab.nextSibling) tabs.insertBefore(btn, planTab.nextSibling);
    else tabs.appendChild(btn);

    var panel = document.createElement('div');
    panel.className = 'hyt-roadmap-menu';
    panel.id = 'hyt-roadmap-menu';
    panel.hidden = true;
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', 'Your roadmaps');
    panel.innerHTML = '<div class="hyt-roadmap-menu-items" id="hyt-roadmap-list-items"></div>'
      + '<button type="button" class="hyt-roadmap-new" id="hyt-roadmap-new">+ New Roadmap</button>';
    tabs.parentNode.insertBefore(panel, tabs.nextSibling);

    function close() {
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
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
    var newBtn = document.getElementById('hyt-roadmap-new');
    if (newBtn && !newBtn.getAttribute('data-hyt-wired')) {
      newBtn.setAttribute('data-hyt-wired', '1');
      newBtn.addEventListener('click', function () {
        var S = window.HYT_ROADMAP_SURFACE;
        if (S && typeof S.openProjectForm === 'function') { S.openProjectForm(); return; }
        var form = document.getElementById('hyt-project-form');
        if (form) form.hidden = false;
      });
    }
    paint();
    load();
    /* the list follows the plan: a roadmap saved, opened or closed is a new answer to draw */
    var reloadTimer = 0;
    document.addEventListener('hyt:roadmap-change', function () {
      paint();
      /* the canvas publishes this on every render; one read per quiet moment is enough */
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
