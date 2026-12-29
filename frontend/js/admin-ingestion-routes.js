/* The two ingestion tables: the routes data arrives by, and the pages we read.
 *
 * Both are drawn from one answer (GET /admin/ingestion/routes), and both carry one control: a check
 * that asks every source now and reports what came back. The check is not a stored flag - the
 * server makes a real request per row - so the answer is a status, the kind of body, how many
 * records it held, or the reason it could not be read.
 *
 * Nothing on this page is a colour without a word: every state is a word first and a colour second,
 * so it survives a monochrome screen, and a row with no endpoint to ask says so instead of wearing a
 * green it did not earn.
 */
(function () {
  'use strict';

  var TABLES = {
    routes: {
      root: 'hyt-src-routes',
      body: 'hyt-src-routes-rows',
      now: 'hyt-src-routes-now',
      button: 'hyt-src-routes-check',
      summary: 'hyt-src-routes-summary',
      count: 'hyt-src-routes-count',
      of: function (state) { return state.routes; }
    },
    pages: {
      root: 'hyt-src-pages',
      body: 'hyt-src-pages-rows',
      now: 'hyt-src-pages-now',
      button: 'hyt-src-pages-check',
      summary: 'hyt-src-pages-summary',
      count: 'hyt-src-pages-count',
      of: function (state) { return state.scrapes; }
    }
  };

  var STATE = null;
  var CHECKED = null;

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n.toLocaleString('en-US') : '—'; }
  function apiBase() { return String((window.HYT_API_CONFIG && window.HYT_API_CONFIG.baseUrl) || '').replace(/\/+$/, ''); }
  function token() {
    try { return (localStorage.getItem('hyt_token') || sessionStorage.getItem('hyt_token') || '').replace(/^"|"$/g, ''); } catch (e) { return ''; }
  }
  function isLive() { return Boolean(apiBase() && token()); }
  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var mins = Math.round((Date.now() - d.getTime()) / 60000);
    var ago = mins < 1 ? 'just now' : mins < 60 ? mins + 'm ago'
      : mins < 1440 ? Math.round(mins / 60) + 'h ago' : Math.round(mins / 1440) + 'd ago';
    return d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · ' + ago;
  }

  /* The state vocabulary, in one place: a row cannot invent a sixth word. */
  var STATE_WORD = {
    reading: ['is-ok', 'READING'],
    'built, not enabled': ['is-warn', 'BUILT, NOT ENABLED'],
    'not verified': ['is-none', 'NOT VERIFIED'],
    working: ['is-ok', 'WORKING'],
    unreachable: ['is-bad', 'UNREACHABLE'],
    'no-check': ['is-none', 'NO CHECK']
  };
  function pill(state) {
    var pair = STATE_WORD[state] || ['is-none', String(state || 'unknown').toUpperCase()];
    return '<span class="hyt-src-pill ' + pair[0] + '">' + esc(pair[1]) + '</span>';
  }

  function checkCell(row) {
    var c = row.check;
    if (!c) {
      return row.probe
        ? '<span class="hyt-src-muted">not checked yet</span>'
        : '<span class="hyt-src-muted">' + esc(row.noCheck || 'no check is defined for this source') + '</span>';
    }
    return pill(c.state)
      + '<div class="hyt-src-detail">' + esc(c.detail || '') + '</div>'
      + '<div class="hyt-src-muted">' + esc(when(c.at)) + (c.ms != null ? ' · ' + num(Math.round(c.ms)) + ' ms' : '') + '</div>';
  }

  function routesRow(row) {
    var types = {};
    ((STATE && STATE.routeTypes) || []).forEach(function (t) { types[t.id] = t; });
    var type = types[row.route] || null;
    var held = row.heldRows
      ? '<b class="hyt-src-num">' + num(row.heldRows.n) + '</b> <span class="hyt-src-muted">' + esc(row.heldRows.unit) + '</span><div class="hyt-src-muted">' + esc(row.heldRows.from) + '</div>'
      : '<span class="hyt-src-muted">no record of a row count for this source</span>';
    return '<tr>'
      + '<td data-label="Company"><div class="hyt-src-name">' + esc(row.company) + '</div>'
      + (row.holds ? '<div class="hyt-src-muted">' + esc(row.holds) + '</div>' : '')
      + (row.stateWhy ? '<div class="hyt-src-detail">' + esc(row.stateWhy) + '</div>' : '') + '</td>'
      + '<td data-label="Route">' + (type ? '<span class="hyt-src-pill is-none">' + esc(type.label) + '</span><div class="hyt-src-muted">' + esc(type.what) + '</div>' : '<span class="hyt-src-muted">no route: nothing reaches it</span>') + '</td>'
      + '<td data-label="Connector"><div class="hyt-src-name">' + esc(row.connector || '—') + '</div>'
      + (row.endpoint ? '<details class="hyt-src-details"><summary>the endpoint</summary><code>' + esc(row.endpoint) + '</code></details>' : '')
      + (row.note ? '<div class="hyt-src-muted">' + esc(row.note) + '</div>' : '') + '</td>'
      + '<td data-label="Last ran">' + (row.lastRun && row.lastRun.at
        ? esc(when(row.lastRun.at)) + '<div class="hyt-src-muted">' + esc(row.lastRun.from) + '</div>'
        : '<span class="hyt-src-muted">no dated record</span><div class="hyt-src-muted">' + esc((row.lastRun && row.lastRun.from) || '') + '</div>') + '</td>'
      + '<td data-label="What we hold">' + held + '</td>'
      + '<td data-label="State">' + pill(row.state) + '</td>'
      + '<td data-label="Last check">' + checkCell(row) + '</td>'
      + '</tr>';
  }

  function pageRow(row) {
    return '<tr>'
      + '<td data-label="Source"><div class="hyt-src-name">' + esc(row.source) + '</div>'
      + '<div class="hyt-src-muted">' + esc(row.reader || '') + '</div></td>'
      + '<td data-label="What we read">' + esc(row.what) + '</td>'
      + '<td data-label="Last ran">' + (row.lastRun && row.lastRun.at
        ? esc(when(row.lastRun.at)) + '<div class="hyt-src-muted">' + esc(row.lastRun.from) + '</div>'
        : '<span class="hyt-src-muted">no dated record</span>') + '</td>'
      + '<td data-label="Last check">' + checkCell(row) + '</td>'
      + '</tr>';
  }

  function summaryFor(rows, checkedAt) {
    var working = rows.filter(function (r) { return r.check && r.check.state === 'working'; }).length;
    var failed = rows.filter(function (r) { return r.check && r.check.state === 'unreachable'; }).length;
    var noCheck = rows.filter(function (r) { return r.check && r.check.state === 'no-check'; }).length;
    var unchecked = rows.filter(function (r) { return !r.check; }).length;
    var parts = [];
    if (working) parts.push(working + ' answered');
    if (failed) parts.push(failed + ' did not');
    if (noCheck) parts.push(noCheck + ' with no check to run');
    if (unchecked) parts.push(unchecked + ' not checked yet');
    return (checkedAt ? 'Checked ' + when(checkedAt) + ': ' : '') + (parts.join(' · ') || 'nothing to check');
  }

  function draw(key) {
    var cfg = TABLES[key];
    var body = document.getElementById(cfg.body);
    if (!body || !STATE) return;
    var rows = cfg.of(STATE);
    var lastAt = rows.reduce(function (latest, r) {
      return r.check && r.check.at && (!latest || r.check.at > latest) ? r.check.at : latest;
    }, '');
    body.innerHTML = rows.length
      ? rows.map(key === 'routes' ? routesRow : pageRow).join('')
      : '<tr><td colspan="7" class="hyt-cat-empty">Nothing to list.</td></tr>';
    var count = document.getElementById(cfg.count);
    /* Two inventories sit on this page and they are not the same one: this table lists the
       page-tier sources read out of the ingestion code and the registry files, and the connector
       panel below lists connector rows from the database. Without the name, "19 sources, 19 not
       checked yet" read as a contradiction of the 12 connector sources underneath it. The count
       says which inventory it is counting. */
    if (count) count.textContent = num(rows.length) + (key === 'routes' ? ' routes' : ' page-tier sources');
    var summary = document.getElementById(cfg.summary);
    if (summary) summary.textContent = summaryFor(rows, lastAt);
    var now = document.getElementById(cfg.now);
    if (now) {
      now.textContent = key === 'routes'
        ? num(STATE.counts.reading) + ' reading · ' + num(STATE.counts.unverified) + ' not verified'
        : num(STATE.counts.scrapes) + ' sites we read as pages';
    }
  }

  function drawAll() { draw('routes'); draw('pages'); }

  function load() {
    if (!isLive()) {
      ['routes', 'pages'].forEach(function (key) {
        var body = document.getElementById(TABLES[key].body);
        if (body) body.innerHTML = '<tr><td colspan="7" class="hyt-cat-empty">This table reads the checkout through the local server, which is not here on this preview. It has no offline copy on purpose: a route claimed from a stored file is the thing this page exists to check.</td></tr>';
        var btn = document.getElementById(TABLES[key].button);
        if (btn) { btn.disabled = true; btn.title = 'The check asks the sources from the server, so it needs the local stack.'; }
      });
      return;
    }
    fetch(apiBase() + '/admin/ingestion/routes', { headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (out) {
        if (!out.ok || !out.j || !out.j.routes) {
          ['routes', 'pages'].forEach(function (key) {
            var body = document.getElementById(TABLES[key].body);
            if (body) body.innerHTML = '<tr><td colspan="7" class="hyt-cat-empty">The inventory could not be read: ' + esc((out.j && (out.j.message || out.j.error)) || 'no answer') + '</td></tr>';
          });
          return;
        }
        STATE = out.j;
        drawAll();
      })
      .catch(function (e) {
        ['routes', 'pages'].forEach(function (key) {
          var body = document.getElementById(TABLES[key].body);
          if (body) body.innerHTML = '<tr><td colspan="7" class="hyt-cat-empty">The inventory could not be read: ' + esc(e.message) + '</td></tr>';
        });
      });
  }

  function checkAll(key) {
    var cfg = TABLES[key];
    var btn = document.getElementById(cfg.button);
    var summary = document.getElementById(cfg.summary);
    if (!btn || !STATE) return;
    /* Every row is asked, including the ones with nothing to ask: the answer for those is the
       sentence that says why there is no check, which belongs in the column rather than a blank
       that reads as "not tried yet". */
    var ids = cfg.of(STATE).map(function (r) { return r.id; });
    if (!ids.length) { if (summary) summary.textContent = 'This table has no row to ask.'; return; }
    btn.disabled = true;
    var was = btn.textContent;
    btn.textContent = 'Asking ' + ids.length + ' source' + (ids.length === 1 ? '' : 's') + '…';
    if (summary) summary.textContent = 'Each row is being asked now. This is a real request per row, so it takes as long as the slowest source.';
    fetch(apiBase() + '/admin/ingestion/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      body: JSON.stringify({ ids: ids })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (out) {
        if (!out.ok || !out.j || !out.j.results) throw new Error((out.j && (out.j.message || out.j.error)) || 'the check did not answer');
        CHECKED = out.j.checkedAt;
        var byId = {};
        out.j.results.forEach(function (res) { byId[res.id] = res; });
        STATE.routes = STATE.routes.map(function (r) { return byId[r.id] ? Object.assign({}, r, { check: byId[r.id] }) : r; });
        STATE.scrapes = STATE.scrapes.map(function (r) { return byId[r.id] ? Object.assign({}, r, { check: byId[r.id] }) : r; });
        drawAll();
      })
      .catch(function (e) {
        if (summary) summary.textContent = 'The check did not answer: ' + e.message;
      })
      .then(function () { btn.disabled = false; btn.textContent = was; });
  }

  /* The console copies a page's action row into its bar and hides the original, so a listener on the
     button itself would sit on the copy nobody can see. The attribute survives the copy, so the click
     is caught on the document and the row it belongs to is read off it. */
  function wire() {
    document.addEventListener('click', function (event) {
      var btn = event.target && event.target.closest ? event.target.closest('[data-src-check]') : null;
      if (!btn) return;
      event.preventDefault();
      checkAll(btn.getAttribute('data-src-check'));
    });
  }

  if (!document.getElementById(TABLES.routes.root) && !document.getElementById(TABLES.pages.root)) return;
  wire();
  load();
  /* The console repaints a section when it is opened; the tables keep what they read, and a row
     whose section has just been drawn is redrawn from that same answer rather than re-asked. */
  document.addEventListener('hyt:section-shown', function () { if (STATE) drawAll(); });
})();
