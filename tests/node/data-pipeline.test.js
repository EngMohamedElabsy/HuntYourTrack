'use strict';
/*
 * The admin console's Data pipeline section has one job it must not fail: it shows the pipeline
 * that actually runs, with numbers that actually exist, and says so where it has nothing.
 *
 * Three ways it could quietly stop being true, and one assertion for each:
 *
 *   - the stage list drifts from the workflow. The list is parsed from
 *     .github/workflows/daily-catalog-sync.yml, so this compares the two: every step in the file
 *     appears, in order, with the same name, and a step added to the workflow shows up as a step
 *     the console has no reader for rather than vanishing from a list written by hand;
 *   - a row names a file that is not there. Every stage's file has to exist in this checkout, and
 *     when it does not the row has to say so;
 *   - a shipped data file has no provenance row. Every file in frontend/data appears in the table,
 *     and one with no declared producer is named as such instead of being dropped.
 *
 * The two checks the console can run are run by the route, not here; what is asserted here is that
 * the scripts it names are the repository's own and are present.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const pipeline = require('../../backend/lib/data-pipeline');

const ROOT = require('../paths').ROOT;

/* One read of the pipeline state for the five tests that ask for it. pipelineState() walks the
 * workflow, the run report and every provenance row, and it costs 2.4 seconds; five tests each
 * called it, so this file spent twelve seconds reading the same tree five times. The state is read
 * once and shared. Nothing in these tests writes to it - each reads stages, verdicts or provenance
 * rows and asserts - and the one test that builds a state for another root still calls
 * pipelineState() itself. */
let rootState = null;
const stateOfRoot = () => (rootState || (rootState = pipeline.pipelineState(ROOT)));

test('every step in the workflow is a stage, in order, with the workflow\'s own name', () => {
  const text = fs.readFileSync(path.join(ROOT, pipeline.WORKFLOW_FILE), 'utf8');
  const parsed = pipeline.parseWorkflow(text);
  const state = stateOfRoot();
  assert.ok(parsed.length >= 10, `the workflow parses to ${parsed.length} step(s), which is too few to be the run`);
  assert.deepStrictEqual(state.stages.map((s) => s.name), parsed.map((s) => s.name));
  assert.deepStrictEqual(state.stages.map((s) => s.number), parsed.map((s) => s.number));
});

test('the steps the console has no reader for are marked as such, never silently dropped', () => {
  const state = stateOfRoot();
  for (const stage of state.stages) {
    if (stage.known) continue;
    assert.strictEqual(stage.verdict.state, 'unknown', `${stage.name} is not known to this console and has to say so`);
    assert.match(stage.verdict.note, /no reader/);
  }
});

test('every stage names the file that performs it, and the row says whether that file is here', () => {
  const state = stateOfRoot();
  for (const stage of state.stages) {
    assert.ok(stage.file, `${stage.name} names no file`);
    assert.strictEqual(stage.fileExists, fs.existsSync(path.join(ROOT, stage.file)), `${stage.name}: ${stage.file}`);
    assert.ok(stage.fileExists, `${stage.name} names ${stage.file}, which is not in this checkout`);
  }
});

test('a stage that leaves no record says so instead of showing a zero', () => {
  const state = stateOfRoot();
  const floor = state.stages.find((s) => /below the floor/.test(s.name));
  assert.ok(floor, 'the floor check is one of the stages');
  assert.strictEqual(floor.verdict.state, 'none');
  assert.match(floor.verdict.note, /Press Verify now/);
  assert.strictEqual(floor.lastRanAt, null, 'a check that keeps no file cannot claim a time it ran');
});

test('every shipped data file has a provenance row, and one without a producer says so', () => {
  const state = stateOfRoot();
  const listed = new Set(state.provenance.map((row) => row.file));
  const shipped = fs.readdirSync(path.join(ROOT, 'frontend', 'data'))
    .filter((name) => /\.(json|csv)$/.test(name) || name === 'descriptions' || name === 'job-descriptions');
  for (const name of shipped) {
    assert.ok(listed.has(name), `${name} ships in frontend/data and has no provenance row`);
  }
  for (const row of state.provenance) {
    if (row.declared) continue;
    assert.strictEqual(row.writer, 'no producer recorded', `${row.file} has no producer and has to say so`);
  }
});

