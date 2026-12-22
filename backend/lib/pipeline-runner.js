'use strict';

/**
 * The local runner: press a button on this machine and the step runs here.
 *
 * It runs the commands the workflow itself declares for that step's stages, in the order the
 * workflow runs them, in the checkout the server was started from. No command, path, flag or
 * argument comes from the browser: the request names a step id, and the step's commands come from
 * the workflow file that is already on disk.
 *
 * Two shapes of run:
 *   - one step, when somebody presses "Run this step";
 *   - the whole pipeline, when somebody presses "Run the pipeline": every step in the order the
 *     page numbers them, one after another, with no press between them.
 *
 * Stopping is honoured at a boundary, never inside one. A step's commands are whole programs, and
 * a program killed halfway is the one outcome this runner must not produce: a seed interrupted
 * between two rows leaves a database nobody can describe. So a stop request is a promise about the
 * next boundary, not a signal to the process that is running now. The run keeps the flag, the page
 * reads it and says which command it is waiting for, and the boundary is the moment that command
 * exits - before the next one starts, or between two steps.
 *
 * Output is kept as it arrives so the page can show what the step is doing while it does it.
 * A run is in memory only: restart the server and the record is gone, which is why the page also
 * says where the durable record lives.
 */

const { spawn } = require('child_process');

const MAX_LINES = 900;
const STEP_TIMEOUT_MS = 240000;   /* the tight default; a step may declare its own budget */
const KEEP_RUNS = 12;

const runs = new Map();
let counter = 0;

function trim(run) {
  if (run.lines.length > MAX_LINES) run.lines = run.lines.slice(-MAX_LINES);
}

function line(run, stream, text) {
  run.lines.push({ at: new Date().toISOString(), stream, text: String(text).slice(0, 4000) });
  trim(run);
}

function newRun(kind, fields) {
  counter += 1;
  const run = Object.assign({
    id: 'run-' + Date.now().toString(36) + '-' + counter,
    kind,
    state: 'running',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    stopRequested: false,
    stopHonouredAt: null,
    stopNote: '',
    currentStepId: null,
    currentCommand: null,
    currentCommandStartedAt: null,
    pageBound: DEFAULT_PAGE_BOUND,
    bounds: [],
    healthSample: Number(process.env.LINK_HEALTH_SAMPLE || DEFAULT_HEALTH_SAMPLE),
    steps: [],
    commands: [],
    lines: [],
  }, fields || {});
  runs.set(run.id, run);
  const ids = [...runs.keys()];
  while (ids.length > KEEP_RUNS) { runs.delete(ids.shift()); }
  return run;
}

/* How far the local runner lets the catalogue fetch go.
 *
 * The workflow runs `reverse-api-ingestion.js --max-pages=0`, and in that script 0 means unlimited:
 * a full crawl of the Coursera catalogue, hours of it. A button on a laptop that starts an hours-long
 * crawl is not a local pipeline anybody can watch, and the step after it is never reached. So the
 * local runner passes its own page count into that one flag, and says so in the run and on the page:
 * a bounded sample that a person knows is bounded, rather than a full crawl nobody knows the shape of.
 *
 * It is deliberately one flag on one command. Nothing else about the command changes, no step moves,
 * and the workflow itself is untouched: what runs on GitHub still crawls what GitHub crawls.
 */
/* The console's local run used to read 2 pages - about 200 course rows - and the person clicking
 * Run was never told, so the tree it produced looked like a broken catalogue rather than a bounded
 * walk. It is 20 now, the same bound `npm run refresh` uses, and the console prints it beside the
 * run (frontend/js/admin-pipeline.js) so the slice is visible before the results are. */
const DEFAULT_PAGE_BOUND = 20;

/* The same argument, one step later. The workflow re-checks every hand-added row against its own
 * host - 457 requests, about ten minutes - and a local walk that spends ten minutes there is a walk
 * nobody watches to the end, so the steps after it are never reached. So the local runner asks for a
 * bounded sample: rows spread across hosts, plus every row on a host that the last pass had to hold,
 * because those are the ones that teach the walk something. The pass says which rows it sampled and
 * why, the run records the bound, and the workflow on GitHub still checks every row.
 *
 * Two bounds, both declared here, both printed: pages for the fetch, rows for the link health.
 */
const DEFAULT_HEALTH_SAMPLE = 60;

