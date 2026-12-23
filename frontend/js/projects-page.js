/* The Projects tab: every project file saved on the account, in one list, with New project beside
   it. Pressing a project opens its plan on the roadmap; the roadmap no longer carries a projects
   strip of its own, so this page is both the way in and the way out of a project.

   The list is the account's answer and nothing else: a project appears here because it is saved,
   and the page says so plainly when the read fails instead of drawing an empty shelf. */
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
  function nameOf(row) { return String((row && row.name) || trackLabel(row && row.track) || 'Untitled project'); }
  function go(url) {
    if (window.HYT_NAV && typeof window.HYT_NAV.go === 'function') { window.HYT_NAV.go(url); return; }
    window.location.href = url;
  }

  var host = null;
  var note = null;
  var empty = null;

  function say(text) {
    if (note) { note.textContent = text; note.hidden = !text; }
  }

  function card(row) {
    var boxes = Number(row.boxes) || 0;
    var done = Number(row.done) || 0;
    var pct = boxes ? Math.round((done / boxes) * 100) : 0;
    var track = trackLabel(row.track);
    return '<a class="hyt-project-card" href="roadmap.html?project=' + encodeURIComponent(row.projectId) + '"'
      + ' aria-label="Open ' + esc(nameOf(row)) + '">'
      + '<span class="hyt-project-card-name">' + esc(nameOf(row)) + '</span>'
      + '<span class="hyt-project-card-track">' + esc(track || 'No track yet') + '</span>'
      + '<span class="hyt-project-card-count">' + (boxes ? done + ' of ' + boxes + ' steps done' : 'No steps yet') + '</span>'
      + '<span class="hyt-project-card-bar" aria-hidden="true"><span style="width:' + pct + '%"></span></span>'
      + '</a>';
  }

  function paint(rows) {
    if (!host) return;
    var list = (rows || []).filter(function (r) { return r && r.projectId; }).slice().sort(function (a, b) {
      /* newest first, by the row's own id: a project made a minute ago is the one at the top of the
         shelf, and a project edited a minute ago keeps its place - the account's answer is ordered
         by last activity, and a list that reordered itself while somebody worked in a project would
         move the card under their cursor. */
      return Number(b.projectId) - Number(a.projectId);
    });
    host.innerHTML = list.length
      ? list.map(card).join('')
      : '<p class="hyt-projects-empty" id="hyt-projects-empty">No projects yet. Press <strong>+ New project</strong> to start one.</p>';
  }

  function load() {
    if (!host) return;
    if (!token()) {
      say('Sign in to see the projects saved on your account.');
      host.innerHTML = '<p class="hyt-projects-empty">No account is signed in on this browser. <a href="auth.html">Sign in</a> to see your projects.</p>';
      return;
    }
    say('');
    host.innerHTML = '<p class="hyt-projects-empty">Reading your projects\u2026</p>';
    fetch(base() + '/roadmaps', { headers: { Authorization: 'Bearer ' + token() }, credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) {
        if (!body) { say('Your projects could not be read just now. Reload to try again.'); host.innerHTML = ''; return; }
        paint(body.roadmaps || []);
      })
      .catch(function () {
        say('Your projects could not be read just now. Reload to try again.');
        host.innerHTML = '';
      });
  }

  function start() {
    host = document.getElementById('hyt-projects-page');
    note = document.getElementById('hyt-projects-note');
    empty = document.getElementById('hyt-projects-empty');
    var newBtn = document.getElementById('hyt-projects-new');
    if (newBtn && !newBtn.getAttribute('data-hyt-wired')) {
      newBtn.setAttribute('data-hyt-wired', '1');
      newBtn.addEventListener('click', function () { go('roadmap.html?new=1'); });
    }
    load();
    /* a project saved on another tab shows up when the person comes back to this one */
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) load();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
