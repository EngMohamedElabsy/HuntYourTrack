/* The Data pipeline section.
 *
 * The pipeline is shown as numbered steps, in the order the workflow runs them, with a strip at the
 * top that says where each one stands. Each step has its own panel: what it does, the numbers it
 * produced (read from the file that step wrote), the stages that belong to it, and its log.
 *
 * Two runners, independent of each other:
 *   - local: the server runs that step's own commands in this checkout and streams what they print;
 *   - GitHub: the page reads the workflow's runs, jobs and logs back from the API.
 * Neither needs the other, and on the static preview both say what is missing instead of pretending.
 *
 * Every number on this page comes from a file the pipeline wrote. Nothing is typed in here.
 */
(function () {
  'use strict';

  var root = document.getElementById('admin-pipeline-root');
  if (!root) return;

  var STATE = null;
  var SOURCE = 'shipped';
  var ACTIVE = null;
  var RUNS = {};
  var POLL = {};
  var GH = null;
  var VERIFY = null;
  var GUARDS = null;
  var CONNECTIONS = null;

  /* ------------------------------------------------------------------ helpers */

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function num(value) {
    var n = Number(value);
    return isFinite(n) ? n.toLocaleString() : '—';
  }
  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var mins = Math.round((Date.now() - d.getTime()) / 60000);
    var ago = mins < 1 ? 'just now' : mins < 60 ? mins + (mins === 1 ? ' minute ago' : ' minutes ago')
      : mins < 1440 ? Math.round(mins / 60) + (Math.round(mins / 60) === 1 ? ' hour ago' : ' hours ago')
      : Math.round(mins / 1440) + (Math.round(mins / 1440) === 1 ? ' day ago' : ' days ago');
    return d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' · ' + ago;
  }
  function clock(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  function apiBase() { return String((window.HYT_API_CONFIG && window.HYT_API_CONFIG.baseUrl) || '').replace(/\/+$/, ''); }
  function token() {
    try { return (localStorage.getItem('hyt_token') || sessionStorage.getItem('hyt_token') || '').replace(/^"|"$/g, ''); } catch (e) { return ''; }
  }
  function isLive() { return Boolean(apiBase() && token()); }
  function authHeaders() { return { Authorization: 'Bearer ' + token() }; }

  var PILL = {
    passed: ['is-ok', 'PASSED'],
    warned: ['is-warn', 'WARNING'],
    failed: ['is-bad', 'FAILED'],
    'ran, no verdict': ['is-none', 'RAN, NO VERDICT'],
    'no record': ['is-none', 'NO RECORD'],
    none: ['is-none', 'NO RECORD'],
    pass: ['is-ok', 'PASS'],
    warn: ['is-warn', 'WARN'],
    fail: ['is-bad', 'FAIL'],
    unknown: ['is-none', 'NOT READ'],
  };
  function pill(state) {
    var pair = PILL[state] || PILL.none;
    return '<span class="hyt-pl-pill ' + pair[0] + '">' + pair[1] + '</span>';
  }

  /* ------------------------------------------------------------------ source viewer */

  function openSource(file, host) {
    if (!isLive()) {
      host.innerHTML = '<div class="hyt-pl-source">The source viewer needs the local server. On this preview the file is <code>' + esc(file) + '</code> in the checkout.</div>';
      return;
    }
    host.innerHTML = '<div class="hyt-pl-source">Reading ' + esc(file) + '…</div>';
    fetch(apiBase() + '/admin/pipeline/source?path=' + encodeURIComponent(file), { headers: authHeaders() })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (out) {
        if (!out.ok) { host.innerHTML = '<div class="hyt-pl-source">' + esc((out.j && out.j.message) || 'That file could not be read.') + '</div>'; return; }
        host.innerHTML = '<div class="hyt-pl-source">' + esc(out.j.content || '') + '</div>';
      })
      .catch(function (e) { host.innerHTML = '<div class="hyt-pl-source">' + esc(e.message) + '</div>'; });
  }

  /* ------------------------------------------------------------------ the walk */

  /* The whole pipeline, watched from one place.
   *
   * The steps run on the server, in the order the page numbers them, one after another. This page
   * only reads the run: the step name over the bar comes from the run's own currentStepId, and the
   * bar is filled from commands that have finished, never from a clock. A bar that guessed at time
   * would lie on a slow night; a bar that hid itself while stopping would hide the one thing a
   * person watching it wants to see.
   */
  var WALK = null;

  function walkRun() { return WALK && WALK.run ? WALK.run : null; }
  function walkLive(run) { return Boolean(run) && (run.state === 'running' || run.state === 'waiting-review'); }

  function walkTotals(run) {
    var out = { commands: 0, done: 0, stages: 0 };
    run.steps.forEach(function (s) {
      out.commands += s.commandCount || 0;
      out.stages += s.stageCount || 0;
      out.done += s.commandsRun || 0;
    });
    return out;
  }

  function seconds(iso) {
    if (!iso) return 0;
    var t = new Date(iso).getTime();
    return isNaN(t) ? 0 : Math.max(0, Math.round((Date.now() - t) / 1000));
  }

  function walkWhere(run) {
    var i = run.steps.findIndex(function (s) { return s.id === run.currentStepId; });
    if (i < 0) i = run.steps.filter(function (s) { return s.state === 'passed' || s.state === 'skipped'; }).length;
    return { index: Math.min(i, run.steps.length - 1), step: run.steps[Math.min(i, run.steps.length - 1)] };
  }

  /* What the upload will write, read from the steps that already ran. The review is a decision
     about these rows, so they are on the panel beside the button that makes it. */
  function reviewRows() {
    var rows = [];
    (STATE.steps || []).forEach(function (s) {
      if (s.id !== 'came-back' && s.id !== 'database') return;
      (s.figures || []).forEach(function (f) {
        if (typeof f.value === 'number') rows.push({ name: f.label, detail: (s.short || s.title) + ' · ' + num(f.value) });
      });
    });
    return rows.slice(0, 10);
  }

  function walkBar() {
    var run = walkRun();
    var live = isLive();
    var startBtn = '<button type="button" class="btn btn-primary btn-sm" id="admin-pl-walk-start"' + (live && !walkLive(run) ? '' : ' disabled') + '>Run the pipeline</button>';
    var stopBtn = walkLive(run) ? '<button type="button" class="btn btn-secondary btn-sm" id="admin-pl-walk-stop"' + (run.stopRequested ? ' disabled' : '') + '>' + (run.stopRequested ? 'Stopping…' : 'Stop') + '</button>' : '';
    var head = '<div class="hyt-pl-walkhead"><div><strong>The pipeline, end to end</strong>' +
      '<div class="hyt-pl-why">Every step in the order it is numbered, one after another, with no press between them. The database step waits for one decision: the review of the result table.</div></div>' +
      '<span class="hyt-pl-walkbtns">' + startBtn + stopBtn + '</span></div>';

    if (!live) {
      return '<div class="hyt-pl-walk">' + head + '<p class="text-muted" style="margin:.4rem 0 0;font-size:.82rem;">The local runner needs an account: it runs these commands on this machine.</p></div>';
    }
    if (!run) return '<div class="hyt-pl-walk">' + head + '</div>';

    var t = walkTotals(run);
    var pct = t.commands ? Math.round((t.done * 100) / t.commands) : 0;
    var where = walkWhere(run);
    var stateWord = { running: 'running', 'waiting-review': 'waiting for the review', passed: 'finished', failed: 'stopped on a failure', stopped: 'stopped' }[run.state] || run.state;
    var name = where.step ? 'Step ' + where.step.number + ' of ' + run.steps.length + ' · ' + where.step.title : 'Step 0 of ' + run.steps.length;

    var now = '';
    if (run.state === 'running') {
      now = '<div class="hyt-pl-walkline"><span class="hyt-pl-walkstep">' + esc(name) + '</span>' +
        '<span class="text-muted">' + esc(run.currentCommand || 'starting the next command') +
        (run.currentCommandStartedAt ? ' · ' + seconds(run.currentCommandStartedAt) + 's' : '') +
        (where.step && where.step.budgetMs ? ' · budget ' + Math.round(where.step.budgetMs / 60000) + ' min' : '') + '</span></div>' +
        '<div class="hyt-pl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + t.commands + '" aria-valuenow="' + t.done + '" aria-label="commands finished in this run"><div class="hyt-pl-bar-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="hyt-pl-barcap"><span>' + t.done + ' of ' + t.commands + ' commands finished · ' + where.step.stageCount + ' stages in this step</span><span>' + esc(stateWord) + '</span></div>';
    } else if (run.state === 'waiting-review') {
      now = '<div class="hyt-pl-walkline"><span class="hyt-pl-walkstep">' + esc(name) + '</span><span class="text-muted">nothing is running: the upload waits for one decision</span></div>' +
        '<div class="hyt-pl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + t.commands + '" aria-valuenow="' + t.done + '"><div class="hyt-pl-bar-fill" style="width:' + pct + '%"></div></div>';
    } else {
      var counts = run.steps.reduce(function (acc, s) { acc[s.state] = (acc[s.state] || 0) + 1; return acc; }, {});
      var verdict = run.state === 'passed' ? 'The run finished.' : run.state === 'failed' ? 'The run stopped on a failure.' : 'The run stopped.';
      now = '<div class="hyt-pl-walkline"><span class="hyt-pl-walkstep">' + esc(verdict) + '</span>' +
        '<span class="text-muted">' + esc((counts.passed || 0) + ' passed · ' + (counts.skipped || 0) + ' nothing to run · ' + (counts.failed || 0) + ' failed · ' + (counts.stopped || 0) + ' stopped') + '</span></div>' +
        '<div class="hyt-pl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + t.commands + '" aria-valuenow="' + t.done + '"><div class="hyt-pl-bar-fill' + (run.state === 'failed' ? ' is-bad' : '') + '" style="width:' + pct + '%"></div></div>' +
        '<div class="hyt-pl-barcap"><span>' + t.done + ' of ' + t.commands + ' commands · ' + esc(when(run.finishedAt || run.startedAt)) + '</span><span>' + esc(stateWord) + '</span></div>' +
        (run.stopNote ? '<p class="hyt-pl-stopnote">' + esc(run.stopNote) + '</p>' : '');
    }

    var stopping = run.stopRequested && run.state === 'running'
      ? '<p class="hyt-pl-stopnote">Stopping. <code>' + esc(run.currentCommand || 'the current command') + '</code> is still running, and a command is never killed halfway: the stop is honoured when it exits, before the next one starts. ' + (run.currentCommandStartedAt ? 'It has been running ' + seconds(run.currentCommandStartedAt) + 's.' : '') + '</p>'
      : '';

    var review = run.state === 'waiting-review' ? reviewPanel() : '';
    var boundNote = run.pageBound
      ? '<p class="hyt-pl-bound">The catalogue fetch in this run is bounded to <b>' + esc(String(run.pageBound)) + ' pages</b> by the local runner. The workflow itself runs <code>--max-pages=0</code>, which is unlimited; the bound is here so the walk reaches the steps after the fetch, and the log names every command it changed.</p>'
      : '';
    return '<div class="hyt-pl-walk">' + head + now + stopping + boundNote + review + '</div>';
  }

  /* The review. The rows the upload will write are on the table above this button, and the button
     is the only press: what follows it is the upload itself, in the same run. */
  function reviewPanel() {
    var rows = reviewRows();
    return '<div class="hyt-pl-review">' +
      '<div class="hyt-pl-reviewhead"><strong>Review the result table</strong><span class="text-muted">the rows the upload will write</span></div>' +
      (rows.length
        ? '<ul class="hyt-pl-list">' + rows.map(function (r) {
            return '<li><span>' + esc(r.name) + '</span><span class="text-muted">' + esc(r.detail) + '</span></li>';
          }).join('') + '</ul>'
        : '<p class="text-muted" style="font-size:.82rem;margin:.3rem 0;">The fetch wrote no figures this step can read, so there is no result table to review.</p>') +
      '<button type="button" class="btn btn-primary btn-sm" id="admin-pl-walk-review">Review these rows and upload</button>' +
      '<p class="text-muted" style="margin:.4rem 0 0;font-size:.78rem;">One press. The review is the decision; the upload to the database follows from it, and the run carries on to the last step.</p>' +
      '</div>';
  }

  function paintWalk() {
    var host = document.getElementById('admin-pl-walk');
    if (!host) return;
    host.innerHTML = walkBar();
    bindWalk();
  }

  function bindWalk() {
    var start = document.getElementById('admin-pl-walk-start');
    if (start) start.addEventListener('click', function () { startWalk(false); });
    var stop = document.getElementById('admin-pl-walk-stop');
    if (stop) stop.addEventListener('click', function () { stopWalk(); });
    var review = document.getElementById('admin-pl-walk-review');
    if (review) review.addEventListener('click', function () { sendReview(); });
  }

  function startWalk(reviewed) {
    var btn = document.getElementById('admin-pl-walk-start');
    if (btn) { btn.disabled = true; btn.textContent = 'Starting…'; }
    fetch(apiBase() + '/admin/pipeline/walk', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
      body: JSON.stringify({ reviewed: Boolean(reviewed) }),
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (out) {
        if (!out.ok) throw new Error((out.j && out.j.message) || 'The pipeline did not start.');
        WALK = { run: out.j.run };
        paintWalk();
        pollWalk();
      })
      .catch(function (e) {
        var host = document.getElementById('admin-pl-walk');
        if (host) host.insertAdjacentHTML('beforeend', '<p class="hyt-pl-missing">' + esc(e.message) + '</p>');
        if (btn) { btn.disabled = false; btn.textContent = 'Run the pipeline'; }
      });
  }

  function stopWalk() {
    var run = walkRun();
    if (!run) return;
    fetch(apiBase() + '/admin/pipeline/run/' + encodeURIComponent(run.id) + '/stop', { method: 'POST', headers: authHeaders() })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.run) { WALK.run = j.run; paintWalk(); } })
      .catch(function () { /* the next poll says what happened */ });
  }

  function sendReview() {
    var run = walkRun();
    if (!run) return;
    var btn = document.getElementById('admin-pl-walk-review');
    if (btn) { btn.disabled = true; btn.textContent = 'Uploading…'; }
    fetch(apiBase() + '/admin/pipeline/run/' + encodeURIComponent(run.id) + '/review', { method: 'POST', headers: authHeaders() })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.run) { WALK.run = j.run; paintWalk(); pollWalk(); } })
      .catch(function (e) {
        if (btn) { btn.disabled = false; btn.textContent = 'Review these rows and upload'; }
        console.warn('[admin] the review did not reach the run', e);
      });
  }

  function pollWalk() {
    if (WALK && WALK.timer) clearTimeout(WALK.timer);
    var tick = function () {
      var run = walkRun();
      if (!run) return;
      fetch(apiBase() + '/admin/pipeline/run/' + encodeURIComponent(run.id), { headers: authHeaders() })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j || !j.run) return;
          var was = WALK.run.state;
          var wasStep = WALK.run.currentStepId;
          WALK.run = j.run;
          paintWalk();
          /* The panel follows the run: the step that is running is the one the reader is looking at,
             so it opens as the walk moves and does not need a press. */
          if (j.run.currentStepId && j.run.currentStepId !== ACTIVE && STATE) {
            var known = STATE.steps.filter(function (s) { return s.id === j.run.currentStepId; })[0];
            if (known) select(j.run.currentStepId);
          }
          if (walkLive(j.run)) {
            WALK.timer = setTimeout(tick, 1000);
          } else {
            /* The run is over, so the strip and the stage tables are read again rather than left
               saying what was true before it started. The step the reader is on does not move. */
            fetch(apiBase() + '/admin/pipeline/steps', { headers: authHeaders() })
              .then(function (r) { return r.ok ? r.json() : null; })
              .then(function (j2) {
                if (!j2 || !j2.steps) return;
                STATE = j2; SOURCE = 'live';
                var stripHost = document.getElementById('admin-pl-strip');
                if (stripHost) { stripHost.innerHTML = strip(); bindStrip(); }
                if (typeof paintPanel === 'function') paintPanel();
                paintWalk();
              })
              .catch(function () { if (typeof paintPanel === 'function') paintPanel(); });
          }
          if (was !== j.run.state && j.run.currentStepId) select(j.run.currentStepId);
        })
        .catch(function () { WALK.timer = setTimeout(tick, 2000); });
    };
    WALK.timer = setTimeout(tick, 600);
  }

  /* ------------------------------------------------------------------ pieces */

  function figureTile(f) {
    return '<div class="hyt-pl-figure">' +
      '<div class="hyt-pl-figure-label">' + esc(f.label) + '</div>' +
      '<div class="hyt-pl-figure-value">' + (typeof f.value === 'number' ? num(f.value) : esc(f.value)) + '</div>' +
      (f.note ? '<div class="hyt-pl-figure-note">' + esc(f.note) + '</div>' : '') +
      '</div>';
  }

  function listBlock(list) {
    return '<div class="hyt-pl-listblock">' +
      '<div class="hyt-pl-listtitle">' + esc(list.title) + ' <span class="text-muted">' + list.rows.length + '</span></div>' +
      '<ul class="hyt-pl-list">' + list.rows.slice(0, 40).map(function (r) {
        return '<li><span>' + esc(r.name) + '</span><span class="text-muted">' + esc(r.detail || '') + '</span></li>';
      }).join('') + '</ul>' +
      (list.rows.length > 40 ? '<div class="text-muted" style="font-size:.76rem;">Showing the first 40 of ' + list.rows.length + '.</div>' : '') +
      '</div>';
  }

  function stageRows(step) {
    if (!step.stages.length) {
      return '<p class="text-muted" style="margin:0;font-size:.85rem;">This step reads files rather than running a stage of its own.</p>';
    }
    /* A run in flight has not written its record yet, so every row would read "no record of a run"
       at the exact moment the log beside it is scrolling - the panel contradicting itself. While a
       run is going, the column says so and the table says it will be rewritten when it finishes,
       which is a different word from the one a stage that never ran gets. */
    var inFlight = RUNS[step.id] && RUNS[step.id].state === 'running' ? RUNS[step.id] : null;
    var inFlightNote = inFlight
      ? '<p class="hyt-pl-running" style="margin:0 0 .5rem;font-size:.82rem;">A run started '
        + esc(when(inFlight.startedAt || new Date().toISOString())) + ' is in flight. These rows are the last record read; '
        + 'they are rewritten when it finishes.</p>'
      : '';
    return inFlightNote + '<div class="table-responsive" style="overflow:auto;"><table class="data-table hyt-pl-table">' +
      '<thead><tr><th>#</th><th>Stage</th><th>Last ran</th><th>Verdict</th></tr></thead><tbody>' +
      step.stages.map(function (s) {
        var where = '<details class="hyt-pl-details"><summary>file and command</summary>' +
          '<div class="hyt-pl-cmd"><code>' + esc(s.file) + '</code></div>' +
          (s.command ? '<div class="hyt-pl-cmd"><code>' + esc(s.command) + '</code></div>' : '') + '</details>';
        return '<tr>' +
          '<td class="hyt-pl-num" data-label="#">' + esc(s.number) + '</td>' +
          '<td data-label="Stage"><div class="hyt-pl-name">' + esc(s.name) + '</div>' + where + '</td>' +
          '<td data-label="Last ran">' + (inFlight
              ? '<span class="text-muted">running now, record not written yet</span>'
              : (s.lastRanAt ? esc(when(s.lastRanAt)) : '<span class="text-muted">no record of a run</span>')) +
            (s.lastWrittenAt ? '<div class="hyt-pl-from">files last written ' + esc(when(s.lastWrittenAt)) + '</div>' : '') + '</td>' +
          '<td data-label="Verdict">' + pill(s.verdict && s.verdict.state) +
            (s.verdict && s.verdict.note ? '<div class="hyt-pl-note">' + esc(s.verdict.note) + '</div>' : '') + '</td>' +
          '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* ------------------------------------------------------------------ runners */

  function localRunner(step) {
    var run = RUNS[step.id] || null;
    var canRun = step.canRun && isLive();
    var why = !isLive() ? 'The local runner needs an account: it runs these commands on this machine. This preview has no server.'
      : !step.canRun ? 'This step has no command of its own to run.'
      : '';
    /* The database step is the one step whose work is a decision before it is a command: the rows
       the upload will write are on the panel, and the single press below is both the review and the
       instruction to write. Pressing it once starts the upload; there is no second act. */
    var review = step.id === 'database'
      ? '<div class="hyt-pl-review">' +
          '<div class="hyt-pl-reviewhead"><strong>Review the result table</strong><span class="text-muted">the rows this upload writes</span></div>' +
          (reviewRows().length
            ? '<ul class="hyt-pl-list">' + reviewRows().map(function (r) {
                return '<li><span>' + esc(r.name) + '</span><span class="text-muted">' + esc(r.detail) + '</span></li>';
              }).join('') + '</ul>'
            : '<p class="text-muted" style="font-size:.82rem;margin:.3rem 0;">The fetch wrote no figures this step can read, so there is no result table to review.</p>') +
        '</div>'
      : '';
    return '<div class="hyt-pl-runner">' +
      '<div class="hyt-pl-runner-head"><strong>' + (step.id === 'database' ? 'Review, then it writes' : 'Run it here') + '</strong>' +
      '<button type="button" class="btn btn-primary btn-sm" id="admin-pl-run"' + (canRun ? '' : ' disabled') + '>' +
      (run && run.state === 'running' ? 'Uploading…' : step.id === 'database' ? 'Review these rows and upload' : 'Run this step') + '</button></div>' +
      review +
      (why ? '<p class="text-muted" style="margin:.35rem 0 0;font-size:.82rem;">' + esc(why) + '</p>' : '') +
      (step.commands.length ? '<div class="hyt-pl-cmd" style="margin-top:.4rem;"><code>' + step.commands.map(esc).join('</code><br><code>') + '</code></div>' : '') +
      ((step.heldBack || []).map(function (h) {
        return '<p class="text-muted" style="margin:.4rem 0 0;font-size:.78rem;">Not run here: <code>' + esc(h.command) + '</code> — ' + esc(h.why) + '</p>';
      }).join('')) +
      '<div id="admin-pl-run-log" aria-live="polite">' + (run ? logHtml(run) : '') + '</div>' +
      '</div>';
  }

  function logHtml(run) {
    var head = '<div class="hyt-pl-check-head">' + pill(run.state === 'running' ? 'unknown' : run.state === 'passed' ? 'pass' : 'fail') +
      '<span>started ' + esc(when(run.startedAt)) + '</span>' +
      (run.finishedAt ? '<span class="text-muted">· finished ' + esc(clock(run.finishedAt)) + '</span>' : '<span class="text-muted">· still running</span>') +
      '</div>';
    var body = run.lines.map(function (l) {
      var cls = l.stream === 'stderr' ? 'is-err' : l.stream === 'meta' ? 'is-meta' : '';
      return '<div class="hyt-pl-logline ' + cls + '">' + esc(l.text) + '</div>';
    }).join('');
    return head + '<pre class="hyt-pl-pre">' + body + '</pre>' +
      '<p class="text-muted" style="margin:.35rem 0 0;font-size:.76rem;">A run is kept while the server is up. The durable record is the run report.</p>';
  }

  function githubCard(step) {
    if (!GH) {
      return '<div class="hyt-pl-runner"><div class="hyt-pl-runner-head"><strong>Run it on GitHub</strong></div>' +
        '<p class="text-muted" style="margin:.35rem 0 0;font-size:.82rem;">Reading GitHub…</p></div>';
    }
    if (!GH.runs.configured) {
      return '<div class="hyt-pl-runner"><div class="hyt-pl-runner-head"><strong>Run it on GitHub</strong></div>' +
        '<p class="text-muted" style="margin:.35rem 0 0;font-size:.82rem;">' + esc(GH.runs.reason || 'GitHub cannot be read from here.') + '</p>' +
        (GH.runs.repo ? '<p class="text-muted" style="margin:.25rem 0 0;font-size:.78rem;">Repository: <code>' + esc(GH.runs.repo) + '</code>. Set <code>GITHUB_TOKEN</code> for the server and this card shows the workflow\'s runs, their jobs and their logs.</p>' : '') +
        '</div>';
    }
    if (GH.runs.error) {
      return '<div class="hyt-pl-runner"><div class="hyt-pl-runner-head"><strong>Run it on GitHub</strong></div>' +
        '<p class="hyt-pl-missing" style="margin:.35rem 0 0;">GitHub answered with an error: ' + esc(GH.runs.error) + '</p></div>';
    }
    var latest = (GH.runs.runs || [])[0];
    if (!latest) {
      return '<div class="hyt-pl-runner"><div class="hyt-pl-runner-head"><strong>Run it on GitHub</strong></div>' +
        '<p class="text-muted" style="margin:.35rem 0 0;font-size:.82rem;">GitHub has no run of this workflow yet.</p></div>';
    }
    var names = step.stages.map(function (s) { return String(s.name).toLowerCase(); });
    var matched = [];
    (GH.jobs && GH.jobs.jobs ? GH.jobs.jobs : []).forEach(function (job) {
      (job.steps || []).forEach(function (s) { if (names.indexOf(String(s.name).toLowerCase()) >= 0) matched.push({ job: job, step: s }); });
    });
    return '<div class="hyt-pl-runner"><div class="hyt-pl-runner-head"><strong>Run it on GitHub</strong>' +
      '<a class="btn btn-secondary btn-sm" href="' + esc(latest.url) + '" target="_blank" rel="noopener">Open run #' + esc(latest.number) + '</a></div>' +
      '<p style="margin:.35rem 0 0;font-size:.84rem;">The newest run of <code>' + esc(GH.runs.workflow || 'the workflow') + '</code> is <b>' + esc(latest.status || '') + (latest.conclusion ? ' · ' + esc(latest.conclusion) : '') + '</b>, started ' + esc(when(latest.createdAt)) + '.</p>' +
      (matched.length ? '<ul class="hyt-pl-list">' + matched.map(function (m) {
        return '<li><span>' + esc(m.step.name) + '</span><span class="text-muted">' + esc(m.step.conclusion || m.step.status || '') + '</span></li>';
      }).join('') + '</ul>' : '<p class="text-muted" style="margin:.3rem 0 0;font-size:.8rem;">That run has no job step whose name matches this step\'s stages, so there is nothing to line up here. The run link above has the whole log.</p>') +
      '</div>';
  }

  function verifyCard() {
    var out = VERIFY;
    return '<div class="hyt-pl-runner"><div class="hyt-pl-runner-head"><strong>Verify now</strong>' +
      '<button type="button" class="btn btn-primary btn-sm" id="admin-pl-verify"' + (isLive() ? '' : ' disabled') + '>Verify now</button></div>' +
      '<p class="text-muted" style="margin:.35rem 0 0;font-size:.82rem;">Runs the counts check and the floor check as the repository\'s own scripts, against the files in this checkout, and prints what they printed. Those two leave no file behind, so this is the only way to see their verdict without reading a CI log.' +
      (isLive() ? '' : ' The checks need the local server, so on this preview the button is off.') + '</p>' +
      (out ? '<div class="hyt-pl-check-head" style="margin-top:.5rem;">' + pill(out.ok ? 'pass' : 'fail') + '<span>' + esc(out.note || '') + '</span><span class="text-muted">· run ' + esc(when(out.ranAt)) + '</span></div>' +
        (out.checks || []).map(function (c) {
          return '<div class="hyt-pl-check">' +
            '<div class="hyt-pl-check-head">' + pill(c.code === 0 ? 'pass' : 'fail') + '<strong>' + esc(c.label || c.key) + '</strong>' +
            '<span class="text-muted"><code>' + esc(c.file) + '</code> exit ' + esc(c.code) + ' · ' + (c.ms / 1000).toFixed(1) + 's</span></div>' +
            (c.stdout ? '<pre class="hyt-pl-pre">' + esc(c.stdout) + '</pre>' : '') +
            (c.stderr ? '<pre class="hyt-pl-pre is-err">' + esc(c.stderr) + '</pre>' : '') +
            '</div>';
        }).join('') : '') +
      '</div>';
  }

  /* ------------------------------------------------------------------ panels */

  function stepPanel(step) {
    return '<div class="hyt-pl-step">' +
      '<h3 style="margin:0;font-size:1.05rem;">' + esc(step.number) + '. ' + esc(step.title) + ' ' + pill(step.state) + '</h3>' +
      '<p class="text-muted" style="margin:.35rem 0 .9rem;font-size:.88rem;max-width:80ch;">' + esc(step.why) + '</p>' +
      (step.figures.length ? '<div class="hyt-pl-figures">' + step.figures.map(figureTile).join('') + '</div>' : '') +
      (step.note ? '<p class="text-muted" style="margin:.2rem 0 .9rem;font-size:.8rem;">' + esc(step.note) + '</p>' : '') +
      (step.lists.length ? '<div class="hyt-pl-lists">' + step.lists.map(listBlock).join('') + '</div>' : '') +
      '<h4 class="hyt-pl-h4">The stages in this step</h4>' + stageRows(step) +
      (step.id === 'floors' ? '<h4 class="hyt-pl-h4">The checks</h4>' + verifyCard() : '') +
      '<h4 class="hyt-pl-h4">Its log</h4>' +
      '<div class="hyt-pl-runners">' + localRunner(step) + githubCard(step) + '</div>' +
      '</div>';
  }

  function allStagesPanel() {
    var flat = { id: 'all', stages: STATE.steps.reduce(function (acc, s) { return acc.concat(s.stages); }, []) };
    return '<div class="hyt-pl-step">' +
      '<h3 style="margin:0;font-size:1.05rem;">All ' + flat.stages.length + ' stages, in the order the workflow runs them</h3>' +
      '<p class="text-muted" style="margin:.35rem 0 .9rem;font-size:.88rem;max-width:80ch;">Parsed from <code>' + esc((STATE.workflow && STATE.workflow.file) || '.github/workflows/daily-catalog-sync.yml') + '</code> at read time, so a step added to the workflow appears here instead of being missing from a list written by hand. <em>No record</em> means the stage leaves nothing behind to read, which is not the same as a pass. A file timestamp under <em>Last ran</em> says when that stage\'s files were last written in this checkout, which on a fresh clone is the checkout time.</p>' +
      stageRows(flat) +
      (STATE.unplaced && STATE.unplaced.length ? '<p class="hyt-pl-missing" style="margin-top:.6rem;">' + STATE.unplaced.length + ' stage(s) are in the workflow and in no step: ' + STATE.unplaced.map(function (s) { return esc(s.name); }).join(', ') + '</p>' : '') +
      '</div>';
  }

  function guardsPanel() {
    var rows = GUARDS || [];
    var run = RUNS.guards || null;
    var body;
    if (!rows.length) {
      body = '<p class="text-muted">Reading the guards…</p>';
    } else {
      var verdictOf = function (guard) {
        if (!run || !run.commands) return null;
        var i = (rows.filter(function (g) { return g.runnable; }).map(function (g) { return g.id; })).indexOf(guard.id);
        if (i < 0 || !run.commands[i]) return null;
        var c = run.commands[i];
        return c.state === 'running' ? null : { state: c.state, code: c.exitCode, ms: c.ms };
      };
      body = '<table class="data-table hyt-pl-table"><thead><tr><th>Guard</th><th>What it checks</th><th>Verdict</th></tr></thead><tbody>' +
        rows.map(function (g) {
          var v = verdictOf(g);
          var verdict = v
            ? pill(v.state === 'passed' ? 'pass' : 'fail') + '<div class="hyt-pl-from">exit ' + esc(v.code) + ' · ' + (v.ms / 1000).toFixed(1) + 's</div>'
            : g.runnable ? '<span class="text-muted" style="font-size:.8rem;">not run yet</span>' : '<span class="text-muted" style="font-size:.8rem;">cannot run here</span>';
          return '<tr>' +
            '<td data-label="Guard"><div class="hyt-pl-name">' + esc(g.name) + '</div>' +
              '<details class="hyt-pl-details"><summary>where it lives</summary><div class="hyt-pl-cmd"><code>' + esc(g.file) + '</code></div>' +
              (g.command ? '<div class="hyt-pl-cmd"><code>' + esc(g.command) + '</code></div>' : '') + '</details></td>' +
            '<td data-label="What it checks" class="hyt-pl-from" style="font-size:.82rem;">' + esc(g.checks) +
              (!g.runnable && g.why ? '<div class="hyt-pl-missing" style="margin-top:.2rem;">' + esc(g.why) + '</div>' : '') + '</td>' +
            '<td data-label="Verdict">' + verdict + '</td>' +
            '</tr>';
        }).join('') + '</tbody></table>';
      if (run) {
        body = '<div class="hyt-pl-check-head" style="margin-bottom:.5rem;">' + pill(run.state === 'running' ? 'unknown' : run.state === 'passed' ? 'pass' : 'fail') +
          '<span>run ' + esc(when(run.startedAt)) + '</span>' + (run.finishedAt ? '<span class="text-muted">· finished ' + esc(clock(run.finishedAt)) + '</span>' : '') + '</div>' + body;
        body += '<details class="hyt-pl-details" style="margin-top:.6rem;"><summary>what they printed</summary><pre class="hyt-pl-pre">' +
          run.lines.map(function (l) { return esc(l.text); }).join('\n') + '</pre></details>';
      }
    }
    return '<div class="hyt-pl-step">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:.75rem;flex-wrap:wrap;">' +
        '<h3 style="margin:0;font-size:1.05rem;">The guards</h3>' +
        '<button type="button" class="btn btn-primary btn-sm" id="admin-pl-run-guards"' + (isLive() ? '' : ' disabled') + '>' + (run && run.state === 'running' ? 'Running…' : 'Run the guards') + '</button>' +
      '</div>' +
      '<p class="text-muted" style="margin:.35rem 0 .8rem;font-size:.84rem;">The checks that can refuse a change to this repository. Each row is a real file and a real run; the one that needs a fetch and a database says so instead of pretending.' +
      (isLive() ? '' : ' Running them needs the local server, so the button is off on this preview.') + '</p>' + body + '</div>';
  }

  /* Which source is actually connected, how, and which is not. Every field is read from the
     registry the collector runs, the run report it writes, or the shipped files; nothing here is a
     hand-kept list, and a source with no record says so instead of showing a zero. */
  function connectionsPanel() {
    var c = CONNECTIONS;
    if (!c) {
      return '<div class="hyt-pl-step"><h3 style="margin:0;font-size:1.05rem;">What is connected</h3>' +
        '<p class="text-muted" style="margin:.35rem 0 0;font-size:.86rem;">' + (isLive()
          ? 'Reading the connection registry…'
          : 'This panel reads the provider registry, the run report and the shipped files through the server, which is not here on this preview. It has no offline copy on purpose: a connection claimed from a stale file is the thing this panel exists to stop.') +
        '</p></div>';
    }
    var transports = {};
    (c.transports || []).forEach(function (t) { transports[t.id] = t; });
    var head = '<div class="hyt-pl-step">' +
      '<h3 style="margin:0;font-size:1.05rem;">What is connected</h3>' +
      '<p class="text-muted" style="margin:.35rem 0 .8rem;font-size:.86rem;max-width:80ch;">One row per source, read from the provider registry the collector runs, the board table the ingest reads, the run report the last fetch wrote and the files those write. A source that is declared and reading nothing keeps its row.</p>' +
      '<div class="hyt-pl-tiles">' +
        '<div class="hyt-pl-tile"><b>' + num(c.counts.connected) + '</b><span>sources reading today</span></div>' +
        '<div class="hyt-pl-tile"><b>' + num(c.counts.notConnected) + '</b><span>declared, not connected</span></div>' +
        '<div class="hyt-pl-tile"><b>' + num(c.counts.unaccountedRows) + '</b><span>catalogue rows no connector or platform map names</span></div>' +
        '<div class="hyt-pl-tile"><b>' + num(c.counts.catalogueRows) + '</b><span>rows in the shipped catalogue</span></div>' +
      '</div>';

    var rows = (c.sources || []).map(function (s) {
      var t = transports[s.transport] || { label: s.transport, what: '' };
      var licence = s.licence || {};
      var licenceText = licence.licence
        ? (licence.licenceUrl ? '<a href="' + esc(licence.licenceUrl) + '" target="_blank" rel="noopener">' + esc(licence.licence) + '</a>' : esc(licence.licence))
        : '<span class="text-muted">no licence stated in the repository</span>';
      /* WHAT WE WERE REFUSED, beside what the terms allow. A console that shows the rules and not
         what the reader did with them tells a reader half the story: database/registry/
         enrichment-terms.json records every host the reader may not read, with the reason and the
         URL those terms were read from, and none of it reached this page. A refused source is the
         pipeline being correct, so it is stated plainly and not alarmed. */
      var refusedText = s.refused
        ? '<div class="hyt-pl-missing" style="margin-top:.4rem;"><b>not read</b>: '
          + esc(s.refusedReason || 'the terms record says this host may not be read')
          + (s.termsSource ? ' <a href="' + esc(s.termsSource) + '" target="_blank" rel="noopener">the terms</a>' : '')
          + (s.termsChecked ? '<div class="hyt-pl-from">terms checked ' + esc(s.termsChecked) + '</div>' : '')
          + '</div>'
        : (s.readable === true ? '<div class="hyt-pl-from" style="margin-top:.4rem;">readable, and read</div>' : '');
      var disagreementText = s.disagreement
        ? '<div class="hyt-pl-from" style="margin-top:.3rem;color:var(--state-warn-deep);">' + esc(s.disagreement) + '</div>' : '';
      /* Two records with their own ages: the connector pass that reads the provider, and the run
         that wrote the catalogue. A screen that shows only the newer of the two reads current when
         nothing has fetched for a week, so both are printed and each names its file. */
      var last = s.lastFetch && s.lastFetch.at
        ? esc(when(s.lastFetch.at)) + '<div class="hyt-pl-from">' + esc(s.lastFetch.label || '') + ' \u00b7 ' + esc(s.lastFetch.from) + '</div>'
        : '<span class="text-muted">no dated record</span><div class="hyt-pl-from">' + esc((s.lastFetch && s.lastFetch.from) || '') + '</div>';
      var written = s.catalogueWritten && s.catalogueWritten.at
        ? '<div class="hyt-pl-from">' + esc(when(s.catalogueWritten.at)) + '</div><div class="hyt-pl-from">' + esc(s.catalogueWritten.label || '') + ' \u00b7 ' + esc(s.catalogueWritten.from) + '</div>'
        : '';
      var rowsCell = s.rows && s.rows.shipped !== null && s.rows.shipped !== undefined
        ? '<b style="font-variant-numeric:tabular-nums;">' + num(s.rows.shipped) + '</b><div class="hyt-pl-from">' + esc(s.rows.from) + '</div>'
        : '<span class="text-muted">not counted</span>';
      return '<tr>' +
        '<td data-label="Source"><div class="hyt-pl-name">' + esc(s.name) + (s.connected ? '' : ' <span class="hyt-pl-pill is-bad">NOT CONNECTED</span>') + '</div>' +
          (s.what ? '<div class="hyt-pl-from">' + esc(s.what) + '</div>' : '') +
          (s.endpoint ? '<details class="hyt-pl-details"><summary>the endpoint</summary><div class="hyt-pl-cmd"><code>' + esc(s.endpoint) + '</code></div></details>' : '') +
        '</td>' +
        '<td data-label="How it is connected"><span class="hyt-pl-pill is-none">' + esc(t.label) + '</span>' +
          '<div class="hyt-pl-from">' + esc(t.what) + '</div>' + (s.why ? '<div class="hyt-pl-missing">' + esc(s.why) + '</div>' : '') + '</td>' +
        '<td data-label="Licence">' + licenceText + refusedText + disagreementText + (licence.checkedAt ? '<div class="hyt-pl-from">checked ' + esc(licence.checkedAt) + '</div>' : '') +
          (licence.note ? '<details class="hyt-pl-details"><summary>the terms it rests on</summary><div class="hyt-pl-from" style="max-width:40ch;">' + esc(licence.note) + '</div></details>' : '') + '</td>' +
        '<td data-label="Last fetch">' + last + written + '</td>' +
        '<td data-label="Rows">' + rowsCell + '</td>' +
      '</tr>';
    }).join('');

    head += '<div class="table-responsive" style="overflow:auto;"><table class="data-table hyt-pl-table">' +
      '<thead><tr><th>Source</th><th>How it is connected</th><th>Licence</th><th>Last fetch</th><th>Rows it produced</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>';

    /* The negative half. A page that answers "what is connected" without this is a page that says
       yes to everything. */
    head += '<h4 class="hyt-pl-h4">What is not connected</h4>';
    head += (c.notConnected && c.notConnected.length)
      ? '<table class="data-table hyt-pl-table"><thead><tr><th>Source</th><th>Why it is not reading</th></tr></thead><tbody>' +
        c.notConnected.map(function (n) {
          return '<tr><td data-label="Source"><div class="hyt-pl-name">' + esc(n.name) + ' <span class="hyt-pl-pill is-bad">NOT CONNECTED</span></div></td>' +
            '<td data-label="Why it is not reading">' + esc(n.why) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="text-muted" style="font-size:.85rem;">Every source the registry names is reading today. That is a fact about the registry, not about the internet: the rows below are the ones no registry entry covers.</p>';

    var gaps = c.unaccounted || { list: [], total: 0 };
    var top = (gaps.list || []).slice(0, 12);
    head += '<h4 class="hyt-pl-h4">Rows no connector or platform map names</h4>' +
      '<p class="text-muted" style="margin:.2rem 0 .6rem;font-size:.84rem;max-width:80ch;">' + num(gaps.total) + ' of the ' + num(c.counts.catalogueRows) + ' rows in the shipped catalogue belong to none of the sources above: their link is not a curated URL, not on the API&#39;s domain, and their platform is not one a provider connector declares. They came from a harvest that is not in this repository, and they ship until a connector for them exists or they are removed.</p>';
    head += top.length
      ? '<table class="data-table hyt-pl-table"><thead><tr><th>Platform in the shipped rows</th><th>Rows</th></tr></thead><tbody>' +
        top.map(function (g) {
          return '<tr><td data-label="Platform">' + esc(g.name) + '</td><td data-label="Rows"><b style="font-variant-numeric:tabular-nums;">' + num(g.rows) + '</b></td></tr>';
        }).join('') + '</tbody></table>' +
        (gaps.list.length > top.length ? '<p class="text-muted" style="margin:.4rem 0 0;font-size:.78rem;">and ' + num(gaps.list.length - top.length) + ' more platforms with fewer rows each.</p>' : '')
      : '<p class="text-muted" style="font-size:.85rem;">Every shipped row is attributable to a source above.</p>';

    head += '<details class="hyt-pl-details" style="margin-top:.7rem;"><summary>what this panel read</summary><div class="hyt-pl-cmd">' +
      (c.readFrom || []).map(function (line) { return '<div><code>' + esc(line) + '</code></div>'; }).join('') + '</div></details>';
    if (c.errors && c.errors.length) {
      head += '<p class="hyt-pl-missing" style="margin-top:.5rem;">' + c.errors.map(esc).join(' ') + '</p>';
    }
    return head + '</div>';
  }

  function provenancePanel() {
    var rows = STATE.provenance || [];
    return '<div class="hyt-pl-step">' +
      '<h3 style="margin:0;font-size:1.05rem;">Who writes each shipped file</h3>' +
      '<p class="text-muted" style="margin:.35rem 0 .9rem;font-size:.88rem;max-width:80ch;">For every file in <code>frontend/data</code>: how big it is, which script writes it, and what it is built from. A file with no producer in the repository is named as such rather than left out.</p>' +
      '<div class="table-responsive" style="overflow:auto;"><table class="data-table hyt-pl-table">' +
      '<thead><tr><th>Shipped file</th><th>Size</th><th>Written by</th><th>Built from</th></tr></thead><tbody>' +
      rows.map(function (row) {
        var size = row.rows === null || row.rows === undefined ? '<span class="text-muted">—</span>'
          : '<b>' + esc(num(row.rows)) + '</b>' + (row.detail ? '<div class="hyt-pl-from">' + esc(row.detail) + '</div>' : '');
        return '<tr>' +
          '<td data-label="Shipped file"><code>' + esc(row.file) + '</code></td>' +
          '<td data-label="Size">' + size + '</td>' +
          '<td data-label="Written by">' + (row.declared ? esc(row.writer) : '<span class="hyt-pl-missing">' + esc(row.writer) + '</span>') + '</td>' +
          '<td class="hyt-pl-from" data-label="Built from">' + esc(row.from) + '</td>' +
          '</tr>';
      }).join('') + '</tbody></table></div></div>';
  }

  function githubPanel() {
    var body;
    if (!GH) body = '<p class="text-muted">Reading GitHub…</p>';
    else if (!GH.runs.configured) body = '<p class="text-muted">' + esc(GH.runs.reason || 'GitHub cannot be read from here.') + '</p>';
    else if (GH.runs.error) body = '<p class="hyt-pl-missing">' + esc(GH.runs.error) + '</p>';
    else {
      var runs = GH.runs.runs || [];
      var hist = (GH.history && GH.history.history) || [];
      body = runs.length
        ? '<table class="data-table hyt-pl-table"><thead><tr><th>Run</th><th>Started</th><th>Event</th><th>State</th></tr></thead><tbody>' +
          runs.map(function (r) {
            return '<tr><td data-label="Run"><a href="' + esc(r.url) + '" target="_blank" rel="noopener">#' + esc(r.number) + '</a></td>' +
              '<td data-label="Started">' + esc(when(r.createdAt)) + '</td>' +
              '<td data-label="Event">' + esc(r.event) + '</td>' +
              '<td data-label="State">' + esc(r.status) + (r.conclusion ? ' · ' + esc(r.conclusion) : '') + '</td></tr>';
          }).join('') + '</tbody></table>'
        : '<p class="text-muted">GitHub has no run of this workflow yet.</p>';
      body += '<h4 class="hyt-pl-h4">Counts recorded at each run\'s own commit</h4>';
      /* The columns are counts.json as that commit shipped it, which is a pipeline figure and not a
         list's: its Courses is the catalogue plus the hand-added rows the pages draw, and its Jobs is
         the live postings after de-duplication. Named here so nobody reads them as the tables' row
         counts - the stage rows above print those. */
      body += hist.length
        ? '<table class="data-table hyt-pl-table"><thead><tr><th>Run</th><th>When</th><th>Courses (with hand-added)</th><th>Providers</th><th>Internships</th><th>Jobs (live)</th></tr></thead><tbody>' +
          hist.map(function (h) {
            return '<tr><td data-label="Run">#' + esc(h.number) + '</td><td data-label="When">' + esc(when(h.at)) + '</td>' +
              '<td data-label="Courses">' + esc(num(h.counts.courses)) + '</td><td data-label="Providers">' + esc(num(h.counts.providers)) + '</td>' +
              '<td data-label="Internships">' + esc(num(h.counts.internships)) + '</td><td data-label="Jobs">' + esc(num(h.counts.jobs)) + '</td></tr>';
          }).join('') + '</tbody></table>'
        : '<p class="text-muted" style="font-size:.85rem;">No run has a shipped counts file at its commit, so there is no history to show. Nothing is drawn to fill the gap.</p>';
    }
    return '<div class="hyt-pl-step"><h3 style="margin:0;font-size:1.05rem;">The GitHub runner</h3>' +
      body + '</div>';
  }

  /* ------------------------------------------------------------------ shell */

  function strip() {
    var tabs = [
      { id: 'all', num: '·', short: 'Stages', state: '' },
      { id: 'provenance', num: '·', short: 'Writes', state: '' },
      { id: 'guards', num: '·', short: 'Guards', state: '' },
      { id: 'sources', num: '·', short: 'Sources', state: '' },
      { id: 'github', num: '·', short: 'GitHub', state: '' },
    ];
    var steps = STATE.steps.map(function (step) {
      var walked = walkRun() ? walkRun().steps.filter(function (s) { return s.id === step.id; })[0] : null;
      var ticked = walked && walked.state === 'passed';
      return { id: step.id, num: String(step.number), short: step.short || step.title, state: step.state, tick: ticked };
    });
    return '<div class="hyt-pl-strip"><div class="hyt-pl-row"><div class="hyt-pl-track" role="tablist">' + steps.concat(tabs).map(function (t) {
      var on = t.id === ACTIVE;
      var dot = t.state ? '<span class="hyt-pl-dot ' + (PILL[t.state] || PILL.none)[0] + '" title="' + esc((PILL[t.state] || PILL.none)[1]) + '"></span>' : '';
      return '<button type="button" id="pl-tab-' + esc(t.id) + '" class="hyt-pl-chip sys-press' + (on ? ' is-on' : '') + (t.tick ? ' is-ticked' : '') + '" role="tab" aria-controls="admin-pl-panel" tabindex="' + (on ? '0' : '-1') + '" aria-selected="' + (on ? 'true' : 'false') + '" aria-label="' + esc(t.short + (t.tick ? ': finished in this run' : t.state ? ': ' + (PILL[t.state] || PILL.none)[1] : '')) + '" data-step="' + esc(t.id) + '">' +
        '<span class="hyt-pl-chip-num">' + (t.tick ? '&#10003;' : esc(t.num)) + '</span>' +
        '<span class="hyt-pl-chip-title">' + esc(t.short) + '</span>' + dot +
        '</button>';
    }).join('') + '</div></div></div>';
  }

  function panelFor(id) {
    if (id === 'all') return allStagesPanel();
    if (id === 'provenance') return provenancePanel();
    if (id === 'github') return githubPanel();
    if (id === 'guards') return guardsPanel();
    if (id === 'sources') return connectionsPanel();
    var step = STATE.steps.filter(function (s) { return s.id === id; })[0];
    return step ? stepPanel(step) : '';
  }

  function paintPanel() {
    var host = document.getElementById('admin-pl-panel');
    if (!host) return;
    host.onfullscreenchange = null;
    host.innerHTML = panelFor(ACTIVE);
    /* The tabs say which panel they control, and the panel says which tab it belongs to. Without
       the pair a screen reader read fifteen tabs and an unnamed region that happened to change. */
    host.setAttribute('role', 'tabpanel');
    host.setAttribute('aria-labelledby', 'pl-tab-' + ACTIVE);
    if (host.querySelector('table') && document.fullscreenEnabled && host.requestFullscreen) {
      var tools = document.createElement('div');
      tools.className = 'hyt-table-tools';
      var expand = document.createElement('button');
      expand.type = 'button';
      expand.className = 'btn btn-secondary btn-sm';
      function update() {
        var on = document.fullscreenElement === host;
        expand.textContent = on ? 'Exit full screen' : 'Full screen';
        expand.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      expand.addEventListener('click', function () {
        var action = document.fullscreenElement === host ? document.exitFullscreen() : host.requestFullscreen();
        action.catch(function () { expand.textContent = 'Full screen unavailable'; });
      });
      host.onfullscreenchange = update;
      update();
      tools.appendChild(expand);
      host.prepend(tools);
    }
    bindPanel();
  }

  function select(id) {
    ACTIVE = id;
    var stripHost = document.getElementById('admin-pl-strip');
    if (stripHost) stripHost.innerHTML = strip();
    bindStrip();
    paintPanel();
  }

  function bindStrip() {
    var stripHost = document.getElementById('admin-pl-strip');
    if (!stripHost) return;
    stripHost.querySelectorAll('[data-step]').forEach(function (b) {
      b.addEventListener('click', function () { select(b.getAttribute('data-step')); });
    });
    var track = stripHost.querySelector('.hyt-pl-track');
    /* A tablist is reached with one Tab and moved with the arrows. These chips answered to a
       click only, so the fifteen stages could not be walked from a keyboard at all. Selecting
       redraws the strip, so focus is put back on the chip that replaced the one that moved. */
    if (track && !track.getAttribute('data-keys')) {
      track.setAttribute('data-keys', '1');
      track.addEventListener('keydown', function (e) {
        var chips = Array.prototype.slice.call(track.querySelectorAll('[data-step]'));
        var at = chips.indexOf(document.activeElement);
        if (at < 0) return;
        var next = -1;
        if (e.key === 'ArrowRight') next = (at + 1) % chips.length;
        else if (e.key === 'ArrowLeft') next = (at - 1 + chips.length) % chips.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = chips.length - 1;
        if (next < 0) return;
        e.preventDefault();
        var id = chips[next].getAttribute('data-step');
        select(id);
        var again = document.getElementById('pl-tab-' + id);
        if (again) again.focus();
      });
    }
    if (track && !track.getAttribute('data-edges')) {
      track.setAttribute('data-edges', '1');
      track.addEventListener('scroll', syncStripEdges, { passive: true });
      window.addEventListener('resize', fitStrip);
      /* the strip is drawn into a section that can still be hidden at that moment, and a
         hidden box has no width to fit into: watch the strip itself, so the fit happens
         when it first has a width rather than when someone happens to resize the window */
      if (window.ResizeObserver && !STRIP_RO) {
        STRIP_RO = new window.ResizeObserver(function () { fitStrip(); });
      }
      if (STRIP_RO) STRIP_RO.observe(stripHost.querySelector('.hyt-pl-strip') || stripHost);
    }
    /* the strip is measured once the browser has laid the new chips out; the timers
       cover a first paint that settles a fraction later, and fitStrip is cheap */
    fitStrip();
    if (window.requestAnimationFrame) window.requestAnimationFrame(fitStrip);
    [0, 120, 400, 1200].forEach(function (ms) { window.setTimeout(fitStrip, ms); });
  }

  /* The strip is the dashboard's row of steps, and it has the same two jobs the dock's
     row has: end on a whole chip, and mark the end that is scrolled off. A chip cut in
     half at rest reads as a broken strip, not as one with more to show. The width is
     measured again until a pass would set the width the track already has, because a
     chip's label can settle a fraction wider on the first paint. */
  var STRIP_RO = null;

  function stripParts() {
    var strip = document.querySelector('.hyt-pl-strip');
    if (!strip) return null;
    return { strip: strip, row: strip.querySelector('.hyt-pl-row'), track: strip.querySelector('.hyt-pl-track') };
  }

  function syncStripEdges() {
    var p = stripParts();
    if (!p || !p.row || !p.track) return;
    var t = p.track;
    var more = t.scrollWidth - t.clientWidth;
    var has = more > 1;
    p.row.classList.toggle('has-more-left', has && t.scrollLeft > 1);
    p.row.classList.toggle('has-more-right', has && t.scrollLeft < more - 1);
  }

  function fitStrip() {
    var p = stripParts();
    if (!p || !p.row || !p.track) return;
    var t = p.track;
    /* at 1280 and wider the strip wraps, so there is nothing to cut and nothing to fade */
    if (window.getComputedStyle(t).flexWrap === 'wrap') {
      t.style.width = '';
      p.row.classList.remove('has-more-left', 'has-more-right');
      return;
    }
    var kids = Array.prototype.slice.call(t.children);
    if (!kids.length) return;
    var avail = Math.floor(p.strip.clientWidth - 2);
    if (avail < 40) return;   /* not laid out yet: the ResizeObserver calls back when it is */
    for (var pass = 0; pass < 4; pass++) {
      var rects = kids.map(function (el) { return el.getBoundingClientRect(); });
      var base = rects[0].left;
      var total = rects[rects.length - 1].right - base;
      var target = null;
      if (total > avail) {
        for (var i = 0; i < rects.length; i++) {
          if (rects[i].right - base <= avail) target = Math.ceil(rects[i].right - base);
          else break;
        }
        if (!target) target = avail;
      }
      var current = t.style.width;
      if (target === null) {
        if (!current) break;
        t.style.width = '';
        t.scrollLeft = 0;
        continue;
      }
      if (current === target + 'px') break;
      t.style.flex = '0 0 auto';
      t.style.width = target + 'px';
    }
    syncStripEdges();
  }

  function bindPanel() {
    var host = document.getElementById('admin-pl-panel');
    if (!host) return;
    host.querySelectorAll('[data-file]').forEach(function (b) {
      b.addEventListener('click', function () {
        var box = document.createElement('div');
        box.className = 'hyt-pl-source-host';
        b.parentElement.appendChild(box);
        openSource(b.getAttribute('data-file'), box);
      });
    });
    var run = host.querySelector('#admin-pl-run');
    if (run) run.addEventListener('click', startRun);
    var verify = host.querySelector('#admin-pl-verify');
    if (verify) verify.addEventListener('click', runVerify);
    var guardsBtn = host.querySelector('#admin-pl-run-guards');
    if (guardsBtn) guardsBtn.addEventListener('click', runGuards);
  }

  /* ------------------------------------------------------------------ actions */

  function startRun() {
    var step = STATE.steps.filter(function (s) { return s.id === ACTIVE; })[0];
    if (!step) return;
    var btn = document.getElementById('admin-pl-run');
    if (btn) { btn.disabled = true; btn.textContent = 'Running…'; }
    fetch(apiBase() + '/admin/pipeline/run', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
      body: JSON.stringify({ stepId: step.id }),
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (out) {
        if (!out.ok) throw new Error((out.j && out.j.message) || 'The run did not start.');
        RUNS[step.id] = out.j.run;
        renderLog(step);
        markStageRowsRunning(step.id, out.j.run);
        pollRun(step.id, out.j.run.id);
      })
      .catch(function (e) {
        var box = document.getElementById('admin-pl-run-log');
        if (box) box.innerHTML = '<p class="hyt-pl-missing" style="margin:.4rem 0 0;">' + esc(e.message) + '</p>';
        if (btn) { btn.disabled = false; btn.textContent = 'Run this step'; }
      });
  }

  /* The stage table is drawn once when the panel paints; a run in flight does not repaint it, so
     it went on saying "no record of a run" while the log beside it scrolled. This marks the rows
     it is about to make true, in place, without touching the log box or the run button. */
  function markStageRowsRunning(stepId, run) {
    var host = document.getElementById('admin-pl-panel');
    var table = host && host.querySelector('.hyt-pl-table');
    if (!table) return;
    var note = host.querySelector('.hyt-pl-running');
    if (!note) {
      note = document.createElement('p');
      note.className = 'hyt-pl-running';
      note.style.cssText = 'margin:0 0 .5rem;font-size:.82rem;';
      table.parentNode.insertBefore(note, table);
    }
    /* The step's own heading carries the same pill, and it was the first "NO RECORD" a reader met. */
    var head = host.querySelector('.hyt-pl-step h3 .status-badge');
    if (head) { head.className = 'status-badge pending'; head.textContent = 'RUNNING'; }
    note.textContent = 'A run started ' + when((run && run.startedAt) || new Date().toISOString())
      + ' is in flight. These rows are the last record read; they are rewritten when it finishes.';
    table.querySelectorAll('tbody tr').forEach(function (tr) {
      var cell = tr.children[2];
      if (cell && !cell.querySelector('.hyt-pl-now')) {
        cell.innerHTML = '<span class="text-muted hyt-pl-now">running now, record not written yet</span>';
      }
      /* The verdict is the other half of the same contradiction: a row cannot say "no record" in
         the verdict column while the log underneath it is running. It says what it knows. */
      var verdict = tr.children[3];
      if (verdict && !verdict.querySelector('.hyt-pl-now')) {
        verdict.innerHTML = '<span class="status-badge pending hyt-pl-now">RUNNING</span>'
          + '<div class="hyt-pl-note">the verdict is written when the run finishes</div>';
      }
    });
  }

  function renderLog(step) {
    var box = document.getElementById('admin-pl-run-log');
    if (box && RUNS[step.id]) box.innerHTML = logHtml(RUNS[step.id]);
  }

  function pollRun(stepId, runId) {
    if (POLL[stepId]) clearTimeout(POLL[stepId]);
    var tick = function () {
      fetch(apiBase() + '/admin/pipeline/run/' + encodeURIComponent(runId), { headers: authHeaders() })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j || !j.run) return;
          RUNS[stepId] = j.run;
          if (ACTIVE === stepId) renderLog({ id: stepId });
          if (j.run.state === 'running') {
            POLL[stepId] = setTimeout(tick, 900);
          } else {
            var btn = document.getElementById('admin-pl-run');
            if (btn) { btn.disabled = false; btn.textContent = 'Run this step'; }
            /* The run has written its record, so the stage table beside the log is read again
               rather than left showing what was true before it started. */
            if (ACTIVE === stepId && typeof paintPanel === 'function') paintPanel();
          }
        })
        .catch(function () { POLL[stepId] = setTimeout(tick, 2000); });
    };
    POLL[stepId] = setTimeout(tick, 500);
  }

  function runGuards() {
    var btn = document.getElementById('admin-pl-run-guards');
    if (btn) { btn.disabled = true; btn.textContent = 'Running…'; }
    fetch(apiBase() + '/admin/pipeline/run', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()),
      body: JSON.stringify({ stepId: 'guards' }),
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (out) {
        if (!out.ok) throw new Error((out.j && out.j.message) || 'The guards did not start.');
        RUNS.guards = out.j.run;
        paintPanel();
        pollGuards(out.j.run.id);
      })
      .catch(function (e) {
        var host = document.getElementById('admin-pl-panel');
        if (host) host.insertAdjacentHTML('afterbegin', '<p class="hyt-pl-missing">' + esc(e.message) + '</p>');
      });
  }

  function pollGuards(runId) {
    var tick = function () {
      fetch(apiBase() + '/admin/pipeline/run/' + encodeURIComponent(runId), { headers: authHeaders() })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j || !j.run) return;
          RUNS.guards = j.run;
          if (ACTIVE === 'guards') paintPanel();
          if (j.run.state === 'running') setTimeout(tick, 1200);
        })
        .catch(function () { setTimeout(tick, 2000); });
    };
    setTimeout(tick, 800);
  }

  function runVerify() {
    var btn = document.getElementById('admin-pl-verify');
    if (btn) { btn.disabled = true; btn.textContent = 'Running…'; }
    fetch(apiBase() + '/admin/pipeline/verify', { method: 'POST', headers: authHeaders() })
      .then(function (r) { return r.json(); })
      .then(function (j) { VERIFY = j; paintPanel(); })
      .catch(function (e) {
        var out = document.getElementById('admin-pl-verify-out');
        if (out) out.innerHTML = '<p class="hyt-pl-missing">' + esc(e.message) + '</p>';
      });
  }

  function loadGuards() {
    if (!isLive()) { GUARDS = []; return Promise.resolve(); }
    return fetch(apiBase() + '/admin/pipeline/guards', { headers: authHeaders() })
      .then(function (r) { return r.json(); })
      .then(function (j) { GUARDS = (j && j.guards) || []; })
      .catch(function (err) {
        /* An empty guard list is a claim about the repository: "nothing is guarding this". The
           panel draws that sentence from this array, so a failed read must not become it. */
        console.warn('[admin] the guard list is empty because the read failed', err);
        GUARDS = [];
      });
  }

  function loadConnections() {
    if (!isLive()) { CONNECTIONS = null; return Promise.resolve(); }
    return fetch(apiBase() + '/admin/pipeline/connections', { headers: authHeaders() })
      .then(function (r) { return r.json(); })
      .then(function (j) { CONNECTIONS = (j && j.connections) || null; })
      .catch(function (err) {
        console.warn('[admin] the connection list is missing because the read failed', err);
        CONNECTIONS = null;
      });
  }

  function loadGithub() {
    if (!isLive()) {
      GH = { runs: { configured: false, reason: 'The GitHub runner reads the workflow\'s runs through the server, which is not here on this preview.' } };
      return Promise.resolve();
    }
    /* A request that never answers is the spinner that never settles. The card said "Reading
       GitHub..." for as long as the fetch was outstanding, and a proxy or a route that accepts the
       connection and then says nothing leaves it there for the life of the page. The read gives up
       after a few seconds and the card says so, which is a state a reader can act on. */
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 6000);
    return fetch(apiBase() + '/admin/pipeline/github', { headers: authHeaders(), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(timer); return r.json(); })
      .then(function (j) {
        GH = { runs: (j && j.runs) || { configured: false, reason: 'The server did not answer with the GitHub runs.' }, history: j && j.history };
        var latest = GH.runs && GH.runs.runs && GH.runs.runs[0];
        if (!latest) return null;
        return fetch(apiBase() + '/admin/pipeline/github/jobs?runId=' + latest.id, { headers: authHeaders() })
          .then(function (r) { return r.json(); })
          .then(function (j2) { GH.jobs = j2; });
      })
      .catch(function (e) {
        clearTimeout(timer);
        GH = { runs: { configured: false, reason: e && e.name === 'AbortError'
          ? 'The server did not answer about the GitHub runs within six seconds, so this card cannot say what they are.'
          : (e && e.message) || 'The GitHub runs could not be read.' } };
      });
  }

  /* ------------------------------------------------------------------ render */

  function recordFacts() {
    if (!STATE) return {};
    var stamp = SOURCE === 'shipped' && STATE.readAt && new Date(STATE.readAt);
    return {
      source: SOURCE === 'live' ? 'the server' : 'the pipeline manifest and the last run',
      stamp: stamp && Number.isFinite(stamp.getTime()) ? stamp.toISOString().slice(0, 10) : null
    };
  }

  function render() {
    document.dispatchEvent(new Event('hyt:pipeline-record'));
    if (!STATE) {
      root.innerHTML = '<p class="text-muted">The pipeline record could not be read. Nothing is shown rather than an empty pipeline.</p>';
      return;
    }
    var s = STATE;
    var summary = s.summary || {};
    var head =
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;margin-bottom:.75rem;">' +
        '<div>' +
          '<h3 style="margin:0;font-size:1.02rem;">The run, step by step</h3>' +

        '</div>' +
        '<span style="display:flex;align-items:center;gap:.5rem;">' +
          '<span id="admin-pipeline-read" class="text-muted" style="font-size:.8rem;">' + (SOURCE === 'live' ? 'live · ' + esc(clock(s.readAt)) : 'shipped record · ' + esc(clock(s.readAt))) + '</span>' +
          '<button type="button" class="btn btn-secondary btn-sm" id="admin-pl-reload">Read again</button>' +
        '</span>' +
      '</div>' +
      '<div class="hyt-pl-stamp ' + (SOURCE === 'live' ? 'is-live' : 'is-shipped') + '">' +
        /* The timestamp and where it came from, which is what a reader needs to judge how old the
           numbers under it are. What the workflow holds is in the tiles directly below, and how the
           page is built is not the reader's problem. */
        (SOURCE === 'live'
          ? 'Read from the server at ' + esc(when(s.readAt)) + '.'
          : 'Shipped with the site: written by the last run at ' + esc(when(s.readAt)) + '.') +
      '</div>' +
      '<div id="admin-pl-walk"></div>' +
      '<div class="hyt-pl-figures" style="margin-bottom:1rem;">' +
        figureTile({ label: 'steps', value: summary.steps }) +
        figureTile({ label: 'with a record', value: summary.withARecord, note: 'a stage in the step recorded a run or a write' }) +
        figureTile({ label: 'ran, no verdict', value: summary.ranNoVerdict, note: 'a file was written; nothing recorded a verdict' }) +
        figureTile({ label: 'with no record', value: summary.withoutARecord, note: 'nothing on disk says these ran' }) +
        figureTile({ label: 'stages', value: summary.stages, note: (summary.unplacedStages ? summary.unplacedStages + ' in no step' : 'all placed in a step') }) +
      '</div>' +
      '<div id="admin-pl-strip">' + strip() + '</div>' +
      '<div id="admin-pl-panel"></div>';
    root.innerHTML = head;
    bindStrip();
    paintPanel();
    paintWalk();
    var reload = document.getElementById('admin-pl-reload');
    if (reload) reload.addEventListener('click', function () { load(); });
  }

  /* ------------------------------------------------------------------ boot */

  function shipped() {
    SOURCE = 'shipped';
    return fetch('../data/run-report.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rep) {
        var st = rep && (rep.steps || (rep.pipeline && rep.pipeline.steps));
        if (st) { STATE = st; if (!STATE.readAt) STATE.readAt = rep.generatedAt; }
      })
      .catch(function (err) {
        console.warn('[admin] the pipeline steps are missing because the read failed', err);
        STATE = null;
      });
  }

  function load() {
    if (!isLive()) {
      shipped().then(function () { ACTIVE = STATE && STATE.steps.length ? STATE.steps[0].id : 'all'; render(); });
      return;
    }
    fetch(apiBase() + '/admin/pipeline/steps', { headers: authHeaders() })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && j.steps) { STATE = j; SOURCE = 'live'; } else { return shipped(); }
      })
      .catch(function () { return shipped(); })
      .then(function () {
        ACTIVE = STATE && STATE.steps.length ? STATE.steps[0].id : 'all';
        render();
        loadGuards().then(function () { if (ACTIVE === 'guards') paintPanel(); });
        loadGithub().then(function () { if (ACTIVE === 'github') paintPanel(); });
        loadConnections().then(function () { if (ACTIVE === 'sources') paintPanel(); });
      });
  }

  window.HYT_PIPELINE = { load: load, select: select, recordFacts: recordFacts };

  /* The pipeline costs six reads before it draws anything: the steps, the guards, the GitHub run,
     that run's jobs, the connections and the latest sync. None of them is about the overview the
     console opens on, so they wait for the section to be opened and then happen once. A page
     opened straight on #pipeline still loads at boot, which is why the address is checked as well
     as the announcement. */
  var started = false;
  function startOnce() {
    if (started) return;
    started = true;
    load();
  }
  if (/#pipeline\b/.test(String(window.location.hash || ''))) startOnce();
  else document.addEventListener('hyt:section-open', function (e) {
    if (e && e.detail && e.detail.id === 'pipeline') startOnce();
  });
})();
