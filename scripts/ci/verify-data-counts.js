#!/usr/bin/env node
/*
 * Fails the build when the data the site ships disagrees with the numbers the site prints.
 *
 * counts.json is what the home card and the pager totals quote. The catalogue, the opportunities
 * and the provider list are what the pages actually read. On Dec 8 the nightly ingestion replaced
 * the committed catalogue with the 1,976 courses it managed to fetch that night, while counts.json
 * still said 8,805, so the site shipped a quarter of its own catalogue and printed both numbers on
 * the same page. Nothing compared the two, so it shipped silently. This compares them, and it runs
 * before every deploy and before the nightly sync is allowed to commit.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf-8'));
}

function lengthOf(value) {
  if (Array.isArray(value)) return value.length;
  if (value && typeof value === 'object') {
    for (const key of ['records', 'items', 'data']) {
      if (Array.isArray(value[key])) return value[key].length;
    }
  }
  return 0;
}

const counts = readJson('frontend/data/counts.json');
const checks = [
  ['courses', counts.courses, 'frontend/data/courses-catalog.json'],
  ['internships', counts.internships, 'frontend/data/opportunities.json'],
  ['providers', counts.providers, 'frontend/data/providers.json'],
];

let failures = 0;
for (const [name, expected, file] of checks) {
  const actual = lengthOf(readJson(file));
  if (expected !== actual) {
    failures += 1;
    console.error(`MISMATCH ${name}: counts.json says ${expected}, ${file} holds ${actual}`);
  } else {
    console.log(`ok ${name}: ${actual}`);
  }
}

/*
 * The catalogue ships in three places: frontend/data is what the pages read, database/registry is
 * the copy `npm run data:sync` used to treat as canonical, and database/nosql is the nightly run's
 * own output. A copy that stops changing is silent. On Dec 8 the registry copy still held
 * enrolledCount, hashed start dates, region 'Global' and mojibake titles from before the fixes, so
 * a single `npm run data:sync` would have rolled the whole catalogue back, and this guard never
 * looked at it. The ingestion now writes all three in one run; this check fails the build when a
 * copy holds a different set of courses.
 */
const CATALOGUE_COPIES = [
  'frontend/data/courses-catalog.json',
  'database/registry/courses-catalog.json',
];
const idsOf = (rows) => new Set(rows.map((row) => row && row.id).filter(Boolean));
// The two copies deliberately differ in one field: frontend/data carries a 300 character excerpt
// because the card never shows more, and the registry carries the full text. Everything else has
// to match, so the comparison drops description and keeps the rest.
const byId = (rows) => new Map(rows.filter((row) => row && row.id).map((row) => {
  const body = Object.assign({}, row);
  delete body.description;
  return [row.id, JSON.stringify(body)];
}));
const frontendIds = idsOf(rowsOf(CATALOGUE_COPIES[0]));
const frontendRows = byId(rowsOf(CATALOGUE_COPIES[0]));
for (const file of CATALOGUE_COPIES.slice(1)) {
  const rows = rowsOf(file);
  const ids = idsOf(rows);
  const missing = [...frontendIds].filter((id) => !ids.has(id));
  const extra = [...ids].filter((id) => !frontendIds.has(id));
  const differing = [...byId(rows).entries()].filter(([id, body]) => frontendRows.has(id) && frontendRows.get(id) !== body).map(([id]) => id);
  if (missing.length === 0 && extra.length === 0 && differing.length === 0) continue;
  failures += 1;
  console.error(`COPY-DRIFT ${file}: ${missing.length} course(s) missing that frontend/data holds, ${extra.length} it does not, ${differing.length} that differ in content (e.g. ${missing[0] || extra[0] || differing[0] || ''})`);
}

/*
 * Descriptions ship twice: frontend/data holds a 300 character excerpt because the card never shows
 * more, and the full text lives in frontend/data/descriptions/<shard>.json, keyed by a hash of the
 * course id so a detail page fetches one small file instead of the whole catalogue. An excerpt that
 * ends in an ellipsis must have its full text in the shard that page will ask for, or a visitor
 * reads a sentence that stops mid-thought.
 */
