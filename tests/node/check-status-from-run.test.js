/* The record is written by a workflow that runs after ci.yml finishes, so the conclusions are read
 * back from the finished run's jobs instead of from `needs.*`.
 *
 * That indirection has one failure mode worth a test: a job renamed in ci.yml stops matching its
 * phrase, and the console records "not recorded" for a check that ran perfectly well. The phrases are
 * therefore held against ci.yml itself, and the ids against the ones the page draws.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { CHECKS, checksFromJobs, fold } = require('../../scripts/ci/check-status-from-run');
const { CHECKS: PAGE } = require('../../scripts/ci/write-check-status');

const ROOT = require('../paths').ROOT;
const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf-8');
const jobNames = ci.split('\n').filter((line) => /^    name: /.test(line)).map((line) => line.replace(/^    name: /, '').replace(/^"|"$/g, ''));

test('every phrase finds exactly one job in ci.yml', () => {
  for (const check of CHECKS) {
    const found = jobNames.filter((name) => name.includes(check.match));
    assert.strictEqual(found.length, 1, `${check.id}: "${check.match}" matches ${found.length} job(s) in ci.yml: ${found.join(' | ')}`);
  }
});

test('the checks recorded are the checks the console draws', () => {
  const page = PAGE.map((check) => check.id);
  for (const check of CHECKS) assert.ok(page.includes(check.id), `${check.id} is on the page`);
  assert.deepStrictEqual(CHECKS.map((c) => c.id), page.filter((id) => id !== 'stack-smoke'), 'in the page order, without the stack smoke');
});

test('the worst conclusion of a check wins', () => {
  assert.strictEqual(fold(['success', 'failure']), 'failure');
  assert.strictEqual(fold(['success', 'timed_out']), 'timed_out');
  assert.strictEqual(fold(['success', 'cancelled']), 'cancelled');
  assert.strictEqual(fold(['success', 'success']), 'success');
  assert.strictEqual(fold(['skipped', 'skipped']), 'skipped');
  assert.strictEqual(fold([]), '', 'a check that did not run is not a pass');
});

test('a sharded check folds its shards into one answer', () => {
  const jobs = [
    { name: '🧪 3. Playwright shard 1 of 6', conclusion: 'success' },
    { name: '🧪 3. Playwright shard 2 of 6', conclusion: 'success' },
    { name: '🧪 3. Playwright Browser Smoke Suite', conclusion: 'success' },
    { name: '🧩 7. Node test suite', conclusion: 'failure' },
  ];
  const byId = Object.fromEntries(checksFromJobs(jobs).map((check) => [check.id, check.result]));
  assert.strictEqual(byId['browser-suites'], 'success', 'the shards do not answer for the gate');
  assert.strictEqual(byId['node-tests'], 'failure');
  assert.strictEqual(byId['data-path'], '', 'a job that did not run is not recorded');
});

test('a job still running is not recorded as passed', () => {
  const byId = Object.fromEntries(checksFromJobs([{ name: '🗄️ 6. Data Path (database -> frontend/data)', conclusion: null }]).map((check) => [check.id, check.result]));
  assert.strictEqual(byId['data-path'], '');
});