function boundedCommand(command, run) {
  if (/reverse-api-ingestion\.js/.test(command) && /--max-pages=\d+/.test(command)) {
    return command.replace(/--max-pages=\d+/, '--max-pages=' + run.pageBound);
  }
  if (/manual-link-health\.js/.test(command) && !/--sample=/.test(command)) {
    return command + ' --sample=' + run.healthSample;
  }
  return command;
}

/**
 * Run one command. The command is never killed to satisfy a stop: it runs to its own exit, and the
 * stop is applied by the caller at the boundary that exit creates.
 */
function execOne(run, root, command, timeoutMs, step) {
  return new Promise((resolve) => {
    const started = Date.now();
    const ran = boundedCommand(command, run);
    /* A step may declare names its own command must not inherit. The walk hands every command the
       server's environment, which on a machine running the demo database names it; the suite refuses
       those names outright, so the gate that runs the suite has to be given the environment the suite
       expects rather than the one the server has. The declaration is the step's, because it is a fact
       about that command, and it is printed here so the run says what it removed. */
    const env = Object.assign({}, process.env, { CI: '1' });
    const removed = [];
    for (const name of (step && Array.isArray(step.envUnset) ? step.envUnset : [])) {
      if (Object.prototype.hasOwnProperty.call(env, name)) removed.push(name);
      delete env[name];
    }
    const entry = { command, ran, state: 'running', exitCode: null, ms: null, budgetMs: timeoutMs, startedAt: new Date().toISOString(), finishedAt: null, envUnset: removed };
    run.commands.push(entry);
    run.currentCommand = ran;
    run.currentCommandStartedAt = entry.startedAt;
    if (ran !== command) {
      const bound = /--sample=/.test(ran) ? { rows: run.healthSample } : { pages: run.pageBound };
      run.bounds.push(Object.assign({ command, ran }, bound));
      line(run, 'meta', 'bounded by the local runner: ' + command + '  ->  ' + ran);
    }
    if (removed.length) line(run, 'meta', 'unset for this command: ' + removed.join(', ') + ' - ' + ((step && step.envWhy) || 'the step declares them'));
    line(run, 'meta', '$ ' + ran);
    let child = null;
    try {
      /* detached: the command runs in its own process group, so a command that starts children of its
         own - npm test starting the test runner, a fetch starting a worker - can be stopped with all
         of them. Without it the budget kills the shell and the children keep the pipes open, so the
         run records a kill a minute after its own limit and work carries on behind a command that
         reads as stopped. */
      child = spawn('bash', ['-lc', ran], {
        cwd: root,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: true,
      });
    } catch (e) {
      entry.state = 'failed';
      entry.ms = 0;
      entry.finishedAt = new Date().toISOString();
      run.currentCommand = null;
      line(run, 'stderr', 'the command could not be started: ' + e.message);
      return resolve(entry);
    }
    let killed = false;
    const timer = setTimeout(() => {
      killed = true;
      line(run, 'stderr', 'stopped after ' + Math.round(timeoutMs / 1000) + 's: this command did not finish within the budget its step declares');
      /* The whole group, not the shell: killing bash alone leaves whatever it started running. */
      try { process.kill(-child.pid, 'SIGKILL'); } catch (e) { try { child.kill('SIGKILL'); } catch (e2) { /* already gone */ } }
    }, timeoutMs);
    const onData = (stream) => (buf) => {
      String(buf).split('\n').forEach((text) => { if (text.trim()) line(run, stream, text); });
    };
    child.stdout.on('data', onData('stdout'));
    child.stderr.on('data', onData('stderr'));
    child.on('error', (e) => line(run, 'stderr', 'the command failed to run: ' + e.message));
    child.on('close', (code) => {
      clearTimeout(timer);
      entry.exitCode = code;
      entry.ms = Date.now() - started;
      entry.finishedAt = new Date().toISOString();
      entry.state = code === 0 ? 'passed' : 'failed';
      run.currentCommand = null;
      run.currentCommandStartedAt = null;
      line(run, 'meta', 'exit ' + (code === null ? 'killed' : code) + ' · ' + (entry.ms / 1000).toFixed(1) + 's' + (killed ? ' · stopped at the time limit' : ''));
      resolve(entry);
    });
  });
}