function shardOf(id) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i) & 0xffff;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ('0' + (h % 256).toString(16)).slice(-2);
}
const SHARD_CACHE = new Map();
function shardFor(name) {
  if (!SHARD_CACHE.has(name)) {
    let doc = null;
    try {
      doc = JSON.parse(fs.readFileSync(path.join(root, 'frontend', 'data', 'descriptions', name + '.json'), 'utf-8'));
    } catch (err) {
      doc = null;
    }
    SHARD_CACHE.set(name, doc);
  }
  return SHARD_CACHE.get(name);
}
let shardMissing = 0;
let shardMismatch = 0;
for (const row of rowsOf('frontend/data/courses-catalog.json')) {
  if (!row || typeof row.description !== 'string' || !row.description.endsWith('\u2026')) continue;
  const shard = shardFor(shardOf(row.id));
  const full = shard && shard[row.id];
  if (!full) {
    shardMissing += 1;
    if (shardMissing <= 3) console.error(`SHARD-MISSING ${row.id}: ${shardOf(row.id)}.json holds no full text for it`);
    continue;
  }
  const head = row.description.slice(0, -1).trim().slice(0, 60);
  if (!full.startsWith(head)) {
    shardMismatch += 1;
    if (shardMismatch <= 3) console.error(`SHARD-MISMATCH ${row.id}: the shard text does not continue its excerpt`);
  }
}
if (shardMissing || shardMismatch) {
  failures += 1;
  console.error(`SHARDS: ${shardMissing} excerpt(s) with no full text in their shard, ${shardMismatch} whose shard text does not continue the excerpt.`);
}

if (failures > 0) {
  console.error('');
  console.error(`${failures} data file(s) disagree with counts.json. The site would print one number and`);
  console.error('serve another. Fix the data (or the count) before this build ships.');
  process.exit(1);
}

console.log('data counts agree with counts.json');

/*
 * Fabricated-field guard.
 *
 * The ingestion used to mint values the source never stated: a start and end date hashed from the
 * course id, an enrolledCount of 420 + (hash % 4800), a constant 4.8 rating with 500 reviews, a
 * level of 'Intermediate', and a verifiedAt timestamp that recorded when our own script ran rather
 * than anything the feed said. Those are gone from the generator, so a data file that still carries
 * them was generated by the old code or edited by hand. Either way it must not ship.
 *
 * Region is allowed, but only as a value that exists on a provider record: that is what "derived
 * from the provider record" means, and it is the rule that stops an inference creeping back in.
 */
const REGIONS = new Set([
  'Europe', 'North America', 'Middle East & North Africa', 'East Asia',
  'Latin America & Caribbean', 'Sub-Saharan Africa', 'Southeast Asia', 'South Asia',
  'Other / not recorded', 'Central Asia', 'Oceania',
]);

// Both copies matter: frontend/data is what the pages read, database/nosql is what the nightly
// ingestion writes and merges from, so a fabricated field left in the mirror comes back tomorrow.
const FORBIDDEN_FIELDS = [
  ['frontend/data/courses-catalog.json', ['enrolledCount', 'startDate', 'endDate', 'verifiedAt', 'applicantsCount']],
  ['database/registry/courses-catalog.json', ['enrolledCount', 'startDate', 'endDate', 'verifiedAt', 'applicantsCount']],
  ['database/nosql/courses-catalog.json', ['enrolledCount', 'startDate', 'endDate', 'verifiedAt', 'applicantsCount']],
  ['frontend/data/opportunities.json', ['enrolledCount', 'startDate', 'verifiedAt', 'applicantsCount']],
  ['database/nosql/opportunities.json', ['enrolledCount', 'startDate', 'verifiedAt', 'applicantsCount']],
  ['frontend/data/jobs-live.json', ['enrolledCount', 'startDate', 'endDate', 'verifiedAt', 'applicantsCount']],
];

// A rating, a review count or a level is allowed, but only on a row that says which page it was
// read from. The value is then the source's, not ours.
const SOURCED_FIELDS = ['rating', 'reviewsCount', 'level'];

let fabrications = 0;

function hasValue(row, field) {
  if (!Object.prototype.hasOwnProperty.call(row, field)) return false;
  const v = row[field];
  if (v === null || v === undefined || v === '') return false;
  if (typeof v === 'number' && v === 0) return false;
  if (typeof v === 'string' && v.trim() === '0') return false;
  if (Array.isArray(v) && v.length === 0) return false;
  return true;
}

function rowsOf(file) {
  let doc;
  try {
    doc = readJson(file);
  } catch (err) {
    console.error(`MISSING ${file}: ${err.message}`);
    fabrications += 1;
    return [];
  }
  if (Array.isArray(doc)) return doc;
  for (const k of ['records', 'items', 'data', 'jobs']) {
    if (Array.isArray(doc[k])) return doc[k];
  }
  return [];
}