test('the run report the console reads with no server is the one the pipeline writes', () => {
  const shipped = path.join(ROOT, 'frontend', 'data', 'run-report.json');
  const registry = path.join(ROOT, 'database', 'registry', 'run-report.json');
  assert.ok(fs.existsSync(shipped), 'frontend/data/run-report.json is missing: the console has nothing to read offline');
  assert.strictEqual(fs.readFileSync(shipped, 'utf8'), fs.readFileSync(registry, 'utf8'),
    'the two copies of run-report.json differ; scripts/ci/run-report.js writes both from one string');
  const doc = JSON.parse(fs.readFileSync(shipped, 'utf8'));
  assert.ok(doc.pipeline && Array.isArray(doc.pipeline.stages), 'the shipped record carries no pipeline block');
  assert.ok(doc.pipeline.stages.length >= 10, 'the shipped record carries no stage list');
});

test('the checks the console runs are the repository\'s own scripts, and they are present', () => {
  assert.strictEqual(pipeline.VERIFIABLE.length, 2);
  for (const check of pipeline.VERIFIABLE) {
    assert.ok(fs.existsSync(path.join(ROOT, check.file)), `${check.file} is named by the console and is not here`);
    assert.ok(check.args.every((arg) => /^--[a-z-]+$/.test(arg)), 'a check may only carry its own flags, never a path');
  }
});

test('source is served only for the files the console names', () => {
  assert.ok(pipeline.sourceOf(ROOT, 'scripts/ci/data-floor.js'));
  assert.ok(pipeline.sourceOf(ROOT, pipeline.WORKFLOW_FILE));
  assert.strictEqual(pipeline.sourceOf(ROOT, 'backend/config/env.js'), null, 'a file the console does not name is refused');
  assert.strictEqual(pipeline.sourceOf(ROOT, '../../etc/passwd'), null);
  assert.strictEqual(pipeline.sourceOf(ROOT, 'frontend/data/../../.env.example'), null);
});

test('a workflow step this console does not know still appears, with no invented numbers', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-'));
  fs.mkdirSync(path.join(root, '.github', 'workflows'), { recursive: true });
  fs.mkdirSync(path.join(root, 'frontend', 'data'), { recursive: true });
  fs.writeFileSync(path.join(root, '.github', 'workflows', 'daily-catalog-sync.yml'), [
    'jobs:',
    '  sync:',
    '    steps:',
    '      - name: Stop if the fetch fell below the floor',
    '        run: node scripts/ci/data-floor.js --check',
    '      - name: A step somebody adds next month',
    '        run: node scripts/somewhere/new.js',
  ].join('\n'));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ scripts: {} }));
  fs.writeFileSync(path.join(root, 'frontend', 'data', 'unknown-file.json'), JSON.stringify([{ a: 1 }]));

  const state = pipeline.pipelineState(root);
  assert.strictEqual(state.stages.length, 2);
  const unknown = state.stages[1];
  assert.strictEqual(unknown.known, false);
  assert.strictEqual(unknown.verdict.state, 'unknown');
  assert.strictEqual(unknown.counts, null, 'a step with no reader gets no counts');
  assert.strictEqual(unknown.file, 'scripts/somewhere/new.js', 'the command names the file even when the step is unknown');
  assert.strictEqual(unknown.fileExists, false, 'and the row says the file is not in this checkout');

  const orphan = state.provenance.find((row) => row.file === 'unknown-file.json');
  assert.ok(orphan, 'a shipped file with no declared producer is still listed');
  assert.strictEqual(orphan.declared, false);
  assert.strictEqual(orphan.writer, 'no producer recorded');
  fs.rmSync(root, { recursive: true, force: true });
});
