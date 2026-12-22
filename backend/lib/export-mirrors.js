'use strict';
/**
 * A file the export writes in two places must not already disagree with itself.
 *
 * providers.json is written to frontend/data and to database/registry from one built text, so the
 * two copies are meant to be byte-identical. When they are not, the export compares each of them
 * against the database and reports the disagreement as drift, which points at the database when the
 * fault is in the checkout: a patch that changed one copy and left the other alone reached CI that
 * way, as one row differing in three fields on one side and one field on the other.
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

/** the names the export itself writes to both paths; MIRRORS in scripts/export/frontend-data.js must match */
const EXPORT_WRITTEN = ['jobs-live.json'];

const PAIRS = [
  { name: 'providers.json', direction: 'directional', writer: 'the provider harvest' },
  // written by the ingest and then by the export from the jobs table, to both paths; the export
  // owns the last word, so twinDrift leaves this pair to mirrorDrift (see EXPORT_WRITTEN)
  { name: 'jobs-live.json', direction: 'mirrored', writer: 'scripts/ingestion/ats-jobs-ingestion.js, then the export' },
  { name: 'closed-job-postings.json', direction: 'mirrored', writer: 'scripts/ci/job-link-health.js' },
  { name: 'sync-diff.json', direction: 'mirrored', writer: 'the sync comparison' },
  { name: 'courses-catalog.json', direction: 'directional', writer: 'the catalogue harvest' },
  // The run report's snapshot ships in both trees from one string: the registry copy is what the
  // next run diffs against, and the frontend copy is what the admin console's Data pipeline section
  // reads when no server is running. A copy that stopped changing would leave the console showing a
  // pipeline that is not the one on disk, so the two are held to being identical here.
  { name: 'run-report.json', direction: 'mirrored', writer: 'scripts/ci/run-report.js' },
  // The archive of postings the employers have taken down ships in both trees from one object:
  // the registry copy is the record, and the frontend copy is what the details page reads when a
  // saved card or an old link lands on a posting the catalogue no longer holds.
  { name: 'closed-postings.json', direction: 'mirrored', writer: 'scripts/ci/opportunity-link-health.js' },
  // Nobody generates database/registry/opportunities.json: it is the hand-kept input the seed reads,
  // and frontend/data/opportunities.json is the export's projection of the internships table built
  // from it. Declared directional rather than mirrored because the two are not supposed to be equal
  // at the row level - one is the input, the other is the database's rendering of it.
  { name: 'opportunities.json', direction: 'directional', writer: 'nobody: hand-kept seed input' },
];

function pairPaths(root, name) {
  return { shipped: path.join(root, SHIPPED_DIR, name), copy: path.join(root, REGISTRY_DIR, name) };
}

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
function twinDrift(root) {
  const out = [];
  for (const pair of PAIRS) {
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
 * A file in both trees that the list above does not name.
 *
 * @param {string} root
 * @returns {string[]} one line per undeclared pair, empty when every pair is declared
 */
function pairCoverage(root) {
  const names = new Set();
  for (const dir of [SHIPPED_DIR, REGISTRY_DIR]) {
    let entries = [];
    try {
      entries = fs.readdirSync(path.join(root, dir));
    } catch (err) {
      continue;
    }
    for (const file of entries) if (/\.(json|csv)$/.test(file)) names.add(file);
  }
  const declared = new Set(PAIRS.map((pair) => pair.name));
  const out = [];
  for (const name of [...names].sort()) {
    if (declared.has(name)) continue;
    const { shipped, copy } = pairPaths(root, name);
    if (!fs.existsSync(shipped) || !fs.existsSync(copy)) continue;
    out.push(`${name} exists in both ${SHIPPED_DIR} and ${REGISTRY_DIR} and is declared nowhere: add it to PAIRS in backend/lib/export-mirrors.js as mirrored or directional, or stop shipping the second copy`);
  }
  return out;
}

module.exports = { mirrorDrift, firstDifference, twinDrift, pairCoverage, PAIRS, EXPORT_WRITTEN };
