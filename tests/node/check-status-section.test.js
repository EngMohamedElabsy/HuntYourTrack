'use strict';
/**
 * The admin console's Tests section, and the record it reads.
 *
 * Two things are load-bearing here and both are about honesty rather than layout: the page
 * must never show a verdict GitHub did not report, and it must always be able to say when it
 * last knew. So the tests hold the normalisation (an unreported result is "not recorded", not
 * a pass), the shape of the record, and the fact that the section reads a file rather than
 * asking GitHub from the browser.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const READ = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/* Only the Tests section, never the whole page: tests/page-assert-hang.test.js holds that a
   whole page must not be handed to an assertion, because a failure formats it. */
function testsSection() {
  const page = READ('frontend/pages/admin.html');
  const start = page.indexOf('data-ws-section="test"');
  assert.notStrictEqual(start, -1, 'the console has a Tests section');
  const end = page.indexOf('</section>', start);
  return page.slice(start, end === -1 ? page.length : end);
}
const { CHECKS, normalise, build, serialise } = require('../../scripts/ci/write-check-status.js');

test('the record carries ten checks, each with a name the row can print', () => {
  assert.strictEqual(CHECKS.length, 10, 'the console lists the ten checks the repository runs');
  for (const check of CHECKS) {
    assert.ok(check.id && check.name, `${check.id} says what it is`);
    assert.ok(check.verifies, `${check.id} still documents what it does, for whoever reads this file`);
  }
  const ids = CHECKS.map((c) => c.id);
  assert.strictEqual(new Set(ids).size, ids.length, 'no check is listed twice');
});

test('the ten are the pipeline jobs that exist, not invented ones', () => {
  const ci = READ('.github/workflows/ci.yml');
  const jobs = ['changes', 'code-standards', 'security-audit', 'browser-suites', 'team-metrics',
    'quality-gate-signoff', 'data-path', 'node-tests', 'full-mode-boot'];
  for (const job of jobs) {
    assert.match(ci, new RegExp(`^  ${job}:$`, 'm'), `${job} is a job in ci.yml`);
    assert.ok(CHECKS.some((c) => c.id === job), `${job} is on the page`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, '.github/workflows/stack-smoke.yml')), 'the stack smoke exists');
  assert.ok(CHECKS.some((c) => c.id === 'stack-smoke'), 'the stack smoke is on the page');
});

test('four states, and a result GitHub did not report is never a pass', () => {
  /* The vocabulary is four words because a reader has to tell a state apart at a glance; eight
     is what the API can express and no screen shows them. */
  assert.strictEqual(normalise('success'), 'passed');
  assert.strictEqual(normalise('failure'), 'failed');
  assert.strictEqual(normalise('in_progress'), 'running');
  assert.strictEqual(normalise('queued'), 'running', 'queued is running that has not begun');
  assert.strictEqual(normalise('cancelled'), 'skipped');
  assert.strictEqual(normalise('timed_out'), 'skipped');
  assert.strictEqual(normalise('skipped'), 'skipped');
  assert.strictEqual(normalise(''), 'skipped');
  assert.strictEqual(normalise(undefined), 'skipped');
  assert.strictEqual(normalise('nonsense'), 'skipped', 'an unknown value claims the least it can');
  const words = new Set(['passed', 'failed', 'running', 'skipped']);
  for (const value of ['success', 'failure', 'queued', 'cancelled', 'stale', '', 'nonsense']) {
    assert.ok(words.has(normalise(value)), `${value} folds into one of the four`);
  }
});

test('the record states the time of the run it describes', () => {
  process.env.CHECKS = JSON.stringify([{ id: 'node-tests', result: 'success' }]);
  const record = build('2026-12-16T12:00:00.000Z');
  assert.strictEqual(record.runAt, '2026-12-16T12:00:00.000Z');
  assert.strictEqual(record.checks.length, 10);
  assert.strictEqual(record.checks.find((c) => c.id === 'node-tests').result, 'passed');
  assert.strictEqual(record.checks.find((c) => c.id === 'full-mode-boot').result, 'skipped',
    'a check this run did not report is the grey tick, not a verdict');
  const parsed = JSON.parse(serialise(record));
  assert.strictEqual(parsed.runAt, record.runAt, 'the time survives being written down');
  delete process.env.CHECKS;
});

