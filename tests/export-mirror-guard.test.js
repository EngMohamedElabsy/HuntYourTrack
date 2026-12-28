'use strict';
/*
 * The export writes providers.json to frontend/data and to database/registry from one built text.
 * A checkout where the two already disagree is a checkout that will produce a green build from a
 * half-edited pair, so the export refuses to start. This proves the refusal, on a deliberately
 * mismatched pair, without a database.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { mirrorDrift, firstDifference } = require('../backend/lib/export-mirrors');

function workspace(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-guard-'));
  const shipped = path.join(dir, 'providers.json');
  const mirror = path.join(dir, 'registry', 'providers.json');
  fs.mkdirSync(path.dirname(mirror), { recursive: true });
  if (files.shipped !== undefined) fs.writeFileSync(shipped, files.shipped);
  if (files.mirror !== undefined) fs.writeFileSync(mirror, files.mirror);
  return { shipped, mirror, pair: { name: 'providers.json', shipped, mirrors: [mirror] } };
}

const rows = (logoFile) => JSON.stringify([
  { name: 'Coursera', slug: 'coursera', logo_url: 'https://example.invalid/coursera.png', logo_file: 'coursera.png' },
  { name: 'Kennesaw State University', slug: 'kennesaw-state-university', logo_url: logoFile === null ? null : 'https://example.invalid/favicon.ico', logo_file: logoFile },
], null, 2);

test('two copies that agree are not a mismatch', () => {
  const w = workspace({ shipped: rows('kennesaw.png'), mirror: rows('kennesaw.png') });
  assert.deepStrictEqual(mirrorDrift([w.pair]), []);
});

test('a half-edited pair stops the run and names the row and the fields', () => {
  const dropped = JSON.stringify([
    { name: 'Coursera', slug: 'coursera', logo_url: 'https://example.invalid/coursera.png', logo_file: 'coursera.png' },
    { name: 'Kennesaw State University', slug: 'kennesaw-state-university' },
  ], null, 2);
  const w = workspace({ shipped: dropped, mirror: rows('kennesaw.png') });
  const lines = mirrorDrift([w.pair]);
  assert.strictEqual(lines.length, 1, 'one line for the one pair that disagrees');
  assert.match(lines[0], /already differ before this run/);
  assert.match(lines[0], /row 1 \(kennesaw-state-university\)/);
  assert.match(lines[0], /logo_url/);
  assert.match(lines[0], /logo_file/);
});

test('a missing copy is not a mismatch, because the export writes it', () => {
  const w = workspace({ shipped: rows('kennesaw.png') });
  assert.deepStrictEqual(mirrorDrift([w.pair]), []);
  const w2 = workspace({ mirror: rows('kennesaw.png') });
  assert.deepStrictEqual(mirrorDrift([w2.pair]), []);
});

test('the same rows in a different format are still a mismatch, and it says so', () => {
  const w = workspace({ shipped: rows('kennesaw.png'), mirror: JSON.stringify(JSON.parse(rows('kennesaw.png'))) });
  const lines = mirrorDrift([w.pair]);
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /formatting/);
});

test('a copy that is one row short is reported by row count once the rows it has agree', () => {
  const full = JSON.parse(rows('kennesaw.png'));
  const w = workspace({ shipped: JSON.stringify(full.slice(0, 1), null, 2), mirror: rows('kennesaw.png') });
  const lines = mirrorDrift([w.pair]);
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /rows: shipped 1, registry 2/);
});

test('firstDifference survives a copy that is not JSON at all', () => {
  assert.match(firstDifference('not json', '[]'), /not valid JSON/);
});

/*
 * The other half: files that ship in two places and are written by a producer that is not this
 * export. jobs-live.json and provider-coverage.json are written to both paths by the ingest and the
 * connector generator, sync-diff.json by the sync comparison, and courses-catalog.json is meant to
 * differ. Nothing compared those pairs, so a hand edit to one copy was a green build.
 */
const { twinDrift, pairCoverage } = require('../backend/lib/export-mirrors');

function tree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pair-guard-'));
  for (const [rel, body] of Object.entries(files)) {
    if (body === null) continue;
    const target = path.join(root, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, body);
  }
  return root;
}

const jobs = (count) => JSON.stringify({ meta: { total: count }, jobs: new Array(count).fill({ title: 'Analyst' }) }, null, 2);
const coverage = JSON.stringify({ via_platform_partner: 236, own_course_pages: 892, providers: {} }, null, 2);
const diff = JSON.stringify({ added: [], removed: [] }, null, 2);
/* the report snapshot ships twice: the registry copy is what the next run diffs against, the
   frontend copy is what the admin console's Data pipeline section reads with no server running */
const report = JSON.stringify({ generatedAt: '2026-12-10T00:00:00.000Z', groups: {}, pipeline: { stages: [] } }, null, 1);
/* the archive of postings the employers have taken down: the details page reads the frontend copy
   when a saved card lands on a posting the catalogue no longer holds */
