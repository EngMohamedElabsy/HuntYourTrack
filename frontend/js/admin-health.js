/* Ingestion sync health, straight from the server.
 *
 * GET  {base}/admin/sync/latest   -> lastRun, newSinceLastSync, staleNow, failedSources
 * POST {base}/admin/sync          -> queue a run, then this block reloads
 *
 * Every figure on this block is the server's. If the endpoint does not answer, the
 * block says that in plain words; it never shows a zero standing in for an unknown.
 */
(function () {
  'use strict';

  var cfg = window.HYT_API_CONFIG || {};
  var ROOT = null;

  /* The sync endpoints live on the same origin as the site whenever a backend is serving it,
     so a relative baseUrl is usable even when the catalogue itself is read from the bundled
     dataset (useServer false). If nothing answers, the block says so instead of a zero. */
  function base() { return cfg.baseUrl ? String(cfg.baseUrl).replace(/\/+$/, '') : ''; }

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

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  function figure(value, label) {
    var shown = value === null || value === undefined ? '—' : Number(value).toLocaleString();
    return '<div class="hyt-sync-figure"><b>' + shown + '</b><span>' + esc(label) + '</span></div>';
  }

  function whenText(iso) {
    if (!iso) return 'never';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var stamp = d.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    var diff = Date.now() - d.getTime();
    var mins = Math.round(diff / 60000);
    var rel;
    if (mins < 1) rel = 'just now';
    else if (mins < 60) rel = mins + (mins === 1 ? ' minute ago' : ' minutes ago');
    else if (mins < 1440) { var h = Math.round(mins / 60); rel = h + (h === 1 ? ' hour ago' : ' hours ago'); }
    else { var days = Math.round(mins / 1440); rel = days + (days === 1 ? ' day ago' : ' days ago'); }
    return stamp + ' · ' + rel;
  }

  function card(title, body, extra) {
    return '<div class="hyt-sync-card' + (extra || '') + '"><div class="hyt-sync-card-title">' + esc(title) + '</div>' + body + '</div>';
  }

  function paintMessage(html, tone) {
    if (!ROOT) return;
    ROOT.innerHTML = '<div class="hyt-sync-msg ' + (tone || '') + '">' + html + '</div>';
  }

  function paint(d) {
    if (!ROOT) return;
    var last = d.lastRun || d.last_run || null;
    var fresh = d.newSinceLastSync || d.new_since_last_sync || {};
    var stale = d.staleNow || d.stale_now || {};
    var failed = d.failedSources || d.failed_sources || [];
    var sources = (last && (last.sources || last.sourceRuns)) || [];

    if (!last) {
      paintMessage('No sync run has been recorded yet. Run one below and this block will show what it did.', 'is-warn');
      return;
    }

    var head = '<div class="hyt-sync-head">'
      + '<div><div class="hyt-sync-card-title">Last sync</div><div class="hyt-sync-stamp">' + esc(whenText(last.finishedAt || last.finished_at)) + '</div>'
      + '<div class="hyt-sync-sub">' + (num(last.durationMs) !== null ? 'Ran in ' + (Number(last.durationMs) / 1000).toFixed(1) + 's' : 'Duration not reported') + '</div></div>'
      + '</div>';

    var counts = '<div class="hyt-sync-figures">'
      + figure(num(last.added), 'added')
      + figure(num(last.updated), 'updated')
      + figure(num(last.staled), 'staled')
      + figure(num(last.unchanged), 'unchanged')
      + figure(num(last.errors), 'errors')
      + '</div>';

    var freshBody = '<div class="hyt-sync-figures">'
      + figure(num(fresh.courses), 'courses')
      + figure(num(fresh.internships), 'internships')
      + figure(num(fresh.jobs), 'jobs')
      + '</div>';

    var staleBody = '<div class="hyt-sync-figures">'
      + figure(num(stale.courses), 'courses')
      + figure(num(stale.internships), 'internships')
      + figure(num(stale.jobs), 'jobs')
      + '</div>';

    var alert = '';
    if (failed.length) {
      alert = '<div class="hyt-sync-alert" role="alert"><b>' + failed.length + (failed.length === 1 ? ' source failed' : ' sources failed') + '</b>'
        + '<span>' + esc(failed.map(function (f) { return typeof f === 'string' ? f : (f.source || f.name || 'unknown source'); }).join(', ')) + '</span></div>';
    }

    var rows = sources.map(function (s) {
      var err = s.errors || s.error;
      var hasErr = (typeof err === 'number' ? err > 0 : !!err);
      var errText = (typeof err === 'string') ? err : (s.errorMessage || s.error_message || '');
      return '<tr' + (hasErr ? ' class="is-failed"' : '') + '>'
        + '<td class="hyt-sync-src">' + esc(s.source || s.name || 'source')
        + (hasErr ? '<span class="hyt-sync-err">' + esc(errText || 'failed') + '</span>' : '') + '</td>'
        + '<td class="text-muted">' + esc(s.table || '—') + '</td>'
        + '<td>' + (num(s.added) === null ? '—' : Number(s.added).toLocaleString()) + '</td>'
        + '<td>' + (num(s.updated) === null ? '—' : Number(s.updated).toLocaleString()) + '</td>'
        + '<td>' + (num(s.staled) === null ? '—' : Number(s.staled).toLocaleString()) + '</td>'
        + '<td>' + (num(s.unchanged) === null ? '—' : Number(s.unchanged).toLocaleString()) + '</td>'
        + '<td>' + (hasErr ? '<span class="hyt-sync-dot" aria-label="failed"></span>' : '<span class="text-muted">ok</span>') + '</td>'
        + '</tr>';
    }).join('');

    var cards = sources.map(function (s) {
      var err = s.errors || s.error;
      var hasErr = (typeof err === 'number' ? err > 0 : !!err);
      var errText = (typeof err === 'string') ? err : (s.errorMessage || s.error_message || '');
      var cell = function (label, v) {
        return '<div class="hyt-sync-cell"><span>' + label + '</span><b>' + (num(v) === null ? '—' : Number(v).toLocaleString()) + '</b></div>';
      };
      return '<div class="hyt-sync-src-card' + (hasErr ? ' is-failed' : '') + '">'
        + '<div class="hyt-sync-src-head"><b>' + esc(s.source || s.name || 'source') + '</b><span>' + esc(s.table || '—') + '</span></div>'
        + (hasErr ? '<div class="hyt-sync-src-err">' + esc(errText || 'failed') + '</div>' : '')
        + '<div class="hyt-sync-cells">' + cell('Added', s.added) + cell('Updated', s.updated) + cell('Staled', s.staled) + cell('Unchanged', s.unchanged) + '</div>'
        + '</div>';
    }).join('');

    var table = sources.length
      ? '<div class="hyt-table-wrap hyt-sync-table-wrap"><table class="hyt-table hyt-sync-table"><thead><tr><th>Source</th><th>Table</th><th>Added</th><th>Updated</th><th>Staled</th><th>Unchanged</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        + '<div class="hyt-sync-cards">' + cards + '</div>'
      : '<p class="text-muted" style="margin:.4rem 0 0;font-size:.84rem;">The run did not report per-source detail.</p>';

    ROOT.innerHTML = alert
      + '<div class="hyt-sync-grid">'
      + card('', head + counts)
      + card('New since last sync', freshBody)
      + card('Stale right now', staleBody)
      + '</div>'
      + card('Sources in the last run', table);
  }

  function setBusy(on) {
    var btn = document.getElementById('admin-run-sync-btn');
    if (!btn) return;
    btn.disabled = !!on;
    btn.textContent = on ? 'Syncing…' : 'Sync now';
  }

  function refresh() {
    ROOT = document.getElementById('admin-sync-health');
    if (!ROOT) return Promise.resolve();
    if (!base()) { paintMessage('No API is configured, so there is no sync to report.', 'is-warn'); return Promise.resolve(); }
    var t = token();
    if (!t) { paintMessage('Sign in as an admin to read the sync log.', 'is-warn'); return Promise.resolve(); }
    return fetch(base() + '/admin/sync/latest', { headers: { Authorization: 'Bearer ' + t }, credentials: 'omit' })
      .then(function (r) {
        if (r.status === 401 || r.status === 403) throw new Error('This account is not allowed to read the sync log.');
        if (!r.ok) throw new Error('The sync endpoint answered ' + r.status + '.');
        return r.json();
      })
      .then(function (j) { paint(j && (j.data || j)); })
      .catch(function (err) {
        paintMessage('<b>The sync endpoint did not answer.</b><span>' + esc(err && err.message ? err.message : 'Network error') + '</span><span>Nothing is shown rather than a zero standing in for an unknown.</span>', 'is-bad');
      });
  }

  /* A run is watched, not waited on: while it runs the block says what the sync is reading,
     how many sources are done and how many rows have landed, twice a second. */
  var watching = false, watchTimer = null;

  function progressBox() {
    var box = document.getElementById('hyt-sync-progress');
    if (box) return box;
    if (!ROOT) return null;
    box = document.createElement('div');
    box.id = 'hyt-sync-progress';
    box.className = 'hyt-sync-progress';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    ROOT.insertBefore(box, ROOT.firstChild);
    return box;
  }

  function paintProgress(st) {
    var box = progressBox();
    if (!box) return;
    var done = num(st.sourcesDone), total = num(st.sourcesTotal);
    var added = num(st.added) || 0, updated = num(st.updated) || 0, staled = num(st.staled) || 0;
    var failed = num(st.errors) || (st.failedSources && st.failedSources.length) || 0;
    var current = st.currentSource || st.source || '';
    var pct = (done !== null && total) ? Math.max(0, Math.min(100, Math.round(done / total * 100))) : null;
    var line;
    if (st.active === false) {
      var dur = num(st.durationMs);
      line = 'Finished: ' + added.toLocaleString() + ' added, ' + updated.toLocaleString() + ' updated, ' +
        staled.toLocaleString() + ' staled, ' + (failed ? failed + ' source' + (failed === 1 ? '' : 's') + ' failed' : 'no source failed') +
        (dur !== null ? ' · ran in ' + (dur / 1000).toFixed(1) + 's' : '');
    } else {
      line = (current ? 'Reading ' + esc(current) : 'Working') +
        (done !== null && total ? '… ' + done + ' of ' + total + ' sources' : '') +
        ', ' + added.toLocaleString() + ' added';
    }
    box.innerHTML = '<div class="hyt-sync-progress-line">' + line + '</div>' +
      (pct !== null && st.active !== false ? '<div class="hyt-sync-bar"><span style="width:' + pct + '%"></span></div>' : '');
    box.classList.toggle('is-done', st.active === false);
  }

  function stopWatch() {
    watching = false;
    if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
  }

  function watchRun() {
    if (watching) return;
    watching = true;
    var started = Date.now(), misses = 0;
    function tick() {
      if (!watching) return;
      fetch(base() + '/admin/sync/status', { headers: { Authorization: 'Bearer ' + token() }, credentials: 'omit' })
        .then(function (r) { if (!r.ok) throw new Error(String(r.status)); misses = 0; return r.json(); })
        .then(function (j) {
          var st = (j && (j.data || j)) || {};
          paintProgress(st);
          if (st.active === false) {
            stopWatch(); setBusy(false);
            // the finished line is the thing he reads out loud: paint it again after the log
            // repaints, because that repaint replaces the block the line was drawn in
            setTimeout(function () {
              Promise.resolve(refresh()).then(function () { paintProgress(st); });
            }, 900);
            return;
          }
          if (Date.now() - started > 5 * 60 * 1000) { stopWatch(); setBusy(false); return; }
          watchTimer = setTimeout(tick, 500);
        })
        .catch(function () {
          // never a spinner forever: after three misses say so plainly and fall back to the log
          misses += 1;
          if (misses >= 3) {
            stopWatch(); setBusy(false);
            paintMessage('<b>The progress endpoint did not answer.</b><span>The run may still be going; this page cannot see it.</span><span>Reload to read the last recorded run.</span>', 'is-warn');
            return;
          }
          watchTimer = setTimeout(tick, 800);
        });
    }
    tick();
  }

  function runNow() {
    ROOT = document.getElementById('admin-sync-health');
    if (!base() || !token()) { refresh(); return; }
    if (watching) return;
    setBusy(true);
    var box = progressBox();
    if (box) box.innerHTML = '<div class="hyt-sync-progress-line">Starting the sync…</div>';
    fetch(base() + '/admin/sync', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, credentials: 'omit', body: '{}' })
      .then(function (r) {
        if (r.status === 409) return { alreadyRunning: true };
        if (!r.ok) throw new Error('The sync endpoint answered ' + r.status + '.');
        return r.json().catch(function () { return {}; });
      })
      .then(function (j) {
        var d = (j && (j.data || j)) || {};
        if (d.alreadyRunning || d.active === true) {
          var b2 = progressBox();
          if (b2) b2.innerHTML = '<div class="hyt-sync-progress-line">A sync is already running, so this page is watching that one.</div>';
        }
        watchRun();
      })
      .catch(function (err) {
        stopWatch(); setBusy(false);
        paintMessage('<b>Sync did not start.</b><span>' + esc(err && err.message ? err.message : 'Network error') + '</span>', 'is-bad');
      });
  }

  window.HYT_SYNC_HEALTH = { refresh: refresh, runNow: runNow };

  function boot() {
    ROOT = document.getElementById('admin-sync-health');
    if (!ROOT) return;
    var btn = document.getElementById('admin-run-sync-btn');
    if (btn) btn.addEventListener('click', function () { runNow(); });
    refresh();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 700); });
  else setTimeout(boot, 700);
})();