/** Start a run for one step. A second press while it is running returns the run already going. */
function start(root, step, options) {
  const existing = [...runs.values()].find((r) => r.kind === 'step' && r.stepId === step.id && r.state === 'running');
  if (existing) return { run: existing, alreadyRunning: true };
  if (!step || !Array.isArray(step.commands) || !step.commands.length) {
    return { run: null, alreadyRunning: false, reason: 'This step has no command of its own to run: it reads files rather than writing them.' };
  }
  const run = newRun('step', { stepId: step.id, title: step.title, root: null, pageBound: (options && options.pageBound) || DEFAULT_PAGE_BOUND });
  const timeout = (options && options.timeoutMs) || step.budgetMs || STEP_TIMEOUT_MS;
  (async () => {
    for (const command of step.commands) {
      if (run.stopRequested) break;
      // eslint-disable-next-line no-await-in-loop
      const entry = await execOne(run, root, command, timeout, step);
      if (entry.state === 'failed') { run.state = 'failed'; break; }
    }
    if (run.stopRequested && run.state === 'running') {
      run.state = 'stopped';
      run.stopHonouredAt = new Date().toISOString();
      run.stopNote = 'stopped at the boundary between two commands of this step; nothing was running when it stopped.';
      line(run, 'meta', 'stopped: ' + run.stopNote);
    }
    if (run.state === 'running') run.state = 'passed';
    if (typeof step.closing === 'function' && run.state === 'passed') {
      let closing = '';
      try { closing = String(step.closing(run.lines) || ''); } catch (e) { closing = ''; }
      if (closing) { run.closing = closing; line(run, 'meta', closing); }
    }
    run.finishedAt = new Date().toISOString();
  })();
  return { run, alreadyRunning: false };
}

/* ------------------------------------------------------------------ the walk */

const reviewers = new Map();

function waitForReview(run) {
  return new Promise((resolve) => { reviewers.set(run.id, resolve); });
}

function releaseReview(run) {
  const resolve = reviewers.get(run.id);
  if (resolve) { reviewers.delete(run.id); resolve(); }
}

/**
 * The whole pipeline, one step after another.
 *
 * `options.reviewStepId` is the one point a person has to decide: the step that writes to the
 * database. The walk arrives at it, shows the rows it is about to write, and waits. The review is
 * the decision; the upload is what follows from it, in the same run, with no second press. A walk
 * started after that review has already been given does not wait, because the decision is already
 * made - which is the same rule, read at a different moment.
 */