const archive = JSON.stringify({ generated: '2026-12-12', rows: [{ id: 'opp-x', title: 'A role', closure: { state: 'closed' } }] }, null, 2);

/** every mirrored pair in step, so a test only has to change the one it is about */
const inStep = () => ({
  'frontend/data/jobs-live.json': jobs(2),
  'database/registry/jobs-live.json': jobs(2),
  'frontend/data/provider-coverage.json': coverage,
  'frontend/data/sync-diff.json': diff,
  'database/registry/sync-diff.json': diff,
  'frontend/data/run-report.json': report,
  'database/registry/run-report.json': report,
  'frontend/data/closed-postings.json': archive,
  'database/registry/closed-postings.json': archive,
  'frontend/data/closed-job-postings.json': archive,
  'database/registry/closed-job-postings.json': archive,
  'frontend/data/courses-catalog.json': JSON.stringify([{ title: 'A', description: 'short' }]),
  'database/registry/courses-catalog.json': JSON.stringify([{ title: 'A', description: 'a much longer text' }, { title: 'B' }]),
});

test('mirrored pairs that agree are not a problem', () => {
  assert.deepStrictEqual(twinDrift(tree(inStep())), []);
});

/* jobs-live.json used to be this test's example. On 21 December the pair disagreed inside a run -
   the ingest wrote both copies and the export then wrote the frontend one again from the jobs
   table - so the export owns that pair now and writes both copies from one built text. twinDrift
   leaves it to mirrorDrift, and the example moved to a pair with one producer, which is the case
   this guard is actually for. */
test('a mirrored pair that disagrees names both paths, the producer and the row', () => {
  const root = tree({ ...inStep(), 'database/registry/closed-job-postings.json': JSON.stringify({ generated: '2026-12-12', rows: [] }) });
  const lines = twinDrift(root);
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /closed-job-postings\.json/);
  assert.match(lines[0], /scripts\/ci\/job-link-health\.js writes both/);
  assert.match(lines[0], /rows: shipped 1, registry 0/);
});

test('a mirrored pair with one copy missing is reported, because nothing else writes it', () => {
  const root = tree({ ...inStep(), 'database/registry/closed-job-postings.json': null });
  const lines = twinDrift(root);
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /one copy is not there/);
  assert.match(lines[0], /database\/registry\/closed-job-postings\.json/);
});

test('the export owns jobs-live.json now, so twinDrift leaves that pair to the export', () => {
  const root = tree({ ...inStep(), 'database/registry/jobs-live.json': jobs(3) });
  assert.deepStrictEqual(twinDrift(root).filter((line) => /jobs-live/.test(line)), []);
});

test('a directional pair is allowed to differ', () => {
  assert.deepStrictEqual(twinDrift(tree(inStep())), []);
});

/* The console's offline record is the frontend copy of the run report. A copy that stopped
   changing would leave the Data pipeline section describing a pipeline that is not on disk, which
   is the failure this pair exists to catch. */
test('the run report ships twice and a copy that stopped changing is reported', () => {
  assert.deepStrictEqual(twinDrift(tree(inStep())), []);
  const stale = JSON.stringify({ generatedAt: '2026-12-08T00:00:00.000Z', groups: {}, pipeline: { stages: [] } }, null, 1);
  const lines = twinDrift(tree({ ...inStep(), 'frontend/data/run-report.json': stale }));
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /run-report\.json/);
  assert.match(lines[0], /scripts\/ci\/run-report\.js writes both/);
});

/* This test read /provider-logos\.json exists in both/ and the message moved when the guard learned
 * the third tree: it now names the trees it found the file in ("exists in frontend/data and
 * database/registry") instead of the word "both", because "both" was the assumption that let
 * database/mongodb sit outside every pair check. The guard was right and the tree was right; the
 * assertion was left behind, which is why the series that added the third tree went red on 22
 * December ("not ok 620"). The assertion now holds the message to its substance: the file is
 * named, every tree it was found in is named, and the remedy is given. */
test('a file that appears in both trees and is declared nowhere fails the run', () => {
  const root = tree({ ...inStep(), 'frontend/data/provider-logos.json': '{}', 'database/registry/provider-logos.json': '{}' });
  const lines = pairCoverage(root);
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /provider-logos\.json exists in frontend\/data and database\/registry and is declared nowhere/);
  assert.match(lines[0], /PAIRS in backend\/lib\/export-mirrors\.js/);
});

/* The third tree is the case the wider coverage exists for: a file the ingestion writes into
 * database/mongodb as well as the shipped tree, which no pair declaration mentioned and which the
 * two-tree scan could not see at all. */
