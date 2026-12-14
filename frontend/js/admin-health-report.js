/* System health, measured by the server.
 *
 * GET {base}/health/report  -> every component with the value its probe measured,
 *                              the time it measured it, and the error when it could not.
 *
 * Nothing on this block is typed in, defaulted or cached: if the endpoint does not
 * answer, the block says that and shows no numbers at all. A component that is down
 * shows the error the probe produced, not a zero.
 */
(function () {
  'use strict';

  var cfg = window.HYT_API_CONFIG || {};
  var ROOT = null;
  var STAMP = null;
  var timer = null;
  var REFRESH_MS = 60000;

  var LABELS = {
    pid: 'pid',
    node: 'node',
    uptimeSeconds: 'uptime',
    startedAt: 'started',
    memoryRssMb: 'rss',
    loadAverage1m: 'load 1m',
    probe: 'probe',
    ping: 'ping',
    version: 'version',
    database: 'database',
    tables: 'tables',
    liveCourses: 'live courses',
    collections: 'collections',
    courseDocuments: 'course documents',
    loadRunsRecorded: 'load runs',
    lastLoadId: 'last load',
    lastLoadAt: 'loaded at',
    lastLoadSource: 'source',
    rowsWritten: 'rows written',
    connectorRunsRecorded: 'connector runs',
    lastConnectorRunAt: 'last connector run',
    total: 'connectors',
    enabled: 'enabled',
    boardsWithoutProvider: 'board-only rows',
    lastCheckedAt: 'last checked',
    byType: 'by type',
    runId: 'run',
    recordsChecked: 'records checked',
    recordsTotal: 'records in run',
    catalogueRows: 'catalogue rows',
    runScope: 'run scope',
    notVerified: 'did not verify',
    ok: 'ok',
    mismatch: 'mismatch',
    missing: 'missing',
    errors: 'errors',
    runStatus: 'run status',
    recordsInRun: 'records in run',
    note: 'note',
    runsRecorded: 'runs recorded',
  };

  function base() { return cfg.baseUrl ? String(cfg.baseUrl).replace(/\/+$/, '') : ''; }

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function whenText(iso) {
    if (!iso) return 'never';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var stamp = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    var mins = Math.round((Date.now() - d.getTime()) / 60000);
    var rel;
    if (mins < 1) rel = 'just now';
    else if (mins < 60) rel = mins + (mins === 1 ? ' minute ago' : ' minutes ago');
    else if (mins < 1440) { var h = Math.round(mins / 60); rel = h + (h === 1 ? ' hour ago' : ' hours ago'); }
    else { var days = Math.round(mins / 1440); rel = days + (days === 1 ? ' day ago' : ' days ago'); }
    return stamp + ' · ' + rel;
  }

  function valueText(v, key) {
    if (key === 'uptimeSeconds' && typeof v === 'number') {
      var m = Math.floor(v / 60), sec = v % 60;
      return m ? m + 'm ' + sec + 's' : sec + 's';
    }
    if (v === null || v === undefined) return '—';
    if (typeof v === 'number') return Number(v).toLocaleString();
    if (typeof v === 'boolean') return v ? 'yes' : 'no';
    if (Array.isArray(v)) return v.length ? v.map(valueText).join(', ') : '—';
    if (typeof v === 'object') {
      var parts = Object.keys(v).map(function (k) { return k + ' ' + valueText(v[k]); });
      return parts.length ? parts.join(', ') : '—';
    }
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return whenText(v);
    return String(v);
  }

  function measuresHtml(measures) {
    if (!measures) return '';
    var rows = [];
    Object.keys(measures)
      .filter(function (k) { return measures[k] !== null && measures[k] !== undefined && k !== 'counts'; })
      .forEach(function (k) {
        var label = LABELS[k] || k;
        var v = measures[k];
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          Object.keys(v).forEach(function (sub) {
            rows.push('<div class="hyt-health-m"><span>' + esc(label) + ' · ' + esc(sub) + '</span><b>' + esc(valueText(v[sub])) + '</b></div>');
          });
        } else {
          rows.push('<div class="hyt-health-m"><span>' + esc(label) + '</span><b>' + esc(valueText(v, k)) + '</b></div>');
        }
      });
    return rows.length ? '<div class="hyt-health-measures">' + rows.join('') + '</div>' : '';
  }

  function card(c) {
    var tone = c.status === 'down' ? 'is-down' : (c.status === 'stale' ? 'is-stale' : (c.status === 'none' ? 'is-none' : 'is-up'));
    var err = c.error ? '<div class="hyt-health-error">' + esc(c.error) + '</div>' : '';
    var note = c.note ? '<div class="hyt-health-note">' + esc(c.note) + '</div>' : '';
    return '<div class="hyt-health-card ' + tone + '">'
      + '<div class="hyt-health-card-head"><span class="hyt-health-dot"></span>'
      + '<span class="hyt-health-label">' + esc(c.label || c.key) + '</span>'
      + '<span class="hyt-health-state">' + esc(window.HYT_LABELS ? window.HYT_LABELS.statusLabel(c.status) : c.status) + '</span></div>'
      + measuresHtml(c.measures)
      + err + note
      + '<div class="hyt-health-time">measured ' + esc(whenText(c.measuredAt))
      + (typeof c.latencyMs === 'number' ? ' · ' + c.latencyMs + ' ms' : '') + '</div>'
      + '</div>';
  }

  function paint(report) {
    if (!ROOT) return;
    var overall = report.status === 'ok' ? 'is-up' : (report.status === 'down' ? 'is-down' : 'is-stale');
    var head = '<div class="hyt-health-head ' + overall + '">'
      + '<div class="hyt-health-overall"><span class="hyt-health-dot"></span><b>' + esc(window.HYT_LABELS ? window.HYT_LABELS.statusLabel(report.status) : report.status) + '</b>'
      + '<span class="hyt-health-sub">measured ' + esc(whenText(report.generatedAt)) + ' · the whole report took ' + esc(report.latencyMs) + ' ms</span></div>'
      + '<div class="hyt-health-source">every figure below came from a probe run for this read; a stale run is marked stale after ' + esc(report.staleAfterHours) + ' h</div>'
      + '</div>';
    ROOT.innerHTML = head + '<div class="hyt-health-grid">' + (report.components || []).map(card).join('') + '</div>';
    if (STAMP) STAMP.textContent = 'read at ' + new Date().toLocaleTimeString();
  }

  function fail(err) {
    if (!ROOT) return;
    ROOT.innerHTML = '<div class="hyt-sync-msg is-fail">The health read did not finish: '
      + esc(err && err.message ? err.message : String(err))
      + '. Nothing below is measured, so no figure is shown.</div>';
    if (STAMP) STAMP.textContent = 'read failed at ' + new Date().toLocaleTimeString();
  }

  /* The report probes the database and the api process, which only exist when the server runs in
     full mode: a lite server has no /health/report route. Asking anyway put a 404 in the console log
     on load and again every 15 s for the life of the page, which teaches the next reader to ignore
     the log. Ask the server which mode it is in first and say so on the block instead. */
  var modePromise = null;
  function serverMode() {
    if (window.HYT_ADMIN_SERVER_MODE) return Promise.resolve(String(window.HYT_ADMIN_SERVER_MODE).toLowerCase());
    if (!modePromise) {
      /* /ping carries the mode and answers whether or not a database is up: asking /health here
         meant a stopped MongoDB made the mode unknown, and the block that exists to report a
         stopped MongoDB was the first thing to give up. */
      modePromise = fetch(base() + '/ping', { cache: 'no-store', headers: { Accept: 'application/json' }, credentials: 'omit' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (h) { return String((h && h.mode) || '').toLowerCase(); })
        .catch(function () { return ''; });
    }
    return modePromise;
  }

  /* A reader is owed the fact that the figure is not measured here, not the name of the build it
     would have needed. "This server runs in lite mode ... the block needs the full stack" is
     vocabulary for whoever runs the build; it belongs in the log with the rest of it. The button
     that asks for the measurement is turned off in the same breath: a control that fires nothing
     is worse than a sentence that says why. */
  function notMeasured(mode) {
    if (ROOT) {
      ROOT.innerHTML = '<div class="hyt-sync-msg is-fail">This figure is not measured here: the health report needs the full version of the site.</div>';
    }
    if (STAMP) STAMP.textContent = 'not measured here';
    try { console.warn('[admin] health report: not measured, this build runs in ' + mode + ' mode'); } catch (e) { /* no console */ }
    setCheckButton(false);
  }

  /* The button that asks for a measurement, and the one state in which asking cannot do anything. */
  function setCheckButton(canMeasure) {
    var btn = document.getElementById('admin-health-refresh');
    if (!btn) return;
    btn.disabled = !canMeasure;
    if (canMeasure) {
      btn.removeAttribute('aria-disabled');
      btn.removeAttribute('title');
    } else {
      btn.setAttribute('aria-disabled', 'true');
      btn.title = 'This figure is not measured here: the health report needs the full version of the site.';
    }
  }

  /* quiet: a refresh nobody asked for. It keeps the numbers current without putting the block back
     into its loading state, because the dimming and the "measuring..." line are how the block says
     it has no current number, and four times a minute is a flicker, not a measurement. */
  function refresh(quiet) {
    if (!ROOT) ROOT = document.getElementById('admin-system-health');
    if (!ROOT) return Promise.resolve();
    /* A page with no backend behind it has nothing to measure, and asking anyway put three failed
       requests in the console on every visit to the static preview - on the one page whose own
       banner says it is a preview. The other two consoles gate before they ask; this one does now. */
    if (window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer === false) {
      ROOT.innerHTML = '<div class="hyt-sync-msg is-fail">This browser is not keeping a session, so there is nothing to measure. Every figure here needs an account on the full version of the site.</div>';
      if (STAMP) STAMP.textContent = 'not measured: no server on this page';
      setCheckButton(false);
      ROOT.removeAttribute('aria-busy');
      ROOT.removeAttribute('data-loading');
      return Promise.resolve();
    }
    if (!quiet) {
      ROOT.setAttribute('aria-busy', 'true');
      // the old numbers stay on screen while a probe runs, so they must not read as current
      ROOT.setAttribute('data-loading', '1');
      if (STAMP) STAMP.textContent = 'measuring…';
    }
    return serverMode().then(function (mode) {
      /* '' means /health did not answer, so the mode is unknown: try the report rather than hide a
         working block on one failed probe. */
      if (mode && mode !== 'full') {
        notMeasured(mode);
        ROOT.removeAttribute('aria-busy');
        ROOT.removeAttribute('data-loading');
        return null;
      }
      return fetch(base() + '/health/report', { cache: 'no-store', headers: { Accept: 'application/json' } })
        .then(function (res) {
          if (!res.ok) {
            /* The code belongs in the log, not in the sentence a visitor reads. */
            try { console.warn('[admin] health report: ' + res.status + ' ' + (base() || 'this origin') + '/health/report'); } catch (e) { /* no console */ }
            throw new Error(res.status >= 500 ? 'the server did not answer' : 'the server refused the read');
          }
          return res.json();
        })
        .then(function (report) {
          if (!report || !Array.isArray(report.components)) throw new Error('the report carried no components');
          paint(report);
          setCheckButton(true);
        })
        .catch(fail)
        .finally(function () {
          ROOT.removeAttribute('aria-busy');
          ROOT.removeAttribute('data-loading');
        });
    });
  }

  function start() {
    ROOT = document.getElementById('admin-system-health');
    STAMP = document.getElementById('admin-health-read');
    var btn = document.getElementById('admin-health-refresh');
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = '1';
      btn.addEventListener('click', function () { refresh(); });
    }
    refresh();
    if (timer) clearInterval(timer);
    timer = setInterval(function () {
      if (document.hidden) return;
      refresh(true);
    }, REFRESH_MS);
    /* the interval is a minute, so the block refreshes itself on the way back into the tab and on
       focus instead of polling faster than a person reads a badge */
    if (!window.__hytHealthBound) {
      window.__hytHealthBound = true;
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) refresh(true);
      });
      window.addEventListener('focus', function () { refresh(true); });
    }
  }

  window.HYT_HEALTH_REPORT = { refresh: refresh, start: start, stop: function () { if (timer) clearInterval(timer); timer = null; } };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
