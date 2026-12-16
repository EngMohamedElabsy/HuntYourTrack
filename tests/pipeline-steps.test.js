'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const steps = require('../backend/lib/pipeline-steps');
const pipeline = require('../backend/lib/data-pipeline');
const github = require('../backend/lib/pipeline-github');

const state = steps.stepsState(ROOT);

test('every stage parsed from the workflow is placed in exactly one step', () => {
  const workflow = pipeline.pipelineState(ROOT).stages.map((s) => s.name);
  const placed = state.steps.reduce((acc, s) => acc.concat(s.stages.map((x) => x.name)), []);
  assert.strictEqual(placed.length, new Set(placed).size, 'a stage is claimed by two steps');
  workflow.forEach((name) => assert.ok(placed.includes(name), `stage not in any step: ${name}`));
  assert.strictEqual(state.summary.unplacedStages, 0);
});

test('the steps are numbered in the order the pipeline runs them', () => {
  state.steps.forEach((step, index) => assert.strictEqual(step.number, index + 1));
  const order = state.steps.reduce((acc, s) => acc.concat(s.stages.map((x) => x.number)), []);
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i] > order[i - 1], 'stages are out of workflow order across steps');
});

test('a step that leaves nothing behind says so instead of showing a zero', () => {
  const setup = state.steps.find((s) => s.id === 'setup');
  assert.strictEqual(setup.figures.length, 0);
  assert.match(setup.note, /nothing in the tree/i);
  const old = state.steps.find((s) => s.id === 'old');
  assert.ok(old.figures.length > 0, 'the stale step reads the comparison and the jobs file');
});

test('no runnable command can change a committed file', () => {
  const all = state.steps.reduce((acc, s) => acc.concat(s.commands), []);
  assert.ok(all.length > 0);
  all.forEach((command) => {
    assert.ok(!/--raise\b/.test(command), `the button would run a floor raise: ${command}`);
    assert.ok(!/^\s*git\s+(commit|push|add)\b/.test(command), `the button would run git: ${command}`);
    assert.ok(!/--write\b/.test(command), `the button would write: ${command}`);
  });
  const held = state.steps.reduce((acc, s) => acc.concat(s.heldBack || []), []);
  assert.ok(held.some((h) => /--(raise|sync)/.test(h.command)), 'the floor raise is held back and named');
  assert.ok(held.some((h) => /git commit/.test(h.command)), 'the commit is held back and named');
  assert.ok(held.every((h) => h.why && h.why.length > 20), 'every held-back command says why');
});

test('the counts step runs the counts check and nothing that writes', () => {
  const counts = state.steps.find((s) => s.id === 'counts');
  /* This used to pin the whole command line, so adding an argument to the check - the merge report,
   * the archive report - failed a test whose subject is that the step only reads. What matters is
   * that every command here is the check itself and that none of them writes. */
  assert.ok(counts.commands.length > 0, 'the counts step runs something');
  counts.commands.forEach((command) => {
    assert.match(command, /^node scripts\/ci\/verify-data-counts\.js(\s|$)/, `the counts step runs the counts check: ${command}`);
    assert.ok(!/--(raise|sync|write)\b/.test(command), `the counts step would write: ${command}`);
  });
  assert.ok(counts.heldBack.some((h) => /--(raise|sync)/.test(h.command)));
});

test('every figure a step shows comes with a value and a label', () => {
  state.steps.forEach((step) => {
    step.figures.forEach((f) => {
      assert.ok(f.label && typeof f.label === 'string', 'a figure has no label');
      assert.notStrictEqual(f.value, undefined);
      assert.notStrictEqual(f.value, null);
    });
  });
});