test('a file that also appears in the ingestion tree is reported, not just the two shipped trees', () => {
  const root = tree({ ...inStep(), 'frontend/data/provider-logos.json': '{}', 'database/mongodb/provider-logos.json': '{}' });
  const lines = pairCoverage(root);
  assert.strictEqual(lines.length, 1);
  /* database/nosql is database/mongodb since the tree rename of 28 December: the third tree the
     guard names is the ingestion one, under the name the tree gives it now. */
  assert.match(lines[0], /provider-logos\.json exists in frontend\/data and database\/mongodb and is declared nowhere/);
});

/* And the tree in this checkout, through the same call: the declaration and the files on disk have
 * to agree here, not only in a fixture. This is the check that was red on 22 December. */
test("the repository's own three data trees are covered by its declarations", () => {
  assert.deepStrictEqual(pairCoverage(path.join(__dirname, '..')), []);
});

/* A directional pair says its two copies are not meant to be equal; the record is what makes it a
 * declaration rather than a shrug. Without one, nothing says which copy a reader should trust.
 * pairCoverage takes the list it checks as an argument so this branch can be reached without
 * editing PAIRS: the list is the guard's input, and a test that has to change the module to reach a
 * branch tests the edit, not the guard. */
test('a directional pair that names no record among its trees is reported', () => {
  const root = tree({ ...inStep(), 'frontend/data/courses-arabic.json': '[]', 'database/mongodb/courses-arabic.json': '[]' });
  const declared = [{ name: 'courses-arabic.json', direction: 'directional', trees: ['shipped', 'nosql'], writer: 'nobody since 8 December' }];
  const lines = pairCoverage(root, declared).filter((line) => /courses-arabic/.test(line));
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /courses-arabic\.json is directional and names no record among/);
});

/* And the same pair with a record named is a declaration the guard accepts. */
test('a directional pair that names the copy that is the record is accepted', () => {
  const root = tree({ ...inStep(), 'frontend/data/courses-arabic.json': '[]', 'database/mongodb/courses-arabic.json': '[]' });
  const declared = [{ name: 'courses-arabic.json', direction: 'directional', record: 'shipped', trees: ['shipped', 'nosql'], writer: 'nobody since 8 December' }];
  assert.deepStrictEqual(pairCoverage(root, declared).filter((line) => /courses-arabic/.test(line)), []);
});

test('a file in one tree only is not a pair', () => {
  const root = tree({ ...inStep(), 'database/registry/skill-list.json': '[]' });
  assert.deepStrictEqual(pairCoverage(root), []);
});

/* providers.json was the pair this guard could not see. Its header said the two copies were meant to
 * be byte-identical; PAIRS called it directional, and twinDrift skips those, so nothing compared
 * them and 111 rows disagreed on the provider type while the seed silently repaired the registry's
 * blanks. It is genuinely directional - the shipped copy counts courses and the registry copy is the
 * hand-kept input - so it now names the fields that have to survive the round trip and those are
 * compared, row by row. */
const providerRows = (rows) => JSON.stringify(rows, null, 2);
const PROVIDERS_PAIR = [{
  name: 'providers.json',
  direction: 'directional',
  record: 'registry',
  trees: ['shipped', 'registry'],
  sameFields: ['name', 'slug', 'type', 'country'],
}];

test('a directional pair whose named fields disagree is reported, row by row', () => {
  const root = tree({
    'database/registry/providers.json': providerRows([{ name: 'Akamai', slug: 'akamai', type: '', country: '' }]),
    'frontend/data/providers.json': providerRows([{ name: 'Akamai', slug: 'akamai', type: 'other', country: '' }]),
  });
  const lines = twinDrift(root, PROVIDERS_PAIR);
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /providers\.json is directional with database\/registry as the record/);
  assert.match(lines[0], /first akamai: type/);
});

test('the fields a directional pair does not name are the producer\'s business', () => {
  const root = tree({
    'database/registry/providers.json': providerRows([{ name: 'Akamai', slug: 'akamai', type: 'company', course_count: 3 }]),
    'frontend/data/providers.json': providerRows([{ name: 'Akamai', slug: 'akamai', type: 'company', course_count: 0, websiteOwedTo: undefined }]),
  });
  assert.deepStrictEqual(twinDrift(root, PROVIDERS_PAIR), []);
});

test('a field that is not there and a field set to null say the same thing', () => {
  const root = tree({
    'database/registry/providers.json': providerRows([{ name: 'Akamai', slug: 'akamai', type: 'company', country: null }]),
    'frontend/data/providers.json': providerRows([{ name: 'Akamai', slug: 'akamai', type: 'company' }]),
  });
  assert.deepStrictEqual(twinDrift(root, PROVIDERS_PAIR), []);
});

/* And the pair in this checkout, through the same call. */
test("the repository's own providers pair agrees on the fields it names", () => {
  assert.deepStrictEqual(twinDrift(path.join(__dirname, '..')), []);
});
