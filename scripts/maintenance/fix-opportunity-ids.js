#!/usr/bin/env node
/*
 * One posting, one id.
 *
 * The upstream export gave eleven ids to more than one posting. Two shapes: a role
 * advertised in several cities shares an id with its twins, and a scraper artifact put
 * unrelated postings under one prefix (three different Besix internships, and an AECOM
 * Construction Intern alongside a Graduate Construction Project Engineer). The mirror
 * keys on id, so the API can serve only one document per id: the site lists the cards,
 * and a detail page for a shared id opens whichever posting came first. That is the
 * "I clicked a card and got a different job" defect.
 *
 * Nothing is dropped here. No two rows share an id, a title and a city, and each row
 * carries its own applyUrl, so every row is a distinct posting. The later rows of each
 * group get an id of their own and the first row keeps the id it already had, so every
 * link already in the wild still opens the posting it named.
 *
 * The suffix comes from the posting's own applyUrl, never from the city or the title:
 * those are exactly what fails to separate the two rows in a group. The last all-digit
 * path segment is the posting's id on its own site (amazon.jobs/…/jobs/10555808/…,
 * jobs.smartrecruiters.com/aecom2/744000165735569), and where a URL has none, eight
 * hex digits of its SHA-1 stand in. Both are unique per posting by construction.
 *
 *   node scripts/maintenance/fix-opportunity-ids.js [repo root] [--dry]
 *
 * Idempotent: on a file whose ids are already unique it prints the summary and writes
 * nothing.
  *
 * Run once over the data of 2026-12-08 and not since. Nothing in CI and no npm script calls it: it is
 * the record of how those ids were fixed, not live code.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const root = args.find((arg) => !arg.startsWith('--')) || path.join(__dirname, '..', '..');
const SITE = path.join(root, 'frontend', 'data', 'opportunities.json');
const MIRROR = path.join(root, 'database', 'nosql', 'opportunities.json');

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** the posting's own key on the site it came from: its numeric id, or a hash of the URL */
function postingKey(row) {
  const url = String(row.applyUrl || '');
  let segments = [];
  try {
    segments = new URL(url).pathname.split('/').filter(Boolean);
  } catch (err) {
    segments = url.split('/').filter(Boolean);
  }
  const numeric = [...segments].reverse().find((segment) => /^\d{4,}$/.test(segment));
  if (numeric) return numeric;
  const seed = url || `${row.title || ''}|${row.location || ''}|${row.orgName || ''}`;
  return crypto.createHash('sha1').update(seed).digest('hex').slice(0, 8);
}

function fix(rows) {
  const taken = new Set(rows.map((row) => row.id));
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.id)) groups.set(row.id, []);
    groups.get(row.id).push(row);
  }
  const renamed = [];
  for (const [id, group] of groups) {
    if (group.length === 1) continue;
    for (const row of group.slice(1)) {
      const key = postingKey(row);
      let next = `${id}-${key}`;
      let n = 2;
      while (taken.has(next)) { next = `${id}-${key}-${n}`; n += 1; }
      taken.add(next);
      renamed.push({ from: id, to: next, title: row.title, location: row.location, applyUrl: row.applyUrl });
      row.id = next;
    }
  }
  const ids = rows.map((row) => row.id);
  if (new Set(ids).size !== ids.length) throw new Error('ids still repeat after the fix');
  return { rows, renamed };
}

const before = read(SITE);
const { rows, renamed } = fix(before.map((row) => Object.assign({}, row)));
const json = `${JSON.stringify(rows, null, 2)}\n`;
const current = fs.readFileSync(SITE, 'utf8');

console.log(`rows ${before.length} -> ${rows.length} (none dropped)`);
console.log(`ids ${new Set(before.map((row) => row.id)).size} -> ${new Set(rows.map((row) => row.id)).size}`);
for (const row of renamed) {
  console.log(`  ${row.from} -> ${row.to}`);
  console.log(`      ${row.title} | ${row.location} | ${row.applyUrl}`);
}

if (json === current && fs.readFileSync(MIRROR, 'utf8') === current) {
  console.log('one id per posting already; nothing written');
  process.exit(0);
}
if (dry) {
  console.log('dry run: nothing written');
  process.exit(0);
}
fs.writeFileSync(SITE, json);
fs.writeFileSync(MIRROR, json);
console.log('written:', SITE);
console.log('written:', MIRROR);
console.log('mirror identical:', fs.readFileSync(SITE, 'utf8') === fs.readFileSync(MIRROR, 'utf8'));