function reportBadRegions(file, rows, allowed) {
  const bad = new Map();
  for (const row of rows) {
    if (!row || !row.region) continue;
    if (!allowed.has(row.region)) bad.set(row.region, (bad.get(row.region) || 0) + 1);
  }
  if (bad.size === 0) return;
  fabrications += 1;
  const detail = [...bad.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([r, c]) => `"${r}" x${c}`).join(', ');
  console.error(`INFERRED-REGION ${file}: ${bad.size} value(s) that no provider record carries: ${detail}`);
}

for (const [file, fields] of FORBIDDEN_FIELDS) {
  const rows = rowsOf(file);
  for (const field of fields) {
    // A field that exists but holds nothing (null, '', 0, []) is a cleared field, not a claim.
    const hits = rows.filter((row) => row && hasValue(row, field));
    if (hits.length === 0) continue;
    fabrications += 1;
    const sample = hits.slice(0, 3).map((row) => row.id || row.title || '(no id)').join(', ');
    console.error(`FABRICATED ${field}: ${hits.length} row(s) in ${file} carry it (e.g. ${sample}). The source never states this field.`);
  }
}

for (const file of ['frontend/data/courses-catalog.json', 'database/registry/courses-catalog.json', 'database/nosql/courses-catalog.json']) {
  const rows = rowsOf(file);
  const unsourced = rows.filter((row) => row && SOURCED_FIELDS.some((f) => hasValue(row, f)) && !/^https?:\/\//.test(String(row.source_url || '')));
  if (unsourced.length === 0) continue;
  fabrications += 1;
  const sample = unsourced.slice(0, 3).map((row) => row.id || row.title || '(no id)').join(', ');
  console.error(`UNSOURCED-VALUE: ${unsourced.length} row(s) in ${file} carry a rating, review count or level with no source_url (e.g. ${sample}).`);
}

const providerRows = rowsOf('frontend/data/providers.json');
reportBadRegions('frontend/data/providers.json', providerRows, REGIONS);
const providerDerived = new Set();
for (const rec of providerRows) {
  if (rec && rec.country) providerDerived.add(rec.country);
  if (rec && rec.region) providerDerived.add(rec.region);
}
for (const [file] of FORBIDDEN_FIELDS) {
  reportBadRegions(file, rowsOf(file), providerDerived);
}

/*
 * Per-track default skill arrays. These are the exact lists the old inferSkills() returned when the
 * course text named no skill, so a row carrying one is not describing the course: it is describing
 * its track. On the deployed grid they are the identical chips on every card in a track.
 */
const DEFAULT_SKILL_SETS = [
  'Python|Machine Learning|AI Foundations',
  'Cybersecurity|Network Security|Risk Management',
  'Cloud Computing|DevOps|Infrastructure',
  'HTML5|JavaScript|Web Architecture',
  'Embedded Systems|Hardware|Engineering',
  'Clean Energy|Power Systems|Sustainability',
  'Financial Analysis|Business Strategy|FinTech',
  'Data Analysis|Life Sciences|Research',
  'Digital Policy|Compliance|Legal Frameworks',
  'Career Skills|Industry Foundations',
  // the jobs board's rotating template, which ended every posting's skill list the same way
  'Python|GCP|Terraform|Linux|REST APIs|UX Design|UI Design|R',
  'LLMs|Rust|RAG|UI Design|R',
  'Excel|RAG|UI Design|R',
  'Node.js|Excel|Kotlin|UX Design|UI Design|R',
  'LLMs|Git|Prompt Engineering|UI Design|R',
].map((s) => s.toLowerCase());

for (const file of ['frontend/data/courses-catalog.json', 'database/registry/courses-catalog.json', 'database/nosql/courses-catalog.json', 'frontend/data/opportunities.json', 'database/nosql/opportunities.json', 'frontend/data/jobs-live.json']) {
  const rows = rowsOf(file);
  const hits = rows.filter((row) => Array.isArray(row && row.skills)
    && DEFAULT_SKILL_SETS.includes(row.skills.join('|').toLowerCase()));
  if (hits.length === 0) continue;
  fabrications += 1;
  const sample = hits.slice(0, 3).map((row) => row.id || row.title || '(no id)').join(', ');
  console.error(`DEFAULT-SKILLS: ${hits.length} row(s) in ${file} carry a per-track default skill list (e.g. ${sample}). The course never stated those skills.`);
}

if (fabrications > 0) {
  console.error('');
  console.error(`${fabrications} fabricated-field check(s) failed. A value the source never stated would`);
  console.error('be printed to visitors as fact. Fix the generator or the data before this build ships.');
  process.exit(1);
}

console.log('no fabricated fields in the shipped data');
