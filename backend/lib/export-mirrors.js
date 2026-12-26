'use strict';
/**
 * A file the export writes in two places must not already disagree with itself.
 *
 * Two kinds of pair live here, and this module used to describe both as if they were the first.
 *
 * A mirrored pair is written from one built text and is meant to be byte-identical: jobs-live.json,
 * run-report.json, the two archives. When one copy is stale, the export compares each against the
 * database and reports the disagreement as drift, which points at the database when the fault is in
 * the checkout: a patch that changed one copy and left the other alone reached CI that way, as one
 * row differing in three fields on one side and one field on the other.
 *
 * providers.json is not that. database/registry/providers.json is the hand-kept input the seed
 * reads, and frontend/data/providers.json is written by the export from the providers table, so the
 * two are not byte-identical and never were: the shipped copy counts has_courses and course_count
 * from the catalogue, and drops websiteOwedTo. What must survive the round trip is the identity the
 * registry states - name, slug, type, country, region, website and the logo - so the pair names
 * those fields and twinDrift compares them row by row. Before that, nothing compared this pair at
 * all: the header said byte-identical, PAIRS said directional, and the copies disagreed on 111 type
 * values while the seed silently repaired the registry's blanks to "other".
 *
 * So this runs before anything is built or written. A mismatched pair stops the run and names both
 * paths, the first row that differs and the fields that differ, which is the same shape as the
 * drift report and enough to fix it without re-running anything.
 *
 * A missing copy is not a mismatch: the first run on a fresh checkout has nothing to compare
 * against and the export writes it.
 */
const fs = require('fs');
const path = require('path');

function read(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (err) {
    return null;
  }
}

/** where two documents first differ, in terms a person can act on */
function firstDifference(shippedText, mirrorText) {
  let a;
  let b;
  try {
    a = JSON.parse(shippedText);
  } catch (err) {
    return `the shipped copy is not valid JSON (${err.message})`;
  }
  try {
    b = JSON.parse(mirrorText);
  } catch (err) {
    return `the registry copy is not valid JSON (${err.message})`;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const limit = Math.min(a.length, b.length);
    for (let i = 0; i < limit; i += 1) {
      if (JSON.stringify(a[i]) === JSON.stringify(b[i])) continue;
      const keys = new Set([...Object.keys(a[i] || {}), ...Object.keys(b[i] || {})]);
      const differing = [...keys].filter((k) => JSON.stringify(a[i] && a[i][k]) !== JSON.stringify(b[i] && b[i][k]));
      const who = (a[i] && (a[i].slug || a[i].id)) || (b[i] && (b[i].slug || b[i].id));
      return `row ${i}${who ? ` (${who})` : ''}: ${differing.slice(0, 6).join(', ')}${differing.length > 6 ? ', ...' : ''}`;
    }
    if (a.length !== b.length) return `rows: shipped ${a.length}, registry ${b.length}`;
    return 'the documents differ but no row does, so the difference is in the formatting';
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    const differing = [...keys].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    if (differing.length) {
      // a document that holds its rows under a key (jobs-live.json holds meta and jobs) says more
      // with the row counts than with the key names alone
      const rows = differing
        .filter((k) => Array.isArray(a[k]) && Array.isArray(b[k]))
        .map((k) => (a[k].length === b[k].length
          ? `${k}: the same ${a[k].length} row(s), the first differs at row ${a[k].findIndex((row, i) => JSON.stringify(row) !== JSON.stringify(b[k][i]))}`
          : `${k}: shipped ${a[k].length}, registry ${b[k].length}`));
      return `keys: ${differing.slice(0, 8).join(', ')}${rows.length ? `; ${rows.join('; ')}` : ''}`;
    }
  }
  return 'the document shape itself differs';
}

/**
 * @param {{name: string, shipped: string, mirrors: string[]}[]} pairs
 * @returns {string[]} one line per pair that already disagrees, empty when every pair agrees
 */
function mirrorDrift(pairs) {
  const out = [];
  for (const pair of pairs || []) {
    const shippedText = read(pair.shipped);
    if (shippedText === null) continue;
    for (const mirror of pair.mirrors || []) {
      const mirrorText = read(mirror);
      if (mirrorText === null) continue;
      if (mirrorText === shippedText) continue;
      out.push(`${pair.name} is written to ${pair.shipped} and ${mirror}, and the two already differ before this run: ${firstDifference(shippedText, mirrorText)}`);
    }
  }
  return out;
}