test('the console offers the section and reads the record instead of GitHub', () => {
  const section = testsSection();
  assert.match(section, /\.\.\/data\/check-status\.json/, 'it reads the recorded file');
  assert.doesNotMatch(section, /api\.github\.com/, 'the browser never asks GitHub');
  assert.match(section, /Last recorded run:/, 'the page can say when it last knew');
  assert.match(section, /No run has been recorded yet/, 'an empty record says so instead of passing');
  assert.match(section, /Skipped/, 'a run that decided nothing has a word of its own');
  assert.match(section, /hyt-ck-tick/, 'the row draws the history, not a sentence about it');
  assert.doesNotMatch(section, /What it verified/, 'the prose column is gone');
  /* NOT in the dock, and that is the owner's decision of 23 December rather than an oversight: "we'll
     have pipeline, data pipeline, beside it testing, so the results show right away and it is
     ordered" (frontend/js/admin-groups.js, beside the pipeline group). The section opens from a chip
     in the Pipeline section's bar, because a page that only reads what the run wrote does not need a
     route of its own two places away from the run; the dock tile it used to have was removed in
     9bd18607. What this holds is that the section is reachable at all - a record nobody can open is
     the fault this test exists for - so it is the chip that has to exist. */
  const groups = READ('frontend/js/admin-groups.js');
  assert.match(groups, /\{ key: 'pipeline'[\s\S]*?\{ id: 'test', label: 'Testing' \}/, 'the section is offered beside the pipeline');
});

test('the shipped record is a real one and says nothing it cannot know', () => {
  const record = JSON.parse(READ('frontend/data/check-status.json'));
  assert.strictEqual(record.checks.length, 10);
  for (const check of record.checks) {
    assert.ok(['passed', 'failed', 'running', 'skipped'].includes(check.result),
      `${check.id} carries one of the four states the page knows how to print`);
    assert.ok(Array.isArray(check.history), `${check.id} carries a history for the strip`);
  }
});

/* The record is what the console draws its state from, so what it carries is load-bearing: a
 * check without a duration, a log address or a history is a check the page can only describe in
 * words, and words are what the section is being taken away from. */
test('a check carries when it ran, how long it took and where its log is', () => {
  process.env.CHECKS = JSON.stringify([{ id: 'node-tests', result: 'success' }]);
  const record = build('2026-12-16T12:00:00.000Z', null, [{
    name: '🧩 7. Node test suite',
    conclusion: 'success',
    started_at: '2026-12-16T11:58:00Z',
    completed_at: '2026-12-16T11:59:17Z',
    html_url: 'https://github.com/o/r/actions/runs/1/job/2'
  }], null);
  const node = record.checks.find((c) => c.id === 'node-tests');
  assert.strictEqual(node.result, 'passed');
  assert.strictEqual(node.durationMs, 77000, 'the duration is the job, not the wall clock');
  assert.strictEqual(node.ranAt, '2026-12-16T11:59:17Z');
  assert.strictEqual(node.logUrl, 'https://github.com/o/r/actions/runs/1/job/2');
  assert.deepStrictEqual(node.history, [{ at: '2026-12-16T11:59:17Z', result: 'passed' }]);
  /* A check whose job this run did not report is not given a duration, a log or a tick. */
  const boot = record.checks.find((c) => c.id === 'full-mode-boot');
  assert.strictEqual(boot.result, 'skipped', 'a check this run did not report claims the least');
  assert.strictEqual(boot.durationMs, null);
  assert.strictEqual(boot.logUrl, null);
  /* One grey tick, because a run that reported nothing for this check is still a run the strip
     has to show as "no run" rather than leaving a gap that reads as "nothing to report". */
  assert.deepStrictEqual(boot.history, [{ at: null, result: 'skipped' }]);
  delete process.env.CHECKS;
});

test('the history is merged into what the file held, and stops at twenty', () => {
  process.env.CHECKS = JSON.stringify([{ id: 'changes', result: 'success' }]);
  const previous = {
    checks: [{
      id: 'changes',
      history: Array.from({ length: 20 }, (_, i) => ({ at: `2026-12-15T0${i % 10}:00:00Z`, result: 'passed' }))
    }]
  };
  const record = build('2026-12-16T12:00:00.000Z', previous, [{
    name: '🧭 0. Which paths changed',
    started_at: '2026-12-16T11:59:00Z',
    completed_at: '2026-12-16T11:59:11Z',
    html_url: 'https://github.com/o/r/actions/runs/9/job/9'
  }], null);
  const changes = record.checks.find((c) => c.id === 'changes');
  assert.strictEqual(changes.history.length, 20, 'twenty runs, never more');
  assert.deepStrictEqual(changes.history[19], { at: '2026-12-16T11:59:11Z', result: 'passed' },
    'the newest run is the last tick');
  assert.strictEqual(record.historyLimit, 20, 'the page reads the limit rather than hard-coding one');

  /* The same run written twice - a re-run of this job, or a hand-run of the script - is one tick. */
  const twice = build('2026-12-16T12:05:00.000Z', record, [{
    name: '🧭 0. Which paths changed',
    started_at: '2026-12-16T11:59:00Z',
    completed_at: '2026-12-16T11:59:11Z',
    html_url: 'https://github.com/o/r/actions/runs/9/job/9'
  }], null);
  assert.strictEqual(twice.checks.find((c) => c.id === 'changes').history.length, 20,
    'the same run is not drawn twice');
  delete process.env.CHECKS;
});
