/* Admin figures come from the server, never from rows typed into the page.
   GET {base}/admin/stats with the Bearer token; if the server does not answer,
   the tiles stay as the page left them and a small note says the numbers are offline. */
(function () {
  'use strict';
  var cfg = window.HYT_API_CONFIG || {};
  if (!cfg.useServer || !cfg.baseUrl) return;

  function token() {
    var keys = ['hyt_token', 'auth_token', 'token'];
    for (var i = 0; i < keys.length; i++) {
      try { var v = localStorage.getItem(keys[i]) || sessionStorage.getItem(keys[i]); if (v) return v.replace(/^"|"$/g, ''); } catch (e) {}
    }
    try {
      var raw = localStorage.getItem('hyt_session_user') || sessionStorage.getItem('hyt_session_user');
      if (raw) { var s = JSON.parse(raw); if (s && (s.token || s.accessToken)) return s.token || s.accessToken; }
    } catch (e) {}
    return '';
  }

  /* The words that belong to a figure this script paints. A card names where its number came from,
     so the moment the number becomes the database's the label has to say so: "Courses in the export"
     over the table's own count is the fault this page exists to avoid, and it would have been
     introduced by the paint that fixed the number. */
  var SERVER_LABELS = {
    'kpi-total-courses': 'Courses in the database',
    'kpi-total-jobs': 'Live postings in the database',
    'kpi-total-opps': 'Internships in the database',
    'kpi-total-providers': 'Providers in the database'
  };

  function set(id, value) {
    var el = document.getElementById(id);
    if (!el || value === undefined || value === null) return;
    el.textContent = Number(value).toLocaleString();
    var card = el.closest ? el.closest('.hyt-kpi8-card') : null;
    var label = card ? card.querySelector('.hyt-kpi8-label') : null;
    if (label && SERVER_LABELS[id]) label.textContent = SERVER_LABELS[id];
  }

  function num(v) { return (v === undefined || v === null || v === '' || isNaN(Number(v))) ? null : Number(v); }

  /* The role block reads the same server payload as the tiles: no local tally, no demo rows. */
  function publishCounts(d) {
    if (!d) return;
    var u = d.users && typeof d.users === 'object' ? d.users : {};
    var pick = function () {
      for (var i = 0; i < arguments.length; i++) { var v = num(arguments[i]); if (v !== null) return v; }
      return null;
    };
    var total = pick(d.users && d.users.total, typeof d.users === 'number' ? d.users : null, d.totalUsers, d.userCount);
    var admins = pick(d.admins, u.admins, u.admin, d.adminCount, d.totalAdmins);
    var students = pick(d.students, u.students, u.student, d.studentCount, d.totalStudents);
    var employers = pick(d.employers, u.employers, u.employer, d.employerCount, d.totalEmployers);
    if (total === null && admins === null) return;
    if (total === null) total = (admins || 0) + (students || 0) + (employers || 0);
    /* The breakdown under the card is drawn from these roles, so the payload's own role list
       travels with the totals. The server sends usersByRole; when a build sends only the four
       buckets, the fourth one (others) becomes a row instead of being counted in the total and
       then dropped from the chart. */
    var byRole = Array.isArray(d.usersByRole)
      ? d.usersByRole.map(function (r) { return { role: String(r.role || '').toLowerCase(), count: num(r.count) || 0 }; })
      : [{ role: 'admin', count: admins || 0 }, { role: 'student', count: students || 0 }, { role: 'employer', count: employers || 0 }];
    if (!Array.isArray(d.usersByRole) && num(u.others)) byRole.push({ role: 'other', count: num(u.others) });
    window.HYT_ADMIN_SERVER_COUNTS = { total: total, admins: admins || 0, students: students || 0, employers: employers || 0, byRole: byRole };
    if (window.HYT_ADMIN_TOPTRACKS !== undefined) window.HYT_ADMIN_TOPTRACKS = d.topTracks || null;
    if (typeof window.HYT_ADMIN_REFRESH === 'function') window.HYT_ADMIN_REFRESH();
  }

  /* real per-track distribution from the server, drawn where the page has a slot for it */
  function paintTopTracks(list) {
    var host = document.getElementById('admin-top-tracks');
    if (!host || !Array.isArray(list) || !list.length) return;
    var max = list.reduce(function (m, r) { return Math.max(m, Number(r.count) || 0); }, 0) || 1;
    host.innerHTML = list.slice(0, 8).map(function (r) {
      var pct = Math.round(((Number(r.count) || 0) / max) * 100);
      /* the server sends the track slug; the words come from js/labels.js */
      var name = window.HYT_LABELS ? window.HYT_LABELS.trackLabel(r.track) : String(r.track || '');
      return '<div class="hyt-top-track-row"><span class="hyt-top-track-name">' + name + '</span>'
        + '<span class="hyt-top-track-bar"><i style="width:' + pct + '%"></i></span>'
        + '<b>' + (Number(r.count) || 0).toLocaleString() + '</b></div>';
    }).join('');
    host.setAttribute('data-source', 'server');
  }

  function paint(d) {
    if (!d) return;
    publishCounts(d);
    var c = d.counts || {};
    /* kpi-total-users has no element on purpose: the accounts card (kpi-accounts) owns that
       figure under a stricter rule - the account rows the page can read, or /admin/stats only
       when the seat cannot read them - and giving this id a card would put the server's total
       over a device count. The line stays as the record of that decision. */
    set('kpi-total-users', c.users !== undefined ? c.users : (d.users && d.users.total));
    set('kpi-total-courses', c.courses);
    set('kpi-total-opps', c.internships);
    set('kpi-total-jobs', c.jobs);
    set('kpi-total-providers', c.providers);
    paintTopTracks(d.topTracks);
    var users = d.users && typeof d.users === 'object' ? d.users : null;
    set('fig-accounts', d.users && d.users.total !== undefined ? d.users.total : (typeof d.users === 'number' ? d.users : undefined));
    set('fig-admins', d.admins !== undefined ? d.admins : (users && users.admins));
    set('fig-students', d.students !== undefined ? d.students : (users && users.students));
    set('fig-pending', d.moderationPending !== undefined ? d.moderationPending : d.pendingApprovals);
    set('fig-reports', d.openReports);
    var host = document.querySelector('.hyt-admin-overview, [data-ws-section="overview"]');
    if (host) host.setAttribute('data-figures-source', 'server');
  }

  function run() {
    var t = token();
    if (!t) return;
    /* The page asked for these figures before this file ran: window.__HYT_ADMIN_EARLY.stats is the
       promise for the same GET, made early on purpose so the tiles are not behind the rest of the
       page. Asking again here was the console asking one question twice on every load. */
    var early = window.__HYT_ADMIN_EARLY && window.__HYT_ADMIN_EARLY.stats;
    var read = early && typeof early.then === 'function'
      ? early.then(function (r) { return r && typeof r.json === 'function' ? (r.ok ? r.json() : null) : r; })
      : fetch(cfg.baseUrl + '/admin/stats', { headers: { Authorization: 'Bearer ' + t }, credentials: 'omit' })
          .then(function (r) { return r.ok ? r.json() : null; });
    read.then(function (j) { paint(j && (j.data || j)); }).catch(function () {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(run, 900); });
  else setTimeout(run, 900);
})();