test('without a token the GitHub runner says which variable to set, and asks GitHub nothing', async () => {
  const saved = { t: process.env.GITHUB_TOKEN, g: process.env.GH_TOKEN, a: process.env.GITHUB_API_TOKEN };
  delete process.env.GITHUB_TOKEN;
  delete process.env.GH_TOKEN;
  delete process.env.GITHUB_API_TOKEN;
  const realFetch = global.fetch;
  let asked = 0;
  global.fetch = async () => { asked += 1; throw new Error('the runner asked GitHub with no credential to ask with'); };
  try {
    const repo = github.repoOf(ROOT);
    assert.ok(repo === null || /^[^/]+\/[^/]+$/.test(repo), 'the repository is a name or nothing');
    /* A missing credential is a state the console renders, not a refusal and never a payment error.
     * Without a token these reads would come from the anonymous allowance of 60 requests an hour,
     * which one console view (a page of runs, a page of jobs, a counts file per run) spends by
     * itself - so the runner asks nothing and says which variable turns the card on. */
    const out = await github.runs(ROOT, 3);
    assert.strictEqual(out.configured, false);
    assert.match(out.reason, /GITHUB_TOKEN/);
    assert.strictEqual(out.ok, undefined, 'a state is not a failed read');
    assert.deepEqual(out.runs, [], 'no invented run');
    const jobs = await github.jobs(ROOT, 1);
    assert.strictEqual(jobs.configured, false);
    assert.match(jobs.reason, /GITHUB_TOKEN/);
    const log = await github.jobLog(ROOT, '1', '1');
    assert.strictEqual(log.configured, false);
    assert.match(log.reason, /GITHUB_TOKEN/);
    assert.strictEqual(log.text, '', 'no invented log');
    assert.strictEqual(asked, 0, 'the runner asked GitHub with no credential to ask with');
  } finally {
    global.fetch = realFetch;
    if (saved.t) process.env.GITHUB_TOKEN = saved.t;
    if (saved.g) process.env.GH_TOKEN = saved.g;
    if (saved.a) process.env.GITHUB_API_TOKEN = saved.a;
  }
});

/* The gate's only call to a host outside the machine has to carry a deadline. Without one a stall
 * in CI holds the step open until the job is killed - measured on 2026-12-12, ten consecutive runs
 * had npm test cancelled at ~19.5 minutes and the browser suite skipped, so the gate reported
 * nothing about the site at all. This asserts the deadline is on the request and that expiry is a
 * sentence a reader can act on, not a hang and not a stack trace. */
test('a GitHub read that never answers gives up with a sentence, not a hang', async () => {
  const savedFetch = global.fetch;
  const savedMs = process.env.GITHUB_API_TIMEOUT_MS;
  process.env.GITHUB_API_TIMEOUT_MS = '40';
  let carriedDeadline = false;
  /* AbortSignal.timeout's timer is unref'd, so a stub that opens no handle would let the process
     exit before the deadline fires. This keeps the loop alive for the length of the assertion,
     the way a real in-flight request would. */
  const keepAlive = setTimeout(() => {}, 2000);
  global.fetch = (url, opts) => new Promise((resolve, reject) => {
    carriedDeadline = Boolean(opts && opts.signal);
    const signal = opts && opts.signal;
    if (signal) {
      signal.addEventListener('abort', () => {
        const e = new Error('The operation was aborted');
        e.name = 'TimeoutError';
        reject(e);
      });
    }
  });
  try {
    await assert.rejects(
      () => github.ask('https://api.github.com/repos/example/example/actions/runs'),
      /did not answer within 40ms/,
      'a read with no answer has to end in a sentence',
    );
    assert.ok(carriedDeadline, 'the request carries a deadline at all');
  } finally {
    clearTimeout(keepAlive);
    global.fetch = savedFetch;
    if (savedMs === undefined) delete process.env.GITHUB_API_TIMEOUT_MS;
    else process.env.GITHUB_API_TIMEOUT_MS = savedMs;
  }
});

test('the shipped run report carries the same steps the live server serves', () => {
  const rep = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/run-report.json'), 'utf8'));
  assert.ok(rep.steps, 'the shipped report has no steps block');
  assert.strictEqual(rep.steps.steps.length, state.steps.length);
  assert.deepStrictEqual(rep.steps.steps.map((s) => s.id), state.steps.map((s) => s.id));
  assert.strictEqual(rep.steps.summary.stages, state.summary.stages);
});
