'use strict';
/**
 * One command settles the tree, and the nightly calls that command.
 *
 * The fault this guards: eight files derived from the data went stale in one change on 22 December
 * 2026, each with a builder that was called by one step inside the nightly workflow and nowhere
 * else. A rule that names eight files rots; a rule that names one command does not, so the command
 * has to keep covering the builders and the workflow has to keep calling the command.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { STEPS } = require('../../scripts/build/data-settle');
const root = path.resolve(__dirname, '..', '..');

test('the settle runs the four builders, in the order that works', () => {
  const scripts = STEPS.map((step) => step.args[0]);
  assert.deepStrictEqual(scripts, [
    'scripts/build/rebuild-derived.js',
    'scripts/ci/recompute-jobs-meta.js',
    'scripts/ci/run-report.js',
    'scripts/ci/render-readme-counts.js',
  ], 'the settle covers the derived rebuild, the jobs meta, the run report and the README paragraph, in that order');
  STEPS.forEach((step) => {
    assert.ok(fs.existsSync(path.join(root, step.args[0])), `${step.name} names a builder that is not in the tree: ${step.args[0]}`);
  });
});

test('the run report is rendered from its record, never probed, when it settles', () => {
  const report = STEPS.find((step) => step.args[0] === 'scripts/ci/run-report.js');
  assert.ok(report.args.includes('--render'),
    'a settle must render the report from the run record; without --render it probes the network and is not a settle');
});

test('the nightly calls the settle instead of the builders one at a time', () => {
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'daily-catalog-sync.yml'), 'utf8');
  /* the fold moved the settle into scripts/build/, and the nightly calls the new path */
  assert.ok(/node scripts\/build\/data-settle\.js/.test(workflow), 'the nightly does not call the settle command');
  assert.ok(!/run: node scripts\/build\/rebuild-derived\.js/.test(workflow),
    'the nightly still calls rebuild-derived directly, so the sequence has two definitions that can drift');
  assert.ok(!/run: node scripts\/ci\/run-report\.js\s*$/.test(workflow),
    'the nightly still writes the run report itself rather than through the settle');
});