/**
 * Every file that ships in two places, and which copy is the source.
 *
 * providers.json is the one the export writes to both paths from one built text. The rest are
 * written by another producer that is expected to keep the pair in step, and courses-catalog.json
 * is the one pair that is meant to differ: the registry copy is the harvest's full text and the
 * seed's input, the shipped copy is this export's excerpt output (10,243 rows against 10,241, and
 * descriptions up to 6,938 characters against 301).
 *
 * A file that exists in both trees and is in none of these lists is the state that produced the
 * drift this module exists for - one copy edited, the other left alone, and a green build. So an
 * undeclared pair fails the run too, rather than being checked by nobody.
 */
const SHIPPED_DIR = path.join('frontend', 'data');
const REGISTRY_DIR = path.join('database', 'registry');
const MONGODB_DIR = path.join('database', 'mongodb');

/* The trees a data file can ship in. Two of them were the whole world when this module was written.
 * The third, database/mongodb, is the ingestion's own output and the copy the API serves when Mongo
 * is not there, and it was outside every pair check: a file could sit in it for a fortnight without
 * anything saying whether it was a copy of something or the only copy of anything.
 * database/mongodb/courses-arabic.json was last written on 8 December and is 1,757 rows behind the
 * shipped copy, and no guard mentioned it. */
const TREES = [
  { key: 'shipped', dir: SHIPPED_DIR },
  { key: 'registry', dir: REGISTRY_DIR },
  { key: 'nosql', dir: MONGODB_DIR },
];
const TREE_LABEL = Object.fromEntries(TREES.map((tree) => [tree.key, tree.dir]));

/** the names the export itself writes to both paths; MIRRORS in scripts/export/frontend-data.js must match */
const EXPORT_WRITTEN = ['jobs-live.json'];

/* Every pair, the trees it lives in, and - for a pair that is not meant to be equal - which copy is
 * the record. `record` is what a reader needs and what a guard cannot infer: providers.json and
 * courses-catalog.json are written to the registry by the harvest and to frontend/data by the
 * export, and only the code comments said which of the two the seed trusts. */
const PAIRS = [
  // The registry copy is the record and the shipped copy is the export's projection of the providers
  // table the seed built from it. sameFields is what has to survive that round trip: the identity the
  // registry states. has_courses, course_count and site_reachable are counted from the catalogue, and
  // websiteOwedTo is the registry's own annotation, so the export does not carry them and they are
  // not compared. A pair that is meant to be identical belongs in the mirrored branch above.
  {
    name: 'providers.json',
    direction: 'directional',
    record: 'registry',
    trees: ['shipped', 'registry'],
    writer: 'the provider harvest, then scripts/export/frontend-data.js',
    sameFields: ['name', 'slug', 'type', 'country', 'region', 'website', 'logo_url', 'logo_file', 'logo_kind'],
  },
  // written by the ingest and then by the export from the jobs table, to both paths; the export
  // owns the last word, so twinDrift leaves this pair to mirrorDrift (see EXPORT_WRITTEN)
  { name: 'jobs-live.json', direction: 'mirrored', trees: ['shipped', 'registry'], writer: 'scripts/ingestion/ats-jobs-ingestion.js, then the export' },
  { name: 'closed-job-postings.json', direction: 'mirrored', trees: ['shipped', 'registry'], writer: 'scripts/ci/job-link-health.js' },
  { name: 'sync-diff.json', direction: 'mirrored', trees: ['shipped', 'registry'], writer: 'the sync comparison' },
  // The catalogue is one dataset in three trees, and only the registry copy is the record: it holds
  // the full description, the seed reads it, and the shipped copy is the export's excerpt of it. The
  // nosql copy is the ingestion's own output and carries the full text too; it is declared here so
  // that the third tree is accounted for, and it is not a second record.
  { name: 'courses-catalog.json', direction: 'directional', record: 'registry', trees: ['shipped', 'registry', 'nosql'], writer: 'the catalogue harvest' },
  // The run report's snapshot ships in both trees from one string: the registry copy is what the
  // next run diffs against, and the frontend copy is what the admin console's Data pipeline section
  // reads when no server is running. A copy that stopped changing would leave the console showing a
  // pipeline that is not the one on disk, so the two are held to being identical here.
  { name: 'run-report.json', direction: 'mirrored', trees: ['shipped', 'registry'], writer: 'scripts/ci/run-report.js' },
  // The archive of postings the employers have taken down ships in both trees from one object:
  // the registry copy is the record, and the frontend copy is what the details page reads when a
  // saved card or an old link lands on a posting the catalogue no longer holds.
  { name: 'closed-postings.json', direction: 'mirrored', trees: ['shipped', 'registry'], writer: 'scripts/ci/opportunity-link-health.js' },
  // Nobody generates database/registry/opportunities.json: it is the hand-kept input the seed reads,
  // and frontend/data/opportunities.json is the export's projection of the internships table built
  // from it. Declared directional rather than mirrored because the two are not supposed to be equal
  // at the row level - one is the input, the other is the database's rendering of it. The nosql copy
  // is the ingestion's own output and differs from both in the image fields it carries, which is why
  // the registry stays the record.
  { name: 'opportunities.json', direction: 'directional', record: 'registry', trees: ['shipped', 'registry', 'nosql'], writer: 'nobody: hand-kept seed input' },
  // The Arabic mirror was written by a generator that no longer runs: the nosql copy was last
  // written on 8 December and the shipped copy has moved 1,757 rows since. Declared so the third
  // tree is accounted for and the direction is written down - the shipped copy is the record - and
  // it is a deletion candidate rather than a pair worth keeping in step.
  { name: 'courses-arabic.json', direction: 'directional', record: 'shipped', trees: ['shipped', 'nosql'], writer: 'nobody since 8 December: the nosql copy is a leftover' },
];

