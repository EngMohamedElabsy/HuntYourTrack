'use strict';

/**
 * The local runner: press a button on this machine and the step runs here.
 *
 * It runs the commands the workflow itself declares for that step's stages, in the order the
 * workflow runs them, in the checkout the server was started from. No command, path, flag or
 * argument comes from the browser: the request names a step id, and the step's commands come from
 * the workflow file that is already on disk.
 *
 * Output is kept as it arrives so the page can show what the step is doing while it does it.
 * A run is in memory only: restart the server and the record is gone, which is why the page also
 * says where the durable record lives.
 */

const { spawn } = require('child_process');

const MAX_LINES = 600;
const STEP_TIMEOUT_MS = 240000;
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

function execOne(run, root, command, timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const entry = { command, state: 'running', exitCode: null, ms: null };
    run.commands.push(entry);
    line(run, 'meta', '$ ' + command);
    let child = null;
    try {
      child = spawn('bash', ['-lc', command], {
        cwd: root,
        env: Object.assign({}, process.env, { CI: '1' }),
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      entry.state = 'failed';
      entry.ms = 0;
      line(run, 'stderr', 'the command could not be started: ' + e.message);
      return resolve(entry);
    }
    let killed = false;
    const timer = setTimeout(() => {
      killed = true;
      line(run, 'stderr', 'stopped after ' + Math.round(timeoutMs / 1000) + 's: this step did not finish in time');
      try { child.kill('SIGKILL'); } catch (e) { /* already gone */ }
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
      entry.state = code === 0 ? 'passed' : 'failed';
      line(run, 'meta', 'exit ' + (code === null ? 'killed' : code) + ' · ' + (entry.ms / 1000).toFixed(1) + 's' + (killed ? ' · stopped at the time limit' : ''));
      resolve(entry);
    });
  });
}

/** Start a run for one step. A second press while it is running returns the run already going. */
function start(root, step, options) {
  const existing = [...runs.values()].find((r) => r.stepId === step.id && r.state === 'running');
  if (existing) return { run: existing, alreadyRunning: true };
  if (!step || !Array.isArray(step.commands) || !step.commands.length) {
    return { run: null, alreadyRunning: false, reason: 'This step has no command of its own to run: it reads files rather than writing them.' };
  }
  counter += 1;
  const run = {
    id: 'run-' + Date.now().toString(36) + '-' + counter,
    stepId: step.id,
    title: step.title,
    state: 'running',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    commands: [],
    lines: [],
    root: null,
  };
  runs.set(run.id, run);
  const timeout = (options && options.timeoutMs) || STEP_TIMEOUT_MS;
  (async () => {
    for (const command of step.commands) {
      // eslint-disable-next-line no-await-in-loop
      const entry = await execOne(run, root, command, timeout);
      if (entry.state === 'failed') { run.state = 'failed'; break; }
    }
    if (run.state === 'running') run.state = 'passed';
    run.finishedAt = new Date().toISOString();
    const ids = [...runs.keys()];
    while (ids.length > KEEP_RUNS) { runs.delete(ids.shift()); }
  })();
  return { run, alreadyRunning: false };
}

function get(id) { return runs.get(id) || null; }
function forStep(stepId) {
  return [...runs.values()].filter((r) => r.stepId === stepId).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0] || null;
}

module.exports = { start, get, forStep };