function walk(root, steps, options) {
  const existing = [...runs.values()].find((r) => r.kind === 'walk' && r.state === 'running');
  if (existing) return { run: existing, alreadyRunning: true };
  const list = (steps || []).map((s) => ({ id: s.id, number: s.number, title: s.title, stageCount: s.stageCount || 0, commandCount: (s.walkCommands || s.commands || []).length, budgetMs: s.budgetMs || STEP_TIMEOUT_MS, budgetWhy: s.budgetWhy || '' }));
  const run = newRun('walk', {
    totalSteps: list.length,
    pageBound: (options && options.pageBound) || DEFAULT_PAGE_BOUND,
    reviewStepId: (options && options.reviewStepId) || null,
    reviewedAt: null,
    steps: list.map((s) => ({ id: s.id, number: s.number, title: s.title, stageCount: s.stageCount || 0, commandCount: s.commandCount || 0, budgetMs: s.budgetMs || STEP_TIMEOUT_MS, budgetWhy: s.budgetWhy || '', state: 'pending', commandsRun: 0, startedAt: null, finishedAt: null, note: '' })),
  });
  const reviewed = options && options.reviewed;

  (async () => {
    for (let i = 0; i < steps.length; i += 1) {
      const step = steps[i];
      const record = run.steps[i];
      if (run.stopRequested) break;
      const walkCommands = Array.isArray(step.walkCommands) && step.walkCommands.length ? step.walkCommands : step.commands;
      if (!Array.isArray(walkCommands) || !walkCommands.length) {
        record.state = 'skipped';
        record.note = 'no command of its own to run: it reads files rather than writing them';
        line(run, 'meta', 'step ' + step.number + ' ' + step.title + ': ' + record.note);
        continue;
      }
      /* The one decision a person makes. It happens before anything of this step runs, so the walk
         is waiting on a review rather than on a write. */
      if (run.reviewStepId === step.id && !reviewed && !run.reviewedAt) {
        run.state = 'waiting-review';
        run.currentStepId = step.id;
        record.state = 'waiting-review';
        line(run, 'meta', 'step ' + step.number + ' ' + step.title + ': waiting for the review of the result table');
        // eslint-disable-next-line no-await-in-loop
        await waitForReview(run);
        if (run.stopRequested) { record.state = 'stopped'; break; }
        run.state = 'running';
        record.state = 'running';
      }
      run.currentStepId = step.id;
      record.state = 'running';
      record.startedAt = new Date().toISOString();
      const stepLineStart = run.lines.length;
      let failed = false;
      for (const command of walkCommands) {
        if (run.stopRequested) { failed = false; record.state = 'stopped'; break; }
        // eslint-disable-next-line no-await-in-loop
        const entry = await execOne(run, root, command, step.budgetMs || STEP_TIMEOUT_MS, step);
        record.commandsRun += 1;
        if (entry.state === 'failed') { failed = true; record.state = 'failed'; break; }
      }
      record.finishedAt = new Date().toISOString();
      /* A step may say what its commands actually covered, and the gate does: a green that skipped
         the database suite has to read as one. The line is printed with the run's own output and kept
         on the step, so it is there wherever a person reads whether the step passed. */
      if (!failed && typeof step.closing === 'function') {
        let closing = '';
        try { closing = String(step.closing(run.lines.slice(stepLineStart)) || ''); } catch (e) { closing = ''; }
        if (closing) { record.note = closing; line(run, 'meta', 'step ' + step.number + ': ' + closing); }
      }
      if (record.state === 'stopped') { run.stopRequested = true; break; }
      if (failed) { run.state = 'failed'; run.finishedAt = record.finishedAt; break; }
      if (record.state === 'running') record.state = 'passed';
    }
    if (run.state === 'running' || run.state === 'waiting-review') {
      if (run.stopRequested) {
        run.state = 'stopped';
        run.stopHonouredAt = new Date().toISOString();
        run.stopNote = run.currentCommand
          ? 'stopped after "' + run.currentCommand + '" finished; that command was already running when the stop arrived, and a command is never killed halfway.'
          : 'stopped at a boundary: nothing was running when the stop arrived.';
        line(run, 'meta', 'stopped: ' + run.stopNote);
      } else {
        run.state = 'passed';
      }
    }
    run.currentCommand = null;
    run.currentCommandStartedAt = null;
    if (!run.finishedAt) run.finishedAt = new Date().toISOString();
  })();

  return { run, alreadyRunning: false };
}

/** The review that lets a waiting walk write to the database. */
function review(id) {
  const run = runs.get(id);
  if (!run) return null;
  run.reviewedAt = new Date().toISOString();
  const record = run.steps.find((s) => s.id === run.reviewStepId);
  if (record) record.note = 'reviewed at ' + run.reviewedAt;
  line(run, 'meta', 'reviewed: the result table was read and approved, so the upload follows from it');
  releaseReview(run);
  return run;
}

/**
 * Ask a run to stop. It returns at once with the run as it is: the caller reads `stopRequested` and
 * `currentCommand` to say what the stop is waiting for. A run waiting on a review has nothing
 * running, so its stop is honoured immediately - that is the one state where stopping is free.
 */
function requestStop(id) {
  const run = runs.get(id);
  if (!run) return null;
  if (run.state === 'waiting-review') {
    run.stopRequested = true;
    run.state = 'stopped';
    run.stopHonouredAt = new Date().toISOString();
    run.stopNote = 'stopped while waiting for the review: nothing was running, so nothing had to finish first.';
    const record = run.steps.find((s) => s.state === 'waiting-review');
    if (record) record.state = 'stopped';
    run.finishedAt = run.stopHonouredAt;
    line(run, 'meta', 'stopped: ' + run.stopNote);
    releaseReview(run);
    return run;
  }
  if (run.state !== 'running') return run;
  run.stopRequested = true;
  line(run, 'meta', run.currentCommand
    ? 'stop requested: waiting for "' + run.currentCommand + '" to finish, then this run stops before the next command'
    : 'stop requested: it will stop at the next boundary');
  return run;
}

function get(id) { return runs.get(id) || null; }
function forStep(stepId) {
  return [...runs.values()].filter((r) => r.stepId === stepId).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0] || null;
}

module.exports = { start, walk, review, requestStop, get, forStep, DEFAULT_PAGE_BOUND };