function pairPaths(root, name) {
  return { shipped: path.join(root, SHIPPED_DIR, name), copy: path.join(root, REGISTRY_DIR, name) };
}

/**
 * Where two copies of the same rows disagree on the fields a pair names.
 *
 * Rows are matched by slug (or id, or name): the two copies are not in the same order and are not
 * meant to be, so a row is the thing that has to agree, not its position. Only the named fields are
 * read; everything else in the row is the producer's business and is left alone.
 *
 * @param {string} shippedText the copy the site serves
 * @param {string} mirrorText the copy that is the record
 * @param {string[]} fields the fields that must survive the round trip
 * @returns {string|null} what differs, or null when every shared row agrees on every named field
 */
function fieldDifference(shippedText, mirrorText, fields) {
  let shipped;
  let record;
  try {
    shipped = JSON.parse(shippedText);
  } catch (err) {
    return `the shipped copy is not valid JSON (${err.message})`;
  }
  try {
    record = JSON.parse(mirrorText);
  } catch (err) {
    return `the record copy is not valid JSON (${err.message})`;
  }
  if (!Array.isArray(shipped) || !Array.isArray(record)) return 'the document is not a list of rows';
  const key = (row) => String((row && (row.slug || row.id || row.name)) || '');
  const byKey = new Map(record.map((row) => [key(row), row]));
  const differing = [];
  for (const row of shipped) {
    const other = byKey.get(key(row));
    if (!other) continue;
    // a field that is not there and a field set to null say the same thing - nothing - so they are
    // not a disagreement; an empty string is a value, and the schema may refuse it
    const norm = (value) => (value === undefined ? null : value);
    const changed = fields.filter((f) => JSON.stringify(norm(row[f])) !== JSON.stringify(norm(other[f])));
    if (changed.length) differing.push({ id: key(row), fields: changed, shipped: row[changed[0]], record: other[changed[0]] });
  }
  if (!differing.length) return null;
  const first = differing[0];
  return `${differing.length} row(s) disagree, first ${first.id}: ${first.fields.join(', ')} - ${SHIPPED_DIR} has ${JSON.stringify(first.shipped)}, ${REGISTRY_DIR} has ${JSON.stringify(first.record)}`;
}

/** the trees a declared pair covers; an entry written before the third tree existed covers two */
const treesOf = (pair) => pair.trees || ['shipped', 'registry'];

