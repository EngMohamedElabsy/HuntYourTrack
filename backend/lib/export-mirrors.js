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
    if (differing.length) return `keys: ${differing.slice(0, 8).join(', ')}`;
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

module.exports = { mirrorDrift, firstDifference };
