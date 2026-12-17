'use strict';
/**
 * The source guard refuses a verified mark with nothing recorded behind it.
 *
 *   node --test tests/mark-source-guard.test.js
 *
 * scripts/ci/mark-source.js reads frontend/assets/logos/manifest.json and asks one question of
 * every drawn mark: is there a source recorded for this file, and if there is not, is it still
 * being called verified? On 9 December a pass verified codio-official.png on the strength of a row
 * that recorded no source, and the file was a Masterschool wordmark - the one thing a provenance
 * string exists to make impossible.
 *
 * Two states are refused, both only when they GROW: a mark verified with no source, and a drawn
 * mark with no manifest entry at all. The set that already existed when the check was written is
 * recorded by name in frontend/data/mark-source.json, because a check that is red on the tree it
 * ships with is a check people learn to skip.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const TOOL = path.join(ROOT, 'scripts', 'ci', 'mark-source.js');
const RECORD = path.join(ROOT, 'frontend', 'data', 'mark-source.json');
const { sourceProblems } = require(TOOL);

const record = (extra) => Object.assign({ sourcelessVerified: [], drawnWithNoManifestEntry: [] }, extra);
const who = new Map([['a-mark.png', ['provider one', 'provider two']]]);

test('the shipped record passes, and says how large the known set is', () => {
  const run = spawnSync(process.execPath, [TOOL, '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(run.status, 0, run.stderr);
  assert.match(run.stdout, /note: \d+ drawn mark\(s\) are already recorded as verified with no source/);
});

test('a mark verified with no source is refused, and the rows that draw it are named', () => {
  const measured = record({ sourcelessVerified: ['a-mark.png'] });
  const { fatal } = sourceProblems(measured, record({}), who);
  assert.ok(fatal.some((l) => l.includes('NO-SOURCE')), fatal.join('\n'));
  assert.ok(fatal.some((l) => l.includes('a-mark.png') && l.includes('provider one')), fatal.join('\n'));
});

test('a mark that was already sourceless does not fail the run, and is not hidden', () => {
  const measured = record({ sourcelessVerified: ['a-mark.png'] });
  const { fatal, notes } = sourceProblems(measured, record({ sourcelessVerified: ['a-mark.png'] }), who);
  assert.deepStrictEqual(fatal, []);
  assert.ok(notes.some((l) => l.includes('already recorded as verified with no source')), notes.join('\n'));
});

test('a drawn mark with no manifest entry is refused, and named', () => {
  const measured = record({ drawnWithNoManifestEntry: ['a-mark.png'] });
  const { fatal } = sourceProblems(measured, record({}), who);
  assert.ok(fatal.some((l) => l.includes('NO-ENTRY')), fatal.join('\n'));
  assert.ok(fatal.some((l) => l.includes('a-mark.png')), fatal.join('\n'));
});

test('a record older than the files is refused rather than quietly left alone', () => {
  const measured = record({});
  const stated = record({ sourcelessVerified: ['a-mark.png'] });
  const { fatal } = sourceProblems(measured, stated, who);
  assert.ok(fatal.some((l) => l.includes('STALE')), fatal.join('\n'));
});

test('end to end: a new verified-with-no-source entry turns the run red, and removing it turns it green', () => {
  const manifestPath = path.join(ROOT, 'frontend', 'assets', 'logos', 'manifest.json');
  const original = fs.readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(original);
  const drawn = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'provider-logos.json'), 'utf8'));
  const file = Object.values(drawn.byName || {})[0];
  const slug = Object.keys(manifest.provider_logos).find((k) => manifest.provider_logos[k].file === file) || 'zz-probe';
  const before = manifest.provider_logos[slug];
  manifest.provider_logos[slug] = Object.assign({}, before, {
    file,
    source: 'content verified: the row records no source for this file',
    verified: '2026-12-18',
  });
  try {
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
    const run = spawnSync(process.execPath, [TOOL, '--check'], { cwd: ROOT, encoding: 'utf8' });
    assert.notStrictEqual(run.status, 0, 'the run should fail on a newly sourceless verified mark');
    assert.match(run.stderr, /NO-SOURCE/);
    assert.match(run.stderr, new RegExp(file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  } finally {
    fs.writeFileSync(manifestPath, original);
  }
  const again = spawnSync(process.execPath, [TOOL, '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(again.status, 0, again.stderr);
});