/**
 * The pairs that must agree and do not, plus the pairs with a copy missing.
 *
 * The export's own mirrors are left to mirrorDrift, which is about what this run is about to write;
 * these are the copies it never touches, where a disagreement means the producer that writes both
 * paths wrote one of them.
 *
 * @param {string} root
 * @returns {string[]} one line per pair that is not in step, empty when every pair is
 */
function twinDrift(root, pairs = PAIRS) {
  const out = [];
  for (const pair of pairs) {
    if (pair.direction === 'directional') {
      // a directional pair is allowed to differ, but the fields it names are not: they are the
      // identity one copy states and the other is supposed to carry through unchanged
      if (!pair.sameFields || !pair.sameFields.length) continue;
      const { shipped, copy } = pairPaths(root, pair.name);
      const a = read(shipped);
      const b = read(copy);
      // a missing copy is pairCoverage's finding, not this one's: this compares what is there
      if (a === null || b === null) continue;
      const drift = fieldDifference(a, b, pair.sameFields);
      if (drift) {
        out.push(`${pair.name} is directional with ${TREE_LABEL[pair.record] || pair.record} as the record, and the fields it says both copies carry disagree: ${drift}`);
      }
      continue;
    }
    if (pair.direction !== 'mirrored') continue;
    if (EXPORT_WRITTEN.includes(pair.name)) continue;
    const { shipped, copy } = pairPaths(root, pair.name);
    const a = read(shipped);
    const b = read(copy);
    if (a === null || b === null) {
      out.push(`${pair.name} ships in ${SHIPPED_DIR} and ${REGISTRY_DIR} and one copy is not there (${a === null ? shipped : copy}); ${pair.writer} writes both, so one is a half-copied tree`);
      continue;
    }
    if (a === b) continue;
    out.push(`${pair.name} ships in ${SHIPPED_DIR} and ${REGISTRY_DIR}, ${pair.writer} writes both, and the two copies disagree: ${firstDifference(a, b)}`);
  }
  return out;
}

/**
 * A file in more than one tree that the list above does not name, and a named pair whose trees or
 * record do not account for the copies on disk.
 *
 * @param {string} root
 * @param {{name: string, direction: string, record?: string, trees?: string[]}[]} [pairs] the list
 *   to check, PAIRS unless a caller hands its own: the declaration is this function's input, so a
 *   test can reach the branches a real list does not contain without editing the module.
 * @returns {string[]} one line per undeclared pair, empty when every pair is declared
 */
function pairCoverage(root, pairs = PAIRS) {
  const byName = new Map();
  for (const tree of TREES) {
    let entries = [];
    try {
      entries = fs.readdirSync(path.join(root, tree.dir));
    } catch (err) {
      continue;
    }
    for (const file of entries) {
      if (!/\.(json|csv)$/.test(file)) continue;
      if (!byName.has(file)) byName.set(file, []);
      byName.get(file).push(tree.key);
    }
  }
  const declared = new Map(pairs.map((pair) => [pair.name, pair]));
  const out = [];
  for (const name of [...byName.keys()].sort()) {
    const present = byName.get(name);
    if (present.length < 2) continue;
    const where = present.map((key) => TREE_LABEL[key]).join(' and ');
    const pair = declared.get(name);
    if (!pair) {
      out.push(`${name} exists in ${where} and is declared nowhere: add it to PAIRS in backend/lib/export-mirrors.js as mirrored or directional, or stop shipping the second copy`);
      continue;
    }
    const covered = treesOf(pair);
    const unaccounted = present.filter((key) => !covered.includes(key));
    if (unaccounted.length) {
      out.push(`${name} exists in ${where} and PAIRS declares ${covered.map((key) => TREE_LABEL[key]).join(' and ')}: name the tree in its entry, or stop shipping the copy`);
    }
    if (pair.direction === 'directional' && !covered.includes(pair.record || '')) {
      out.push(`${name} is directional and names no record among ${covered.map((key) => TREE_LABEL[key]).join(' and ')}, so nothing says which copy is the truth`);
    }
  }
  return out;
}

module.exports = { mirrorDrift, firstDifference, twinDrift, pairCoverage, PAIRS, EXPORT_WRITTEN, TREES };
