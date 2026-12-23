/* His roadmaps, at the top of the roadmap: the open one first, called "My Roadmap", then the others
   by their own names, then the action that makes a new one. Pressing an entry opens that roadmap
   and the page stays where it is - the same canvas, the same tools - which is what "walking into a
   folder" means here.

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
    var label = isOpen ? 'My Roadmap' : nameOf(row);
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
    /* the open one first, always - a plan with nothing saved yet still has one, and it is this
       browser's own */
    html += entry(current || { projectId: '', name: '', track: '', boxes: 0, done: 0 }, true);
    others.forEach(function (r) { html += entry(r, false); });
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

  function start() {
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
