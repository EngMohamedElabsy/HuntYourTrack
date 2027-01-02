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

test('the settle ends by counting the files it has just settled', () => {
  /* counts.json is a count over the shipped files, and the export is not the last hand to touch
     them: the closure passes run after it and take rows out. On 2 January 2027 run #86 committed
     nothing because the guard found "drawableInternships: counts.json and the files it counts
     disagree (324 vs 317)" - the export counted 324, the closure pass removed seven, and nothing
     wrote the number back. The count belongs to the settle, after every step that can change a
     counted file, or it is a figure describing a list that no longer exists. */
  const { STEPS: derived } = require('../../scripts/build/rebuild-derived');
  const counting = derived.filter((step) => String(step.writes || '').includes('frontend/data/counts.json'));
  assert.strictEqual(counting.length, 1, 'exactly one derived step writes counts.json');
  assert.strictEqual(derived[derived.length - 1].name, counting[0].name,
    'counts.json must be written last, after every derived file it counts has been rewritten');
  assert.ok(/write-counts\.js/.test(counting[0].command.join(' ')),
    'the count is produced by scripts/build/write-counts.js, the same producer the export calls');
});

test('the run record is written after the pass that closes postings, and before the settle', () => {
  /* The record used to be written above the closure pass, so it described a catalogue the pass then
     changed: on 2 January the record and counts.json carried the same seven-row gap. It has to be
     after the closure pass for the numbers to be true, and before the settle because the settle
     renders the page from it. */
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'daily-catalog-sync.yml'), 'utf8');
  const closure = workflow.indexOf('name: Every closed posting has two answers');
  const record = workflow.indexOf("name: Write this run's record");
  const settle = workflow.indexOf('name: Settle every file derived from the data');
  assert.ok(closure > -1 && record > -1 && settle > -1, 'the three steps are named in the nightly');
  assert.ok(closure < record, 'the run record is written before the closure pass, so it records rows the pass removes');
  assert.ok(record < settle, 'the settle renders the page from the record, so the record has to be written first');
});
