/* The data pipeline, in the admin console.
 *
 * Everything this panel shows comes from one of two places, and it says which:
 *
 *   - GET /admin/pipeline, when a server is answering. That read parses
 *     .github/workflows/daily-catalog-sync.yml for the stage list and reads each stage's own
 *     artefact for the counts. It is the live picture of the checkout the server runs from.
 *   - frontend/data/run-report.json, when there is no server (the static preview). That is the
 *     record the last `npm run report` wrote, and the panel stamps it with the time it was written
 *     so nobody reads it as the live state.
 *
 * The Verify now button runs the two stages that are checks rather than writers. It needs the
 * server, because it starts the repository's own scripts; without one the button is disabled and
 * says so. Nothing here invents a green: a stage with no record says "no record", and a check that
 * has not been run says it has not been run.
 */
(function () {
  'use strict';

  var ROOT = null;          // the stages host
  var PROV = null;          // the provenance host
  var VERIFY_OUT = null;    // the verify result host
  var STATE = null;         // the last record read, live or shipped
  var LIVE = false;         // did a server answer this page?

  function cfg() { return window.HYT_API_CONFIG || {}; }
  function base() { return cfg().baseUrl ? String(cfg().baseUrl).replace(/\/+$/, '') : ''; }
  function token() {
    try { return sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token') || ''; } catch (e) { return ''; }
  }

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function num(v) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number' && isFinite(v)) return v.toLocaleString('en-US');
    return String(v);
  }

  function when(iso) {
    if (!iso) return '';
    var text = String(iso);
    // a date with no clock time is shown as a date: pretending it has a time would be inventing one
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      var d0 = new Date(text + 'T00:00:00Z');
      return isNaN(d0.getTime()) ? text : d0.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) + ' (date only)';
    }
    var d = new Date(text);
    if (isNaN(d.getTime())) return text;
    var stamp = d.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    var mins = Math.round((Date.now() - d.getTime()) / 60000);
    var rel;
    if (mins < 1) rel = 'just now';
    else if (mins < 60) rel = mins + (mins === 1 ? ' minute ago' : ' minutes ago');
    else if (mins < 1440) { var h = Math.round(mins / 60); rel = h + (h === 1 ? ' hour ago' : ' hours ago'); }
    else { var days = Math.round(mins / 1440); rel = days + (days === 1 ? ' day ago' : ' days ago'); }
    return stamp + ' · ' + rel;
  }

  function clock(iso) {
    var d = new Date(iso);
    return isNaN(d.getTime()) ? String(iso || '') : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  var TONE = {
    pass: { label: 'PASS', color: '#0E9F6E' },
    warn: { label: 'WARN', color: '#B54708' },
    fail: { label: 'FAIL', color: '#B42318' },
    none: { label: 'NO RECORD', color: '#6B7280' },
    unknown: { label: 'NOT READ', color: '#6B7280' }
  };

  function pill(state) {
    var tone = TONE[state] || TONE.unknown;
    return '<span class="hyt-pl-pill" style="color:' + tone.color + ';border-color:' + tone.color + '">' + esc(tone.label) + '</span>';
  }

  function countsCell(stage) {
    if (!stage.counts || !stage.counts.length) {
      return '<span class="text-muted">nothing recorded</span>';
    }
    var parts = stage.counts.map(function (row) {
      return '<span class="hyt-pl-count"><b>' + esc(num(row.value)) + '</b> ' + esc(row.label) + '</span>';
    });
    return '<div class="hyt-pl-counts">' + parts.join('') + '</div>' +
      (stage.countsFrom ? '<div class="hyt-pl-from">read from <code>' + esc(stage.countsFrom) + '</code></div>' : '');
  }

  function fileCell(stage) {
    var path = String(stage.file || '');
    if (!path) return '<span class="text-muted">no file recorded</span>';
    var missing = stage.fileExists === false;
    var label = '<code>' + esc(path) + '</code>' + (missing ? ' <span class="hyt-pl-missing">not in this checkout</span>' : '');
    if (!LIVE || missing) return label;
    return '<button type="button" class="hyt-pl-link" data-source="' + esc(path) + '">' + label + '</button>' +
      '<div class="hyt-pl-source" hidden></div>';
  }

  function stageRow(stage) {
    return '<tr>' +
      '<td class="hyt-pl-num" data-label="#">' + esc(stage.number) + '</td>' +
      '<td data-label="Stage"><div class="hyt-pl-name">' + esc(stage.name) + '</div>' +
        '<div class="hyt-pl-what">' + esc(stage.what) + '</div>' +
        (stage.command ? '<div class="hyt-pl-cmd"><code>' + esc(stage.command) + '</code></div>' : '') +
        (stage.condition ? '<div class="hyt-pl-from">runs only when: <code>' + esc(stage.condition) + '</code></div>' : '') +
      '</td>' +
      '<td data-label="File that performs it">' + fileCell(stage) + '</td>' +
      '<td data-label="Last ran">' + (stage.lastRanAt
        ? '<div>' + esc(when(stage.lastRanAt)) + '</div><div class="hyt-pl-from">' + esc(stage.lastRanFrom || '') + '</div>'
        : '<span class="text-muted">no record of a run</span>')
        + (stage.lastWrittenAt
          ? '<div class="hyt-pl-from" title="The newest write time among the files this stage produces. A file timestamp shows the stage ran; it does not show the stage passed.">files last written ' + esc(when(stage.lastWrittenAt)) + '</div>'
          : '') + '</td>' +
      '<td data-label="What it produced">' + countsCell(stage) + '</td>' +
      '<td data-label="Verdict">' + pill(stage.verdict && stage.verdict.state) +
        (stage.verdict && stage.verdict.note ? '<div class="hyt-pl-note">' + esc(stage.verdict.note) + '</div>' : '') + '</td>' +
      '</tr>';
  }

  function provenanceRow(row) {
    var size = row.rows === null || row.rows === undefined ? '<span class="text-muted">—</span>'
      : '<b>' + esc(num(row.rows)) + '</b>' + (row.detail ? '<div class="hyt-pl-from">' + esc(row.detail) + '</div>' : '');
    return '<tr>' +
      '<td data-label="Shipped file"><code>' + esc(row.file) + '</code></td>' +
      '<td data-label="Size">' + size + '</td>' +
      '<td data-label="Written by">' + (row.declared ? esc(row.writer) : '<span class="hyt-pl-missing">' + esc(row.writer) + '</span>') + '</td>' +
      '<td class="hyt-pl-from" data-label="Built from">' + esc(row.from) + '</td>' +
      '</tr>';
  }

  function tiles(summary) {
    if (!summary) return '';
    var cells = [
      [summary.stages, 'stages in the workflow'],
      [summary.withARecord, 'with a record of when they ran'],
      [summary.withoutARecord, 'that leave no record of a run'],
      [summary.files, 'shipped data files'],
      [summary.filesWithoutAProducer, 'files with no declared producer']
    ];
    return '<div class="hyt-pl-tiles">' + cells.map(function (cell) {
      return '<div class="hyt-pl-tile"><b>' + esc(num(cell[0])) + '</b><span>' + esc(cell[1]) + '</span></div>';
    }).join('') + '</div>';
  }

  function paint(state) {
    if (!ROOT) return;
    STATE = state;
    var sourceLine;
    if (state.source === 'live') {
      sourceLine = '<div class="hyt-pl-stamp is-live">Read from the server at ' + esc(when(state.readAt)) +
        ' · workflow <code>' + esc(state.workflow && state.workflow.file) + '</code>' +
        (state.workflow && state.workflow.found ? ' · ' + esc(state.workflow.steps) + ' step(s) in it' : ' · <span class="hyt-pl-missing">not found in this checkout</span>') +
        '</div>';
    } else {
      sourceLine = '<div class="hyt-pl-stamp is-shipped">No server answered, so this is the record the last report run wrote: ' +
        esc(when(state.readAt)) + '. It describes the pipeline as it stood then, not as it stands now. Start the local server ' +
        '(<code>npm start</code>) to read the live state and to run the checks.</div>';
    }

    var stages = Array.isArray(state.stages) ? state.stages : [];
    var provenance = Array.isArray(state.provenance) ? state.provenance : [];

    var notes = (Array.isArray(state.notes) ? state.notes : []).map(function (note) {
      return '<div class="hyt-pl-stamp is-shipped">' + esc(note) + '</div>';
    }).join('');

    ROOT.innerHTML = sourceLine + notes + tiles(state.summary) +
      (stages.length
        ? '<div class="table-responsive" style="overflow:auto;max-height:none;"><table class="data-table hyt-pl-table">' +
            '<thead><tr><th>#</th><th>Stage</th><th>File that performs it</th><th>Last ran</th><th>What it produced</th><th>Verdict</th></tr></thead>' +
            '<tbody>' + stages.map(stageRow).join('') + '</tbody></table></div>'
        : '<p class="text-muted">The stage list could not be read, so nothing is listed. ' +
          'It is parsed from <code>' + esc((state.workflow && state.workflow.file) || '.github/workflows/daily-catalog-sync.yml') + '</code>, ' +
          'which this build does not carry.</p>');

    if (PROV) {
      PROV.innerHTML = (provenance.length
        ? '<div class="table-responsive" style="overflow:auto;max-height:none;"><table class="data-table hyt-pl-table">' +
            '<thead><tr><th>Shipped file</th><th>Size</th><th>Written by</th><th>Built from</th></tr></thead>' +
            '<tbody>' + provenance.map(provenanceRow).join('') + '</tbody></table></div>'
        : '<p class="text-muted">No shipped data file was found, so there is nothing to attribute.</p>') +
        '<p class="text-muted" style="margin:.75rem 0 0;font-size:.84rem;">A file whose writer is named as ' +
        '<em>no producer recorded</em> is a file in <code>frontend/data</code> that this table has no writer for. ' +
        'It is listed rather than hidden: a file that arrives without a producer is a question, not a zero.</p>';
    }
    wireSources();
  }

  function wireSources() {
    if (!ROOT) return;
    Array.prototype.forEach.call(ROOT.querySelectorAll('[data-source]'), function (btn) {
      btn.addEventListener('click', function () {
        var box = btn.parentNode.querySelector('.hyt-pl-source');
        if (!box) return;
        if (!box.hidden) { box.hidden = true; return; }
        box.hidden = false;
        box.textContent = 'Reading ' + btn.getAttribute('data-source') + '…';
        fetch(base() + '/admin/pipeline/source?path=' + encodeURIComponent(btn.getAttribute('data-source')), {
          headers: { Accept: 'application/json', Authorization: 'Bearer ' + token() }, credentials: 'omit'
        }).then(function (r) {
          if (!r.ok) throw new Error('the server answered ' + r.status);
          return r.json();
        }).then(function (j) {
          box.textContent = String((j && j.text) || '');
        }).catch(function (err) {
          box.textContent = 'The source could not be read: ' + (err && err.message ? err.message : 'no answer') + '.';
        });
      });
    });
  }

  function paintVerify(html, tone) {
    if (!VERIFY_OUT) return;
    VERIFY_OUT.innerHTML = '<div class="hyt-pl-verify-line' + (tone ? ' is-' + tone : '') + '">' + html + '</div>';
  }

  function renderVerify(result) {
    if (!VERIFY_OUT) return;
    var checks = (result && result.checks) || [];
    var head = '<div class="hyt-pl-verify-line ' + (result && result.ok ? 'is-pass' : 'is-fail') + '">' +
      '<b>' + (result && result.ok ? 'Every check passed' : 'At least one check failed') + '</b> · run at ' + esc(when(result && result.ranAt)) +
      '</div>';
    var body = checks.map(function (check) {
      var output = [];
      if (check.stdout) output.push(check.stdout);
      if (check.stderr) output.push(check.stderr);
      return '<div class="hyt-pl-check">' +
        '<div class="hyt-pl-check-head">' + pill(check.ok ? 'pass' : 'fail') +
          ' <b>' + esc(check.label) + '</b> <code>' + esc(check.file) + '</code>' +
          '<span class="hyt-pl-from">exit ' + esc(check.code === null ? 'n/a' : check.code) +
          (check.durationMs !== undefined ? ' · ' + esc(Math.round(check.durationMs / 100) / 10) + 's' : '') + '</span>' +
        '</div>' +
        (output.length
          ? '<pre class="hyt-pl-pre">' + esc(output.join('\n').trim()) + '</pre>'
          : '<div class="hyt-pl-from">the check printed nothing</div>') +
        '</div>';
    }).join('');
    VERIFY_OUT.innerHTML = head + body + (result && result.note ? '<div class="hyt-pl-from">' + esc(result.note) + '</div>' : '');
  }

  function readShipped() {
    return fetch('../data/run-report.json', { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('run-report.json answered ' + r.status);
        return r.json();
      })
      .then(function (doc) {
        var record = doc && doc.pipeline;
        if (!record || !Array.isArray(record.stages)) {
          throw new Error('the shipped run-report.json carries no pipeline record (it was written before this console read one)');
        }
        return {
          source: 'shipped',
          readAt: record.readAt || doc.generatedAt,
          workflow: record.workflow,
          stages: record.stages,
          provenance: record.provenance,
          summary: record.summary,
          notes: record.notes
        };
      });
  }

  function readLive() {
    if (!base() || !token()) return Promise.reject(new Error('no server session'));
    return fetch(base() + '/admin/pipeline', {
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + token() }, credentials: 'omit'
    }).then(function (r) {
      if (!r.ok) throw new Error('the pipeline endpoint answered ' + r.status);
      return r.json();
    });
  }

  function load() {
    var read = document.getElementById('admin-pipeline-read');
    if (read) read.textContent = 'reading…';
    return readLive().then(function (state) {
      LIVE = true;
      paint(state);
      if (read) read.textContent = 'live · ' + clock(state.readAt);
    }).catch(function () {
      LIVE = false;
      return readShipped().then(function (state) {
        paint(state);
        if (read) read.textContent = 'shipped record · ' + clock(state.readAt);
      }).catch(function (err) {
        if (read) read.textContent = 'not read';
        if (ROOT) {
          ROOT.innerHTML = '<div class="hyt-pl-stamp is-shipped"><b>The pipeline record could not be read.</b> ' +
            esc(err && err.message ? err.message : 'no answer') + '. Nothing is shown rather than a stage list this page made up.</div>';
        }
      });
    });
  }

  function verify() {
    var btn = document.getElementById('admin-pipeline-verify');
    if (!btn) return;
    if (!LIVE) {
      paintVerify('The checks need the local server, because they run the repository\'s own scripts against the files in the checkout. This page has no server, so nothing was run and nothing is claimed.', 'warn');
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Running…';
    paintVerify('Running the counts check and the floor check against the files in this checkout…');
    fetch(base() + '/admin/pipeline/verify', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
      credentials: 'omit',
      body: '{}'
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && (j.error || j.message)) || ('the verify endpoint answered ' + r.status));
        return j;
      });
    }).then(renderVerify).catch(function (err) {
      paintVerify('The checks could not be run: ' + esc(err && err.message ? err.message : 'no answer') + '. Nothing is claimed.', 'fail');
    }).then(function () {
      btn.disabled = false;
      btn.textContent = 'Verify now';
    });
  }

  function boot() {
    ROOT = document.getElementById('admin-pipeline-stages');
    PROV = document.getElementById('admin-pipeline-provenance');
    VERIFY_OUT = document.getElementById('admin-pipeline-verify-out');
    if (!ROOT) return;

    var verifyBtn = document.getElementById('admin-pipeline-verify');
    if (verifyBtn) {
      // The button is disabled until a read says a server answered, so it can never look like it
      // ran something it did not.
      verifyBtn.disabled = true;
      verifyBtn.addEventListener('click', verify);
    }
    var reload = document.getElementById('admin-pipeline-reload');
    if (reload) reload.addEventListener('click', function () { load(); });

    paintVerify('Not run in this page yet. The two checks run on the server, against the files in this checkout.');
    load().then(function () {
      if (!verifyBtn) return;
      verifyBtn.disabled = !LIVE;
      if (!LIVE) {
        verifyBtn.title = 'The checks need the local server (npm start).';
        paintVerify('The checks need the local server, because they run the repository\'s own scripts against the files in the checkout. This page has no server, so the button is disabled rather than pretending.', 'warn');
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
