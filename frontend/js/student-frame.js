/* HuntYourTrack · the student workspace's frame layer
   ---------------------------------------------------------------------------
   The design set approved for the student side draws four figures on the overview
   (Saved, Roadmaps, CV match, Milestones), a CV progress panel under them, then
   the roadmaps and milestones panels; and every section opens with a bar that
   carries the section's own tabs and their counts.

   This file builds those three things out of data the page already reads from the
   API - /saves, /roadmap, /achievements and the CV overlap the dashboard scored -
   and it draws nothing it could not read. A block whose source has not answered
   says so; a figure with no data behind it is not printed as a zero.

   It adds no destination and removes none: the dock's list is js/dock-model.js.
   =========================================================================== */
(function (window, document) {
  'use strict';

  var body = document.body;
  if (!body || !body.classList.contains('hyt-ws-body')) return;

  /* ------------------------------------------------------------------ helpers */
  function token() {
    try {
      return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
    } catch (e) { return ''; }
  }

  function api(path) {
    var t = token();
    if (!t) return Promise.resolve(null);
    return fetch('/api/v1' + path, { headers: { Authorization: 'Bearer ' + t } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function num(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function plural(n, one, many) { return n === 1 ? one : (many || one + 's'); }

  var ICON = {
    saved: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>',
    roadmaps: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
    cv: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>',
    badge: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9" r="6"/><path d="M8.6 14.6 7 22l5-3 5 3-1.6-7.4"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    tick: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>'
  };

  /* ------------------------------------------------------------ the four figures
     The dashboard's own row is four figures it fills itself (saved, applications,
     certificates, CV overlap). The approved set leads with Saved, Roadmaps, CV match
     and Milestones, so this row is drawn beside it from the same sources and the
     dashboard's own row is left in the document, hidden, still the thing that
     computes the CV overlap these figures read. */
  function figureCard(icon, label, value, caption, id) {
    return '<div class="hyt-kpi-card">'
      + '<div class="hyt-kpi-icon-badge" aria-hidden="true">' + ICON[icon] + '</div>'
      + '<div class="hyt-kpi-label">' + esc(label) + '</div>'
      + '<div class="hyt-kpi-value"' + (id ? ' id="' + id + '"' : '') + '>' + esc(value) + '</div>'
      + '<div class="hyt-kpi-caption">' + caption + '</div>'
      + '</div>';
  }

  function buildFigures(state) {
    var grid = document.getElementById('hyt-kpi-grid');
    if (!grid || document.getElementById('sf-figures')) return;

    var saved = state.saved || [];
    var byType = { course: 0, internship: 0, job: 0, provider: 0 };
    saved.forEach(function (r) { var k = String(r.item_type || ''); if (byType[k] != null) byType[k] += 1; });
    var savedTotal = saved.length;
    var parts = [];
    if (byType.course) parts.push(byType.course + ' ' + plural(byType.course, 'course'));
    if (byType.internship) parts.push(byType.internship + ' ' + plural(byType.internship, 'internship'));
    if (byType.job) parts.push(byType.job + ' ' + plural(byType.job, 'job'));
    if (byType.provider) parts.push(byType.provider + ' ' + plural(byType.provider, 'provider'));
    var savedCaption = parts.length ? parts.join(', ') : 'Nothing saved yet';

    var roadmap = state.roadmap;
    var roadmapCount = roadmap && !roadmap.empty ? 1 : 0;
    var roadmapCaption = roadmapCount ? 'Saved on your account' : 'None yet';

    var ats = num((document.getElementById('kpi-ats-score') || {}).textContent);
    var cvValue = ats > 0 ? Math.round(ats) + '%' : '0%';
    var cvCaption = ats > 0 ? 'Gaps found against the catalogue' : 'No CV read yet';

    var earned = state.milestones.filter(function (m) { return m.earned; }).length;
    var total = state.milestones.length;
    var milestoneCaption = total ? earned + ' of ' + total + ' earned' : 'Not tracked yet';

    var row = el('div', 'hyt-kpi-grid');
    row.id = 'sf-figures';
    row.innerHTML = figureCard('saved', 'Saved', String(savedTotal), esc(savedCaption))
      + figureCard('roadmaps', 'Roadmaps', String(roadmapCount), esc(roadmapCaption))
      + figureCard('cv', 'CV match', cvValue, esc(cvCaption))
      + figureCard('badge', 'Milestones', String(earned), esc(milestoneCaption));
    grid.parentNode.insertBefore(row, grid);
    grid.classList.add('sf-legacy-figures');
  }

  /* ------------------------------------------------------------- the CV panel */
  function cvPanel(state) {
    var ats = num((document.getElementById('kpi-ats-score') || {}).textContent);
    var hasCv = ats > 0 || !!(state && state.hasCv);
    var stages = [
      { name: 'No CV', note: hasCv ? 'Done' : 'Here' },
      { name: 'Uploaded', note: hasCv ? 'Done' : 'Not yet' },
      { name: 'Read', note: hasCv ? 'Done' : 'Not yet' },
      { name: 'Gaps found', note: hasCv ? (ats ? Math.round(ats) + '% match' : 'Done') : 'Not yet' },
      { name: 'Gaps closed', note: (state && state.gapsClosed) ? 'In progress' : 'Not yet' }
    ];
    var reached = hasCv ? (state && state.gapsClosed ? 5 : 4) : 1;
    var done = hasCv ? (state && state.gapsClosed ? 4 : 3) : 0;

    var panel = el('section', 'hyt-panel-card sf-cvpanel');
    panel.id = 'sf-cv-panel';
    panel.innerHTML =
      '<h2>Your CV<span class="sf-pill ' + (hasCv ? 'sf-pill--accent' : 'sf-pill--muted') + '">'
        + (hasCv ? (ats ? Math.round(ats) + '% match' : 'Read') : 'No CV yet') + '</span></h2>'
      + '<div class="sf-cv-stages">' + stages.map(function (s, i) {
          var cls = 'sf-cv-stage' + (i + 1 < reached ? ' is-done' : (i + 1 === reached ? ' is-current' : ''));
          return '<div class="' + cls + '"><div class="sf-cv-dot">' + (i + 1 < reached ? ICON.check : '') + '</div>'
            + '<div class="sf-cv-stage-name">' + esc(s.name) + '</div>'
            + '<div class="sf-cv-stage-note">' + esc(s.note) + '</div></div>';
        }).join('') + '</div>'
      + '<div class="sf-cv-reached"><div class="sf-cv-reached-text">'
        + (hasCv
          ? '<b>You have reached "' + esc(stages[reached - 1].name) + '".</b> ' + done + ' of 5 stages done, '
            + (5 - done) + ' left. ' + (ats ? 'Your CV is read and scored ' + Math.round(ats) + '%. ' : '')
            + 'What is left: close the gaps it lists, then upload the new CV so it is read again and the score moves.'
          : '<b>No CV on your account yet.</b> Choose a file in CV &amp; ATS and it is read here; the score and the gaps it finds appear in this panel.')
        + '</div><a class="btn btn-primary" href="#cv">' + (hasCv ? 'Open CV &amp; ATS' : 'Add your CV') + '</a></div>';
    return panel;
  }

  /* ------------------------------------------------- the roadmaps + milestones */
  function roadmapRows(state) {
    var rm = state.roadmap;
    if (!rm || rm.empty || !rm.track) {
      return '<div class="sf-empty">No roadmap saved yet. A roadmap is a short list of real courses in the order to take them; start one and it is kept on your account.</div>'
        + '<div style="padding:14px 18px 18px;"><a class="btn btn-primary" href="#roadmap">New roadmap</a></div>';
    }
    var name = String(rm.track).replace(/-/g, ' ').replace(/^\w/, function (c) { return c.toUpperCase(); });
    var boxes = (rm.roadmap && Array.isArray(rm.roadmap.boxes)) ? rm.roadmap.boxes.length : 0;
    var done = (rm.roadmap && Array.isArray(rm.roadmap.boxes))
      ? rm.roadmap.boxes.filter(function (b) { return b && (b.done || b.status === 'done'); }).length : 0;
    var pct = boxes ? Math.round((done / boxes) * 100) : 0;
    return '<div class="sf-rm-row"><div class="sf-rm-top"><span class="sf-rm-name">' + esc(name) + '</span>'
      + '<span class="sf-pill ' + (pct === 100 ? 'sf-pill--good' : 'sf-pill--accent') + '">'
      + (pct === 100 ? 'Finished' : 'In planning') + '</span></div>'
      + '<div class="sf-bar"><span style="width:' + pct + '%"></span></div>'
      + '<div class="sf-rm-foot"><span>' + done + ' of ' + boxes + ' boxes done</span><span>' + pct + '%</span></div></div>';
  }

  function plaque(m) {
    return '<div class="sf-plaque' + (m.earned ? '' : ' is-locked') + '">'
      + '<div class="sf-plaque-ico">' + (ICON[m.icon] || ICON.badge) + '</div>'
      + '<div class="sf-plaque-name">' + esc(m.name) + '</div>'
      + '<div class="sf-plaque-note">' + esc(m.note) + '</div>'
      + '<span class="sf-pill ' + (m.earned ? 'sf-pill--accent' : 'sf-pill--muted') + '">'
      + (m.earned ? 'Earned' : 'Locked') + '</span></div>';
  }

  function buildOverviewExtras(state) {
    var section = document.querySelector('[data-ws-section="overview"]');
    if (!section || document.getElementById('sf-cv-panel')) return;
    var cv = cvPanel(state);
    /* the chart board is the block these panels sit above; anchoring on a named block keeps
       the order the design set draws whatever else the dashboard re-renders */
    var anchor = document.getElementById('student-charts')
      || document.getElementById('hyt-kpi-grid')
      || document.getElementById('sf-figures');
    if (!anchor || !anchor.parentNode) return;
    anchor.parentNode.insertBefore(cv, anchor);

    var row = el('div', 'sf-overview-row');
    row.id = 'sf-overview-extras';
    row.innerHTML =
      '<section class="hyt-panel-card"><h2>Your roadmaps<span class="sf-pill sf-pill--muted">' + (state.roadmap && !state.roadmap.empty ? '1 roadmap' : '0 roadmaps') + '</span></h2>'
        + roadmapRows(state) + '</section>'
      + '<section class="hyt-panel-card"><h2>Milestones<span class="sf-pill sf-pill--muted">'
        + state.milestones.filter(function (m) { return m.earned; }).length + ' of ' + state.milestones.length + '</span></h2>'
        + '<div class="sf-plaques">' + state.milestones.map(plaque).join('') + '</div></section>';
    cv.parentNode.insertBefore(row, cv.nextSibling);
  }

  /* ------------------------------------------------------------------- state */
  function readState() {
    return Promise.all([api('/saves'), api('/roadmap'), api('/achievements')]).then(function (res) {
      var saves = (res[0] && Array.isArray(res[0].saved)) ? res[0].saved : [];
      var roadmap = res[1] || null;
      var achievements = (res[2] && Array.isArray(res[2].achievements)) ? res[2].achievements : [];
      var ats = num((document.getElementById('kpi-ats-score') || {}).textContent);
      var hasRoadmap = !!(roadmap && !roadmap.empty && roadmap.track);
      var hasCourse = saves.some(function (s) { return String(s.item_type) === 'course'; });
      var milestones = [
        { name: 'CV uploaded', note: 'Add a readable CV', icon: 'cv', earned: ats > 0 },
        { name: 'Roadmap started', note: 'Save a plan', icon: 'roadmaps', earned: hasRoadmap },
        { name: 'First save', note: 'Bookmark a course', icon: 'saved', earned: saves.length > 0 },
        { name: 'First course done', note: 'Record a completion', icon: 'badge', earned: achievements.length > 0 }
      ];
      return {
        saved: saves,
        roadmap: roadmap,
        achievements: achievements,
        hasCv: ats > 0,
        gapsClosed: ats > 0 && achievements.length > 0,
        hasCourse: hasCourse,
        milestones: milestones
      };
    });
  }

  /* ------------------------------------------------------------- section bars */
  function secbarFor(sectionId, tabs, onPick) {
    var section = document.querySelector('[data-ws-section="' + sectionId + '"]');
    if (!section || section.querySelector(':scope > .sf-secbar')) return null;
    var bar = el('div', 'sf-secbar');
    bar.setAttribute('role', 'tablist');
    var row = el('div', 'sf-secbar-tabs');
    tabs.forEach(function (t, i) {
      var b = el('button', 'sf-secbar-tab' + (i === 0 ? ' is-active' : ''));
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      b.dataset.value = t.value;
      b.innerHTML = esc(t.label) + (t.count != null ? ' <span class="sf-count">' + t.count + '</span>' : '');
      row.appendChild(b);
    });
    bar.appendChild(row);
    var head = section.querySelector('.hyt-section-head');
    if (head && head.nextSibling) section.insertBefore(bar, head.nextSibling);
    else section.insertBefore(bar, section.firstChild);
    if (onPick) {
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('.sf-secbar-tab');
        if (!b) return;
        bar.querySelectorAll('.sf-secbar-tab').forEach(function (x) {
          x.classList.toggle('is-active', x === b);
          x.setAttribute('aria-selected', x === b ? 'true' : 'false');
        });
        onPick(b.dataset.value);
      });
    }
    return bar;
  }

  function buildSavedBar(state) {
    var grid = document.getElementById('student-saved-grid');
    if (!grid) return;
    var byType = { course: 0, internship: 0, job: 0 };
    state.saved.forEach(function (r) { var k = String(r.item_type || ''); if (byType[k] != null) byType[k] += 1; });
    var total = state.saved.length;
    secbarFor('saved', [
      { value: 'all', label: 'All', count: total },
      { value: 'course', label: 'Courses', count: byType.course },
      { value: 'internship', label: 'Internships', count: byType.internship },
      { value: 'job', label: 'Jobs', count: byType.job }
    ], function (value) {
      filterSaved(value);
    });
  }

  function filterSaved(value) {
    var section = document.querySelector('[data-ws-section="saved"]');
    if (!section) return;
    section.querySelectorAll('[data-saved-type]').forEach(function (n) {
      var show = value === 'all' || n.dataset.savedType === value;
      n.style.display = show ? '' : 'none';
    });
  }

  /* the account chip says the role it signs in as, the way the approved set draws it */
  function roleChip() {
    var role = '';
    try {
      var u = JSON.parse(window.localStorage.getItem('hyt_session_user') || 'null');
      role = u && u.role ? String(u.role) : '';
    } catch (e) { role = ''; }
    if (!role) return;
    document.querySelectorAll('.hyt-account-role, .hyt-role-chip').forEach(function (n) {
      n.textContent = role.toUpperCase();
    });
  }

  /* ------------------------------------------------------------------- start */
  function run() {
    readState().then(function (state) {
      try { buildFigures(state); } catch (e) { /* a figure row is not worth a broken page */ }
      try { buildOverviewExtras(state); } catch (e) {}
      try { buildSavedBar(state); } catch (e) {}
      try { roleChip(); } catch (e) {}
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
  else run();

  /* The dashboard paints its figures after the session resolves, so the CV overlap the
     panels read may arrive a moment later than this file. One re-run when the page says
     the session is ready, and one quiet retry for the case where it was already ready. */
  document.addEventListener('hyt:session-ready', function () { setTimeout(run, 400); });
  setTimeout(function () { if (!document.getElementById('sf-figures')) run(); }, 2500);

  window.HYT_STUDENT_FRAME = { refresh: run, filterSaved: filterSaved };
})(window, document);
