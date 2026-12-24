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
const { isUnclosedTitle } = require('./title-brackets');
const path = require('path');
const { readMergeReport, readArchiveReport, verifiedArchived, floorFor } = require('../lib/merge-floor');
const { twinDrift, pairCoverage } = require('../../backend/lib/export-mirrors');
const { countsFromFiles } = require('../../backend/lib/counts-from-files');
const { placeholderReason } = require('../../backend/lib/placeholder-descriptions');
const { readLinkCheck } = require('../lib/link-check');
const { MIN_DESCRIPTION_CHARS } = require('../../backend/lib/description-minimum');

const root = path.join(__dirname, '..', '..');

/* One read per file, however many checks ask for it. The catalogue is 64MB and this script asked
 * for it seven times, providers.json six, opportunities and jobs-live four each: every one of those
 * was a fresh read and a fresh parse of the same bytes, and on a 34,454-row catalogue that is a
 * third of the guard's time spent re-reading what it already had. The cache changes nothing a check
 * sees - it is the same parsed document, handed to each of them - and the guard is one process, so
 * the memory it holds is the memory it was holding anyway, just not released between checks. */
const jsonCache = new Map();
function readJson(rel) {
  if (!jsonCache.has(rel)) jsonCache.set(rel, JSON.parse(fs.readFileSync(path.join(root, rel), 'utf-8')));
  return jsonCache.get(rel);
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

/*
 * Every count in counts.json is checked here, not only the three a page happened to read. Each one
 * is recomputed from the files the site serves with the export's own function, so a figure cannot
 * drift from the data it describes without failing the build. This used to compare courses,
 * internships and providers and leave the other eleven unguarded, which is how a provider floor of
 * 5,304, a shipped count of 5,297 and a second floor of 5,277 could all ship at once.
 */
const counts = readJson('frontend/data/counts.json');
const measured = countsFromFiles({
  courses: readJson('frontend/data/courses-catalog.json'),
  providers: readJson('frontend/data/providers.json'),
  listings: readJson('frontend/data/provider-courses.json'),
  opportunities: readJson('frontend/data/opportunities.json'),
  arabic: readJson('frontend/data/courses-arabic.json'),
  logos: readJson('frontend/data/provider-logos.json'),
  jobsFile: readJson('frontend/data/jobs-live.json'),
});

/** counts.json is JSON: two objects hold the same count when they say the same thing, in any order */
function sameCount(a, b) {
  if (a === b) return true;
  const canon = (value) => {
    if (Array.isArray(value)) return value.map(canon);
    if (value && typeof value === 'object') {
      return Object.keys(value).sort().map((key) => [key, canon(value[key])]);
    }
    return value;
  };
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}

/** what a figure is, for a message a person reads */
function describeCount(value) {
  if (Array.isArray(value)) return `${value.length} entries`;
  if (value && typeof value === 'object') return `${Object.keys(value).length} keys`;
  return String(value);
}

/** for a map of counts, the entries that disagree rather than the whole map */
function countDiff(stated, actual) {
  const a = stated && typeof stated === 'object' ? stated : {};
  const b = actual && typeof actual === 'object' ? actual : {};
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((key) => Number(a[key] || 0) !== Number(b[key] || 0))
    .slice(0, 8)
    .map((key) => `${key} ${Number(a[key] || 0)} vs ${Number(b[key] || 0)}`)
    .join(', ');
}

let failures = 0;
/* what failed, by the tag the failing line already prints: the summary names these rather than
 * claiming every failure is a disagreement with counts.json */
const failedChecks = [];
for (const [name, actual] of Object.entries(measured)) {
  const stated = counts[name];
  if (sameCount(stated, actual)) {
    console.log(`ok ${name}: ${describeCount(actual)}`);
    continue;
  }
  failures += 1;
  failedChecks.push('MISMATCH');
  const detail = stated && typeof stated === 'object' && actual && typeof actual === 'object'
    ? countDiff(stated, actual)
    : `${describeCount(stated)} vs ${describeCount(actual)}`;
  console.error(`MISMATCH ${name}: counts.json and the files it counts disagree (${detail})`);
}

/*
 * Every file that ships in frontend/data and in database/registry has one direction, and this is
 * where the pairs a producer other than the export keeps in step are checked. providers.json is the
 * export's own mirror and is checked before it builds; jobs-live.json, provider-coverage.json and
 * sync-diff.json are written to both paths by the ingest, the connector generator and the sync
 * comparison, and nothing compared them. A hand edit to one copy of any of them was a green build:
 * the seed read the shipped copy, the producer rewrote the other on its next run, and the two
 * described different pictures. A pair in neither list - mirrored or directional - fails here too,
 * so a second copy cannot appear without someone saying which way it runs.
 */
const pairProblems = [...twinDrift(root), ...pairCoverage(root)];
if (pairProblems.length) {
  for (const line of pairProblems) console.error(`PAIR ${line}`);
  console.error('');
  console.error(`${pairProblems.length} pair(s) of shipped copies are not in step. A file that ships in two places has one`);
  console.error('direction: fix the copy its producer writes, and never edit the copy it does not.');
  process.exit(1);
}
console.log('ok pairs: every file that ships in two places is declared, and the mirrored pairs agree');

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
/*
 * The shipped copy is the registry copy with two documents applied to it, and the comparison has
 * to read them or it reports the corrections themselves as drift:
 *
 *   course-corrections.json  rows whose facts a page check corrected. The corrections are applied
 *                            to the harvest copies here before comparing fields, because the
 *                            registry keeps the values the harvest found and the shipped copy
 *                            carries the measured ones.
 *   descriptionSource        a field only the shipped copy carries: how the excerpt was measured.
 *                            The harvest has nothing to say about it, and neither has description,
 *                            which is an excerpt here and the full text there.
 *
 * What is NOT applied any more is the removal list. A row a page check showed is not a course, and
 * the copies used to keep it anyway - "the registry is the harvest's own record" - while the seed
 * filtered it out. One run of one seed then put 10,272 documents in the document store beside
 * 10,270 rows in MySQL, and this check read the removal list, so it agreed with both. The removal
 * is now a failure: if a copy holds a row the corrections removed, the build stops.
 *
 * A correction overwrites only fields the registry row already has, so a note kept for a person
 * reading the file (the evidence line, the removal reason) can never reach the comparison.
 */
const correctionsDoc = readJson('database/registry/course-corrections.json');
const CORRECTIONS = new Map(((correctionsDoc && correctionsDoc.corrections) || []).map((row) => [String(row.id), row]));
const REMOVED = new Set(((correctionsDoc && correctionsDoc.removed) || []).map((row) => String(row.id)));
const SHIPPED_ONLY = ['description', 'descriptionSource'];
const applyCorrections = (rows) => rows
  .filter((row) => row)
  .map((row) => {
    const fix = CORRECTIONS.get(String(row.id));
    if (!fix) return row;
    const out = Object.assign({}, row);
    for (const [field, value] of Object.entries(fix)) {
      if (field in out) out[field] = value;
    }
    return out;
  });
// Everything else has to match, so the comparison drops the fields the two copies carry for
// different reasons and keeps the rest.
/** every object's keys in one order at every level, so a comparison can be about values */
function sortedDeep(value) {
  if (Array.isArray(value)) return value.map(sortedDeep);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = sortedDeep(value[key]);
    return out;
  }
  return value;
}

const byId = (rows) => new Map(rows.filter((row) => row && row.id).map((row) => {
  const body = Object.assign({}, row);
  for (const field of SHIPPED_ONLY) delete body[field];
  // The same fields in a different order are the same row. JSON.stringify keeps insertion order,
  // so comparing the rows raw made this a check on key order: shipping the export's catalogue
  // against a registry copy the merge had written in another order reported 174 rows as differing
  // in content when not one value had moved. It is sorted away at every level, because the rows
  // that first tripped this differed only inside a nested mergedFrom entry - a top-level sort left
  // them reported as content drift, which is the same false alarm one level down.
  return [row.id, JSON.stringify(sortedDeep(body))];
}));
/*
 * A removed row must not sit in any copy. This is the check that would have caught the two ids the
 * seed deleted on its way to the table: the shipped file never held them, the harvest copies did,
 * and the seed's document store read the harvest copy directly.
 */
/* A removal recorded today has not had a run to apply it yet: the seed filters the removal list, so
   the row leaves the tree on the next seed, not when the entry is written. A removal the catalogue
   has already had a chance to drop - one recorded on or before the day the catalogue was written -
   is still a failure, because then something did not apply it. */
const catalogueWrittenDay = String((() => {
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(root, 'frontend', 'data', 'counts.json'), 'utf-8'));
    return doc && doc.generated ? String(doc.generated) : '';
  } catch (err) {
    return '';
  }
})());
const removalDay = new Map();
try {
  const doc = JSON.parse(fs.readFileSync(path.join(root, 'database', 'registry', 'course-corrections.json'), 'utf-8'));
  for (const row of doc.removed || []) if (row && row.id) removalDay.set(String(row.id), String(row.removed || ''));
} catch (err) {
  // no corrections document: every removed id is unexplained, which is what the failure below says
}
for (const file of CATALOGUE_COPIES) {
  const stillThere = [...idsOf(rowsOf(file))].filter((id) => REMOVED.has(String(id)));
  if (!stillThere.length) continue;
  const pending = stillThere.filter((id) => catalogueWrittenDay && (removalDay.get(String(id)) || '') > catalogueWrittenDay);
  const overdue = stillThere.filter((id) => !pending.includes(id));
  if (pending.length && !overdue.length) {
    console.warn(`REMOVED-ROW-PENDING ${file}: ${pending.length} row(s) are listed for removal after this catalogue was written (${catalogueWrittenDay}); the next seed removes them`);
    continue;
  }
  failures += 1;
  failedChecks.push('REMOVED-ROW');
  console.error(`REMOVED-ROW ${file}: ${overdue.length} row(s) a page check removed are still in this copy (${overdue.slice(0, 6).join(', ')}${overdue.length > 6 ? ', ...' : ''})`);
}
const frontendIds = idsOf(rowsOf(CATALOGUE_COPIES[0]));
const frontendRows = byId(rowsOf(CATALOGUE_COPIES[0]));
for (const file of CATALOGUE_COPIES.slice(1)) {
  const rows = applyCorrections(rowsOf(file));
  const ids = idsOf(rows);
  const missing = [...frontendIds].filter((id) => !ids.has(id));
  const extra = [...ids].filter((id) => !frontendIds.has(id));
  const differing = [...byId(rows).entries()].filter(([id, body]) => frontendRows.has(id) && frontendRows.get(id) !== body).map(([id]) => id);
  if (missing.length === 0 && extra.length === 0 && differing.length === 0) continue;
  failures += 1;
  failedChecks.push('COPY-DRIFT');
  console.error(`COPY-DRIFT ${file}: ${missing.length} course(s) missing that frontend/data holds, ${extra.length} it does not, ${differing.length} that differ in content (e.g. ${missing[0] || extra[0] || differing[0] || ''})`);
}

/*
 * How many providers have at least one course.
 *
 * counts.json takes this from provider-courses.json, which is an export of the seed's grouping, so
 * nothing compared it to the catalogue itself. The two read 1,156 while the catalogue carries 1,179
 * distinct provider NAMES, which looks like a 23-provider disagreement and is not one: 22 providers
 * are named two ways in the catalogue - "Microsoft Learn" beside "Microsoft", "Google Cloud
 * Platform" beside "Google Cloud" - and the alias map in backend/lib/provider-names.js is what folds
 * them. This recomputes the figure with that same rule, so a real drift and a second name can never
 * be read as each other again, and a name that resolves to no provider at all fails here.
 */
const pwcRules = require('../../backend/lib/provider-names');
const pwcProviderRows = rowsOf('frontend/data/providers.json');
const pwcByName = new Map();
const pwcSlugs = new Set();
for (const row of pwcProviderRows) {
  if (!row) continue;
  if (row.slug) pwcSlugs.add(String(row.slug));
  if (row.name) pwcByName.set(String(row.name).trim().toLowerCase(), String(row.slug || ''));
}
const pwcCatalogue = rowsOf('frontend/data/courses-catalog.json');
const pwcBySlug = new Map();
const pwcNamesSeen = new Set();
const pwcUnresolved = new Set();
for (const row of pwcCatalogue) {
  if (!row || !row.provider) continue;
  const name = String(row.provider).trim();
  pwcNamesSeen.add(name);
  const slug = pwcRules.providerSlugForName(name, pwcByName, pwcSlugs);
  if (!slug) { pwcUnresolved.add(name); continue; }
  pwcBySlug.set(slug, (pwcBySlug.get(slug) || 0) + 1);
}
if (pwcBySlug.size !== counts.providersWithCourses) {
  failures += 1;
  failedChecks.push('PROVIDERS-WITH-COURSES');
  console.error(`PROVIDERS-WITH-COURSES counts.json says ${counts.providersWithCourses}, the catalogue's own rows name ${pwcBySlug.size} provider(s) holding at least one course`);
} else {
  console.log(`ok providersWithCourses: ${pwcBySlug.size} provider(s) hold at least one of the ${pwcCatalogue.length} catalogue rows, under ${pwcNamesSeen.size} distinct provider name(s)`);
}
if (pwcUnresolved.size) {
  failures += 1;
  failedChecks.push('PROVIDER-UNRESOLVED');
  console.error(`PROVIDER-UNRESOLVED ${pwcUnresolved.size} catalogue provider name(s) resolve to no provider in frontend/data/providers.json (${[...pwcUnresolved].slice(0, 5).join(', ')})`);
}

/*
 * Whitespace a name should never have carried.
 *
 * ae5536a3 found seven provider names with a trailing space - "IBM ", "Yad Vashem ", "Board
 * Infinity " - and stripping them took the catalogue's distinct name count from 1,184 to 1,179
 * without changing one row's provider. Nothing objected for as long as they were there, because
 * the seed trims a name before it looks the provider up, so the only place the space was ever
 * visible was the count nobody was comparing. A string that ships to a page with a space on the
 * end is a value two spellings of one thing, and every count of "how many" then depends on which
 * spelling the counter happened to use.
 *
 * Two rules, both exact: no shipped catalogue string carries leading or trailing whitespace, and
 * no two provider names differ only by case or by surrounding space. The second is what the
 * first cannot see - "NVIDIA" beside "Nvidia" is a trailing space's cousin and reads as one
 * provider to a reader and two to a Set.
 */
const cwcFiles = ['database/registry/courses-catalog.json', 'frontend/data/courses-catalog.json'];
const cwcWhitespace = [];
const cwcNameVariants = new Map();
for (const file of cwcFiles) {
  let cwcRows = [];
  try {
    const doc = readJson(file);
    cwcRows = Array.isArray(doc) ? doc : doc.courses || doc.records || [];
  } catch (err) {
    continue;
  }
  for (const row of cwcRows) {
    if (!row || typeof row !== 'object') continue;
    for (const [field, value] of Object.entries(row)) {
      if (typeof value === 'string' && value !== value.trim()) {
        cwcWhitespace.push({ file, id: String(row.id || ''), field, value });
      }
    }
    const name = row.provider;
    if (typeof name === 'string' && name) {
      const key = name.trim().toLowerCase();
      if (!cwcNameVariants.has(key)) cwcNameVariants.set(key, new Map());
      const spellings = cwcNameVariants.get(key);
      spellings.set(name, (spellings.get(name) || 0) + 1);
    }
  }
}
if (cwcWhitespace.length) {
  failures += 1;
  failedChecks.push('CATALOGUE-WHITESPACE');
  for (const hit of cwcWhitespace.slice(0, 10)) {
    console.error(`CATALOGUE-WHITESPACE ${hit.file}: ${hit.id} field "${hit.field}" is ${JSON.stringify(hit.value.slice(0, 40))}`);
  }
  if (cwcWhitespace.length > 10) console.error(`  ... ${cwcWhitespace.length - 10} more`);
  console.error('A catalogue string ships to a page exactly as written: strip it, then reseed and run npm run data:export.');
}
const cwcVariants = [...cwcNameVariants.values()].filter((spellings) => spellings.size > 1);
if (cwcVariants.length) {
  failures += 1;
  failedChecks.push('PROVIDER-NAME-VARIANT');
  for (const spellings of cwcVariants.slice(0, 10)) {
    console.error(`PROVIDER-NAME-VARIANT ${[...spellings.keys()].map((name) => JSON.stringify(name)).join(' / ')} are one provider spelled ${spellings.size} ways (${[...spellings.values()].join(' and ')} row(s))`);
  }
  console.error('One provider has one spelling: take the registry\'s, from frontend/data/providers.json, then reseed and run npm run data:export.');
}
if (!cwcWhitespace.length && !cwcVariants.length) {
  console.log(`ok catalogue strings: ${cwcFiles.length} shipped copies carry no leading or trailing whitespace, and ${cwcNameVariants.size} distinct provider name(s) are each spelled one way`);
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
  failedChecks.push('SHARDS');
  console.error(`SHARDS: ${shardMissing} excerpt(s) with no full text in their shard, ${shardMismatch} whose shard text does not continue the excerpt.`);
}

const titleRows = (() => {
  try {
    const doc = readJson('frontend/data/courses-catalog.json');
    return Array.isArray(doc) ? doc : doc.courses || doc.records || [];
  } catch (err) {
    return [];
  }
})();

/*
 * A title that ends with a bracket it never closes is a title something cut in half.
 *
 * Four rows arrived that way in the initial import: "Esame di prova CompTIA Project+ (PK0",
 * "Full-Time Programs (A", "Master Télécommunications et Multimédia (M", "...(M.A. EFA". Each one
 * stops exactly where a trailing hyphen and code were removed, which is the signature of a
 * transformation, not of a page. There is no such transformation in this tree: nothing in scripts,
 * backend or frontend touches the tail of a course title, and git log finds no commit in which any
 * of the four was whole, so the cut predates the repository's own history and there is no stripper
 * here to fix. The durable protection is therefore a door rather than a repair: the four titles
 * were read back from their own pages and corrected in database/registry/course-corrections.json,
 * and this refuses to ship a new one.
 *
 * The count is in the failure line, so the next one is easy to find, and the check reads the
 * shipped catalogue, which is what a reader sees.
 */
const unclosedTitles = titleRows.filter((row) => isUnclosedTitle(row && row.title));
console.log(`titles: ${unclosedTitles.length} of ${titleRows.length} end with a bracket they never close`);
if (unclosedTitles.length > 0) {
  for (const row of unclosedTitles.slice(0, 10)) {
    console.error(`CUT-TITLE ${row.id}: ${JSON.stringify(String(row.title).slice(-40))} (${row.provider})`);
  }
  console.error('');
  console.error(`${unclosedTitles.length} of ${titleRows.length} course titles end with a bracket they never close: a`);
  console.error('title cut in half by whatever removed its tail. Read each one back from its own page, correct');
  console.error('it in database/registry/course-corrections.json, then reseed and run npm run data:export.');
  process.exit(1);
}

if (failures > 0) {
  console.error('');
  console.error(`${failures} data check(s) failed: ${[...new Set(failedChecks)].join(', ')}.`);
  console.error('Each line above names the file and the row it is about, and counts.json is only one of');
  console.error('the files these checks compare. Fix what the failing line names, not the count, and do');
  console.error('not ship until it passes.');
  process.exit(1);
}

console.log('data counts agree with counts.json');

/*
 * Job identity guard.
 *
 * Jobs are written twice: backend/seed/seed.js seeds them on a fresh database and
 * backend/sync/datasets.js reconciles them on every sync. They used to key a posting differently -
 * the seed by the row's position in the file (job-0001 ... job-0516), the sync by apply_url - so no
 * synced row could ever match a seeded one and every reconcile inserted the whole file again: 516
 * seeded rows plus 512 url-keyed rows made 1,028 rows for 512 postings, and the count went up by
 * 512 on every run. Both writers call backend/lib/job-identity.js now. These checks keep it that way.
 */
let jobFailures = 0;
/* Which guards failed, by name. The counter alone could not say: every guard adds to it, and the
   closing sentence used to call all of them "identity" checks. On 2026-12-15 that sentence told the
   landing lane a job identity check had failed when the failing guard was the shard check, and the
   best part of a night went into hunting a duplication that was not there. A red run names the
   check that is red now. */
const failedJobChecks = [];
const { jobExternalId, normaliseUrl } = require(path.join(root, 'backend', 'lib', 'job-identity.js'));
const jobRows = rowsOf('frontend/data/jobs-live.json');

// One posting, one id: no two rows in the shipped file may collapse onto the same key.
const jobIds = jobRows.map((row) => jobExternalId(row));
const jobIdSet = new Set(jobIds);
if (jobIdSet.size !== jobRows.length) {
  jobFailures += 1;
  failedJobChecks.push('JOBS-IDENTITY');
  const seen = new Set();
  const dupes = [];
  for (const id of jobIds) {
    if (seen.has(id)) dupes.push(id);
    seen.add(id);
  }
  console.error(`JOBS-IDENTITY: ${jobRows.length} rows produce ${jobIdSet.size} ids, so ${dupes.length} posting(s) would be written twice (e.g. ${dupes.slice(0, 3).join(', ')})`);
}

// No two rows may be the same posting under different spellings of the same url.
const postingKey = (row) => [
  String((row && row.title) || '').trim().toLowerCase(),
  String((row && row.company) || '').trim().toLowerCase(),
  normaliseUrl(row && row.apply_url),
].join('|');
const postingKeys = jobRows.map(postingKey);
if (new Set(postingKeys).size !== jobRows.length) {
  jobFailures += 1;
  failedJobChecks.push('JOBS-DUPLICATE');
  const counts = new Map();
  for (const key of postingKeys) counts.set(key, (counts.get(key) || 0) + 1);
  const repeated = [...counts.entries()].filter(([, n]) => n > 1).map(([key]) => key.split('|')[0]);
  console.error(`JOBS-DUPLICATE: ${repeated.length} posting(s) appear more than once by title, company and apply_url (e.g. ${repeated.slice(0, 3).join(', ')})`);
}

/*
 * On a freshly seeded database the FIRST reconcile must add zero.
 *
 * The weaker assertion - that a second reconcile adds zero - is green on a doubled database: with a
 * positional seed the first reconcile inserts all 512 url-keyed rows and the second inserts nothing.
 * So this extracts the id expression each writer actually uses and compares the two sets: every id
 * the reconciler produces must already exist after seeding, which makes the first pass insert 0.
 */
function idExpressionOf(source, file, anchor) {
  // scope the search to the job writer itself: the same file keys courses and internships too
  const start = source.indexOf(anchor);
  const body = start === -1 ? '' : source.slice(start, source.indexOf('\nfunction ', start + anchor.length) === -1 ? source.length : source.indexOf('\nfunction ', start + anchor.length));
  const match = body.match(/const externalId = (.+?);\r?\n/);
  if (!match) {
    jobFailures += 1;
    failedJobChecks.push('JOBS-ID-EXPRESSION');
    console.error(`JOBS-ID-EXPRESSION: no "const externalId = ..." line found in ${anchor} inside ${file}`);
    return null;
  }
  try {
    return new Function('j', 'index', 'jobExternalId', `return (${match[1]});`);
  } catch (err) {
    jobFailures += 1;
    failedJobChecks.push('JOBS-ID-EXPRESSION');
    console.error(`JOBS-ID-EXPRESSION: ${file} builds its id from an expression this guard cannot read (${err.message})`);
    return null;
  }
}

const seedIdOf = idExpressionOf(fs.readFileSync(path.join(root, 'backend', 'seed', 'seed.js'), 'utf-8'), 'backend/seed/seed.js', 'seedJobs');
const syncIdOf = idExpressionOf(fs.readFileSync(path.join(root, 'backend', 'sync', 'datasets.js'), 'utf-8'), 'backend/sync/datasets.js', 'function buildJobRows');
if (seedIdOf && syncIdOf) {
  const seededIds = new Set(jobRows.map((row, index) => seedIdOf(row, index, jobExternalId)));
  const reconciledIds = new Set(jobRows.map((row, index) => syncIdOf(row, index, jobExternalId)).filter(Boolean));
  const firstPassInserts = [...reconciledIds].filter((id) => !seededIds.has(id)).length;
  if (firstPassInserts !== 0) {
    jobFailures += 1;
    failedJobChecks.push('JOBS-FIRST-RECONCILE');
    const sample = [...reconciledIds].filter((id) => !seededIds.has(id)).slice(0, 2).join(', ');
    console.error(`JOBS-FIRST-RECONCILE: a first reconcile on a freshly seeded database would insert ${firstPassInserts} row(s) the seed already wrote (e.g. ${sample}). Seeded ids look like ${[...seededIds][0]}, reconciled ids like ${[...reconciledIds][0]}.`);
  }
}

// A writer that stops calling the shared function is the regression itself, so check the call sites.
const seedSource = fs.readFileSync(path.join(root, 'backend', 'seed', 'seed.js'), 'utf-8');
const syncSource = fs.readFileSync(path.join(root, 'backend', 'sync', 'datasets.js'), 'utf-8');
for (const [file, source] of [['backend/seed/seed.js', seedSource], ['backend/sync/datasets.js', syncSource]]) {
  if (source.includes('jobExternalId(')) continue;
  jobFailures += 1;
  failedJobChecks.push('JOBS-KEY-SCHEME');
  console.error(`JOBS-KEY-SCHEME: ${file} does not call jobExternalId, so it keys jobs its own way again`);
}
if (/job-\$\{|padStart\(4,/.test(seedSource)) {
  jobFailures += 1;
  failedJobChecks.push('JOBS-POSITIONAL-KEY');
  console.error('JOBS-POSITIONAL-KEY: backend/seed/seed.js builds a job id from the row position again');
}

/*
 * A posting's full text lives in its shard, and the jobs file carries only the excerpt the card
 * needs. A row whose shard is missing, or whose shard does not continue the excerpt, would print a
 * posting cut off at 240 characters with nothing behind it, which is the defect the shards exist to
 * fix.
 */
const jobShards = new Map();
let jobShardMissing = 0;
let jobShardDisagrees = 0;
for (const row of jobRows) {
  if (!row || !row.description_shard) continue;
  if (!jobShards.has(row.description_shard)) {
    let held = null;
    try {
      held = JSON.parse(fs.readFileSync(path.join(root, 'frontend', 'data', row.description_shard), 'utf-8'));
    } catch (err) {
      held = null;
    }
    jobShards.set(row.description_shard, held);
  }
  const held = jobShards.get(row.description_shard);
  if (!held) {
    jobShardMissing += 1;
    if (jobShardMissing <= 3) console.error(`JOB-SHARD-MISSING ${row.apply_url}: ${row.description_shard} holds no text for it`);
    continue;
  }
  const full = held[row.apply_url];
  const head = String(row.description || '').slice(0, 60);
  if (typeof full !== 'string' || (head && !full.startsWith(head))) {
    jobShardDisagrees += 1;
    if (jobShardDisagrees <= 3) console.error(`JOB-SHARD-MISMATCH ${row.apply_url}: the shard text does not continue its excerpt`);
  }
}
if (jobShardMissing || jobShardDisagrees) {
  jobFailures += 1;
  failedJobChecks.push('JOB-SHARDS');
  console.error(`JOB-SHARDS: ${jobShardMissing} excerpt(s) with no full text in their shard, ${jobShardDisagrees} whose shard text does not continue the excerpt.`);
}

if (jobFailures > 0) {
  const names = [...new Set(failedJobChecks)];
  console.error('');
  console.error(`${jobFailures} job check(s) failed: ${names.join(', ')}.`);
  const keyChecks = ['JOBS-IDENTITY', 'JOBS-DUPLICATE', 'JOBS-FIRST-RECONCILE', 'JOBS-KEY-SCHEME', 'JOBS-POSITIONAL-KEY', 'JOBS-ID-EXPRESSION'];
  if (names.some((name) => keyChecks.includes(name))) {
    console.error('A posting written under two keys lands in the table twice, and every reconcile adds the whole');
    console.error('file again. Fix the key before this ships.');
  }
  process.exit(1);
}

console.log(`ok jobs: ${jobRows.length} rows, ${jobIdSet.size} ids, a first reconcile adds 0`);

/*
 * A number the page prints must be the number the data holds.
 *
 * meta.with_skills said 271 postings carried skills while 61 rows did, and it shipped: the card was
 * measured against the claim and the page could not back it. The count itself was computed the right
 * way - rows whose skills array is not empty - so the defect was not the formula. Nothing compared
 * the claim to the file it travels in, and a hand edit that cleared skill arrays (a85d570 did
 * exactly that) left the number behind. The same edit left meta.total at 516 against 512 rows and
 * the verification split two out of step.
 *
 * So every meta count is recomputed here from the rows in the same file. A label is never widened
 * to cover a gap: if the rows do not carry skills, the number says how many do, and this fails.
 */
const jobDoc = readJson('frontend/data/jobs-live.json');
const jobMeta = (jobDoc && jobDoc.meta) || {};
const jobList = Array.isArray(jobDoc && jobDoc.jobs) ? jobDoc.jobs : [];
const countryTally = {};
for (const row of jobList) {
  const key = row.country || 'Remote / global';
  countryTally[key] = (countryTally[key] || 0) + 1;
}
const metaClaims = [
  ['total', jobMeta.total, jobList.length],
  ['with_skills', jobMeta.with_skills, jobList.filter((row) => Array.isArray(row.skills) && row.skills.length).length],
  ['with_salary_stated', jobMeta.with_salary_stated, jobList.filter((row) => row.salary_range).length],
  ['verified_by_page_load', jobMeta.verified_by_page_load, jobList.filter((row) => String(row.verification || '').startsWith('page loaded')).length],
  ['verified_by_ats_api', jobMeta.verified_by_ats_api, jobList.filter((row) => row.verification && !String(row.verification || '').startsWith('page loaded')).length],
  ['by_country', Object.values(jobMeta.by_country || {}).reduce((sum, n) => sum + Number(n || 0), 0), Object.values(countryTally).reduce((sum, n) => sum + n, 0)],
];
const metaDrift = metaClaims.filter(([, says, holds]) => Number(says || 0) !== Number(holds));
if (metaDrift.length) {
  for (const [field, says, holds] of metaDrift) {
    console.error(`JOB-META-DRIFT meta.${field} claims ${says}, the rows hold ${holds}`);
  }
  console.error('');
  console.error('A number on the page cannot be backed by the data beside it. Re-run the ingestion rather');
  console.error('than editing the claim: every count is computed from the rows it ships with.');
  process.exit(1);
}
console.log(`ok job meta: ${metaClaims.length} counts match the ${jobList.length} rows they ship with (${jobMeta.with_skills} of them carry skills)`);

/*
 * Provider identity guard.
 *
 * A course's provider is a free string from the feed, and the site joins it to a provider record to
 * find the logo and the provider page. The catalogue carried 30 strings that matched no record -
 * "The University of Tokyo" against the record "University of Tokyo" - so those courses had no logo
 * and one university appeared as several providers. Spelling variants are normalised now, and a
 * course offered jointly by several organisations keeps the lead record as its provider and the full
 * string in credit.
 *
 * A name that was absorbed into another provider is a record's alias, not a variant to normalise
 * away: the merge that took 27 duplicate provider rows into the 26 that survived them left 141
 * catalogue rows naming the absorbed name, and rewriting those strings would move 141 card labels.
 * So a string resolves here the way the seed resolves it, through the same function, and only a
 * string that resolves to no record at all fails the build.
 */
let providerFailures = 0;
const providerRecords = rowsOf('frontend/data/providers.json');
const providerNames = new Set(providerRecords.map((p) => String((p && p.name) || '').trim()));
const identity = readJson('frontend/data/provider-identity.json');
const variantMap = new Map(Object.entries(identity.variants || {}));
const compositeMap = new Map(Object.entries(identity.composites || {}));
const { canonicalProviderName } = require(path.join(root, 'backend', 'lib', 'provider-names.js'));

for (const file of ['frontend/data/courses-catalog.json', 'database/registry/courses-catalog.json']) {
  const unmapped = new Map();
  const badCredit = [];
  for (const row of rowsOf(file)) {
    const name = String((row && row.provider) || '').trim();
    if (!name) continue;
    // an absorbed name resolves to the record that survived it, exactly as the seed resolves it
    const resolved = canonicalProviderName(name).trim();
    if (providerNames.has(resolved)) {
      // a row mapped from a partnership must still carry the string the partnership was credited with
      const credit = String((row && row.credit) || '').trim();
      if (credit && !compositeMap.has(credit)) badCredit.push(credit);
      continue;
    }
    if (compositeMap.has(name)) continue;
    unmapped.set(name, (unmapped.get(name) || 0) + 1);
  }
  if (unmapped.size) {
    providerFailures += 1;
    const detail = [...unmapped.entries()].slice(0, 3).map(([s, n]) => `"${s}" x${n}`).join(', ');
    console.error(`PROVIDER-UNMAPPED ${file}: ${unmapped.size} provider string(s) match no record and no identity entry (${detail})`);
  }
  if (badCredit.length) {
    providerFailures += 1;
    console.error(`PROVIDER-CREDIT ${file}: ${badCredit.length} row(s) carry a credit that is not a mapped partnership (e.g. "${badCredit[0]}")`);
  }
}

for (const [kind, map] of [['variants', variantMap], ['composites', compositeMap]]) {
  for (const [key, value] of map) {
    const target = kind === 'variants' ? value : (value && value.provider);
    if (providerNames.has(target)) continue;
    providerFailures += 1;
    console.error(`PROVIDER-BAD-TARGET: provider-identity.json ${kind} entry "${key}" points at "${target}", which is not a provider record`);
  }
}

if (providerFailures > 0) {
  console.error('');
  console.error(`${providerFailures} provider identity check(s) failed. A course whose provider matches no record`);
  console.error('gets no logo and splits that organisation across the provider page. Fix the data before this ships.');
  process.exit(1);
}

console.log(`ok providers: every catalogue provider string resolves to a record (${providerNames.size} records, ${compositeMap.size} partnerships)`);

/*
 * Course link guard.
 *
 * On Dec 8 every Coursera enrollment URL was checked once: 4,224 of them, HEAD only, redirects
 * followed. 46 were 404 and genuinely gone, and 161 redirected to /projects/<slug>, which is how
 * Coursera marks a Guided Project rather than a course. Both facts are recorded in
 * database/checks/coursera-linkcheck-2026-12-08.csv, which stays in the repo as the evidence.
 *
 * A dead row is a card that 404s, and a Guided Project presented as a course is a false label, so
 * the catalogue must keep up with the file: no dead URL may come back through a feed, and a row the
 * file records as a project must say so. The CSV is read here rather than a list copied into this
 * guard, so the evidence and the check cannot drift apart.
 */
let courseFailures = 0;
/* The evidence file is dated in its own name, and scripts/lib/link-check.js refuses it once it is
   older than seven days, or when the run that wrote it did not finish. Reading a stale file as though
   it were today's is the shape of a check that cannot fail: it reports "no dead links" about a day
   fifteen days gone. A refusal is a failure here, and it says which file and how old. */
const linkCheckResult = readLinkCheck();
const linkCheck = linkCheckResult.state === 'ok' ? linkCheckResult : null;
if (linkCheckResult.state !== 'ok') {
  courseFailures += 1;
  console.error(linkCheckResult.message);
} else {
  console.log(linkCheckResult.message);
}

if (linkCheck) {
  /* A row whose fix is already recorded is a pending state, not a new fault: the seed removes what
     course-corrections.json lists, and the harvest relabels a project the check saw. Both land on the
     next run, and a gate that stays red until then is a gate people learn to ignore. The tolerance is
     narrow on purpose: a dead row NOT listed still fails, and a project row still fails once the
     catalogue has been written after the check, because then the relabel had its chance. */
  const listedForRemoval = new Set((() => {
    try {
      const doc = JSON.parse(fs.readFileSync(path.join(root, 'database', 'registry', 'course-corrections.json'), 'utf-8'));
      return (doc.removed || []).map((row) => String(row.id || '')).filter(Boolean);
    } catch (err) {
      return [];
    }
  })());
  const catalogueDay = String((counts && counts.generated) || '');
  const checkIsNewer = Boolean(linkCheck.dated && catalogueDay && linkCheck.dated > catalogueDay);
  for (const file of ['frontend/data/courses-catalog.json', 'database/registry/courses-catalog.json']) {
    const normUrl = (u) => String(u || '').trim().replace(/\/+$/, '').toLowerCase();
    const rows = rowsOf(file);
    const dead = rows.filter((row) => linkCheck.dead.has(normUrl(row && row.enrollmentUrl)));
    const deadListed = dead.filter((row) => listedForRemoval.has(String((row && row.id) || '')));
    const deadOpen = dead.filter((row) => !listedForRemoval.has(String((row && row.id) || '')));
    if (deadListed.length && !deadOpen.length) {
      console.warn(`COURSE-DEAD-LISTED ${file}: ${deadListed.length} row(s) point at a URL the link check of ${linkCheck.dated} recorded as 404 and are already listed for removal in course-corrections.json; the next seed removes them`);
    }
    if (deadOpen.length) {
      courseFailures += 1;
      const sample = deadOpen.slice(0, 2).map((row) => row.id).join(', ');
      console.error(`COURSE-DEAD ${file}: ${deadOpen.length} row(s) point at a URL the link check recorded as 404 and are not listed for removal (e.g. ${sample})`);
    }
    const unlabelled = rows.filter((row) => linkCheck.projects.has(normUrl(row && row.enrollmentUrl)) && String((row && row.type) || '') !== 'Guided Project');
    if (unlabelled.length && checkIsNewer) {
      console.warn(`COURSE-TYPE-PENDING ${file}: ${unlabelled.length} row(s) the link check of ${linkCheck.dated} saw redirect to /projects/ still say course, and the catalogue was written ${catalogueDay}; the next harvest relabels them`);
    } else if (unlabelled.length) {
      courseFailures += 1;
      const sample = unlabelled.slice(0, 2).map((row) => row.id).join(', ');
      console.error(`COURSE-TYPE ${file}: ${unlabelled.length} row(s) the link check saw redirect to /projects/ still present themselves as courses (e.g. ${sample})`);
    }
    const invented = rows.filter((row) => row && row.type && String(row.type) !== 'Guided Project');
    if (invented.length) {
      courseFailures += 1;
      console.error(`COURSE-TYPE ${file}: ${invented.length} row(s) carry a type this guard cannot source (e.g. "${invented[0].type}")`);
    }
  }
  const typed = rowsOf('frontend/data/courses-catalog.json').filter((row) => row && row.type === 'Guided Project').length;
  if (counts.guidedProjects !== typed) {
    courseFailures += 1;
    console.error(`COURSE-COUNT: counts.json says ${counts.guidedProjects} guided project(s), the catalogue holds ${typed}`);
  }
}

if (courseFailures > 0) {
  console.error('');
  console.error(`${courseFailures} course link check(s) failed. A card that 404s, or a Guided Project labelled as a`);
  console.error('course, is a claim the site cannot stand behind. Fix the data before this ships.');
  process.exit(1);
}

/*
 * Certificate label guard.
 *
 * A certificate label is a claim about what a course grants, and two things may put one on a row:
 * the source's own certificate name, and the one access label the ingestion derives itself
 * (`certificateLabel()` in scripts/ingestion/reverse-api-ingestion.js). "Free Audit / Verified
 * Option" was derived once, removed from the code, and kept wearing on 1,912 stored rows, because a
 * stored row only changes when a run reaches it and nothing asserted the label's vocabulary. This
 * is that assertion: a label that reads as an access claim and is not one the code can produce is a
 * claim invented, and the run fails on it.
 */
const DERIVED_ACCESS_LABELS = new Set(['Free Audit Available']);
const ACCESS_LABEL_SHAPE = /free audit|verified option|financial aid|free certificate/i;
let certificateFailures = 0;
for (const file of ['frontend/data/courses-catalog.json', 'database/registry/courses-catalog.json']) {
  const rows = rowsOf(file);
  const fabricated = rows.filter((row) => row && typeof row.certificate === 'string'
    && ACCESS_LABEL_SHAPE.test(row.certificate) && !DERIVED_ACCESS_LABELS.has(row.certificate));
  if (fabricated.length) {
    certificateFailures += 1;
    const sample = fabricated.slice(0, 3).map((row) => `${row.id} "${row.certificate}"`).join(', ');
    console.error(`CERTIFICATE-LABEL ${file}: ${fabricated.length} row(s) carry an access label the code cannot produce (e.g. ${sample})`);
  }
}
if (certificateFailures > 0) {
  console.error('');
  console.error('A certificate label is a claim about what a course grants. A label the code no longer');
  console.error('derives and no source states is that claim invented. Fix the data before this ships.');
  process.exit(1);
}

/*
 * Licence credit guard.
 *
 * Every licence a record carries must have its credit wording on file here, verbatim, so a new
 * licence cannot arrive in the catalogue without the words the licence requires. A row whose
 * licence is not listed, or whose attribution text differs from the wording on file, fails: the
 * site would be publishing the record without the credit it owes.
 */
const LICENCE_CREDIT = {
  'CC BY 3.0': { attribution: 'Metadata from the OpenLearn dataset, The Open University, CC BY 3.0' },
  'CC BY-NC-SA 4.0': { attribution: null }
};
let licenceFailures = 0;
for (const file of ['frontend/data/courses-catalog.json', 'database/registry/courses-catalog.json']) {
  const rows = rowsOf(file);
  const unknown = rows.filter((row) => row && row.license && !Object.prototype.hasOwnProperty.call(LICENCE_CREDIT, String(row.license)));
  if (unknown.length) {
    licenceFailures += 1;
    const sample = unknown.slice(0, 2).map((row) => `${row.id} "${row.license}"`).join(', ');
    console.error(`LICENCE-CREDIT ${file}: ${unknown.length} row(s) carry a licence with no credit wording on file (e.g. ${sample}). Add the licence and its required words to LICENCE_CREDIT before shipping it.`);
  }
  const wrong = rows.filter((row) => {
    if (!row || !row.license) return false;
    const spec = LICENCE_CREDIT[String(row.license)];
    if (!spec) return false;
    const carried = row.attribution ? String(row.attribution).trim() : null;
    if (spec.attribution === null) return carried !== null;
    return carried !== spec.attribution;
  });
  if (wrong.length) {
    licenceFailures += 1;
    const sample = wrong.slice(0, 2).map((row) => row.id).join(', ');
    console.error(`LICENCE-CREDIT ${file}: ${wrong.length} row(s) do not carry the credit wording on file for their licence (e.g. ${sample})`);
  }
}
if (licenceFailures > 0) {
  console.error('');
  console.error(`${licenceFailures} licence credit check(s) failed. A record we cannot credit correctly must not ship.`);
  process.exit(1);
}
console.log(`ok licences: ${Object.keys(LICENCE_CREDIT).length} licence(s) have credit wording on file, every row carrying one matches it`);

if (linkCheck) console.log(`ok links: ${linkCheck.dead.size} dead url(s) absent from all three copies, ${linkCheck.projects.size} guided project(s) labelled`);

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
/*
 * `deadline` and `endDate` join the opportunities lists for the same reason the hashed dates sit in
 * the course lists: the value was ours, not the source's. The 18 internship rows that carried one
 * were dated by scripts/ingestion/lib/internship-seeds.js by hand - none of those pages publishes a
 * closing date - and the card printed it as "Apply by: 31 Mar 2027" and the details page as
 * "Deadline". Removed 2026-12-15. A row that ever earns a real one is a row that records where the
 * date was read, and that arrives as its own decision rather than as a value in this file.
 */
const FORBIDDEN_FIELDS = [
  ['frontend/data/courses-catalog.json', ['enrolledCount', 'startDate', 'endDate', 'verifiedAt', 'applicantsCount']],
  ['database/registry/courses-catalog.json', ['enrolledCount', 'startDate', 'endDate', 'verifiedAt', 'applicantsCount']],
  ['frontend/data/opportunities.json', ['enrolledCount', 'startDate', 'endDate', 'deadline', 'verifiedAt', 'applicantsCount']],
  ['database/registry/opportunities.json', ['enrolledCount', 'startDate', 'endDate', 'deadline', 'verifiedAt', 'applicantsCount']],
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

for (const file of ['frontend/data/courses-catalog.json', 'database/registry/courses-catalog.json']) {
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

for (const file of ['frontend/data/courses-catalog.json', 'database/registry/courses-catalog.json', 'frontend/data/opportunities.json', 'frontend/data/jobs-live.json']) {
  const rows = rowsOf(file);
  const hits = rows.filter((row) => Array.isArray(row && row.skills)
    && DEFAULT_SKILL_SETS.includes(row.skills.join('|').toLowerCase()));
  if (hits.length === 0) continue;
  fabrications += 1;
  const sample = hits.slice(0, 3).map((row) => row.id || row.title || '(no id)').join(', ');
  console.error(`DEFAULT-SKILLS: ${hits.length} row(s) in ${file} carry a per-track default skill list (e.g. ${sample}). The course never stated those skills.`);
}

/*
 * A workplace value is not pay. The opportunity rows carry one pay field, and the internships
 * page prints it under "Pay", so a row whose stipend reads "On-site / Hybrid" tells a visitor
 * they will be paid on-site. The words below are the workplace vocabulary the pipeline actually
 * uses: the jobs ingestion stores `remote` as a boolean, the API buckets a posting with no country
 * as "Remote / global", the For You facets say "Remote" and "On site", and the opportunity records
 * carry "In-Office" and "Global / Hybrid" in their location. A stipend made only of those words is
 * a field holding a different field's value.
 */
const WORKPLACE_WORDS = new Set([
  'on site', 'onsite', 'on-site', 'in office', 'in-office', 'in person', 'in-person',
  'hybrid', 'remote', 'global', 'flexible', 'office',
]);

function isWorkplaceOnly(value) {
  const text = String(value || '').trim();
  if (!text) return false;
  const parts = text.toLowerCase().split(/[\/,;|&]+|\band\b/).map((part) => part.trim()).filter(Boolean);
  return parts.length > 0 && parts.every((part) => WORKPLACE_WORDS.has(part));
}

for (const file of ['frontend/data/opportunities.json']) {
  const rows = rowsOf(file);
  const pay = rows.filter((row) => row && isWorkplaceOnly(row.stipend));
  if (pay.length) {
    fabrications += 1;
    const sample = pay.slice(0, 3).map((row) => `${row.id || row.title || '(no id)'} ("${row.stipend}")`).join(', ');
    console.error(`WORKPLACE-IN-PAY: ${pay.length} row(s) in ${file} carry a workplace value in the stipend field (e.g. ${sample}). A workplace is not pay.`);
  }
  // the same fault in the other direction: a workplace is not a place either, so a location that
  // says nothing but "In-Office" or "Remote" is the workplace field's value sitting in the wrong one
  const place = rows.filter((row) => row && isWorkplaceOnly(row.location));
  if (place.length) {
    fabrications += 1;
    const sample = place.slice(0, 3).map((row) => `${row.id || row.title || '(no id)'} ("${row.location}")`).join(', ');
    console.error(`WORKPLACE-IN-LOCATION: ${place.length} row(s) in ${file} carry a workplace value in the location field (e.g. ${sample}). A workplace is not a place.`);
  }
}

/*
 * A description we composed is the same kind of fabrication as an invented rating: the card
 * prints it as the employer's own words. The Greenhouse internship board used to compose
 * "<company> university internship / early-career opening (<place>)." for every posting, and the
 * card renderer had a fallback sentence for any record with no text at all.
 *
 * The rules: a description that matches a template we wrote is not a description, and a
 * description shorter than a sentence is a stub. An empty description is allowed, because the
 * card prints no description line at all when the record carries none; the point is that what IS
 * printed came from the source.
 */
const CANNED_DESCRIPTION_PATTERNS = [
  /^.+ university internship \/ early-career opening \(.+\)\.$/i,
  /^verified opportunity with structured skills and career track alignment\.?$/i,
];
/* MIN_DESCRIPTION_CHARS comes from backend/lib/description-minimum.js, which is also what the catalogue
 * writer reads before it writes a copy: one number, so the writer cannot keep a text this check rejects. */
const DESCRIPTION_FIELDS = [
  ['frontend/data/courses-catalog.json', 'description'],
  ['database/registry/courses-catalog.json', 'description'],
  ['frontend/data/opportunities.json', 'desc'],
  ['frontend/data/jobs-live.json', 'description'],
];

/* The ids a person has already decided must print no description line. */
const blankedIds = new Set((() => {
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(root, 'database', 'registry', 'blanked-descriptions.json'), 'utf-8'));
    return (doc.rows || []).map((row) => String(row.id || '')).filter(Boolean);
  } catch (err) {
    return [];
  }
})());

for (const [file, field] of DESCRIPTION_FIELDS) {
  const rows = rowsOf(file);
  const canned = [];
  const placeholders = [];
  const listedPlaceholders = [];
  const stubs = [];
  const shared = new Map();
  for (const row of rows) {
    const text = String((row && row[field]) || '').trim();
    if (!text) continue;
    /* A SHORT DESCRIPTION THE PROVIDER PUBLISHED IS NOT A FABRICATION. This guard exists to stop a
     * value the source never stated being printed as fact. "Create user stories in Trello." is the
     * course's own sentence, and on 21 December this check would have failed the publish on it and
     * on two test courses whose text is equally their own. A row that records where its description
     * came from - descriptionSource, which the enrichment sets only when the text was taken from the
     * page - is therefore held to no minimum length. A row with no recorded source and a short
     * description is still a stub, which is the case this check was written for. This is narrower,
     * not looser: it exempts provenance, never brevity on its own. */
    /* A known placeholder is refused whatever its provenance. The exemption below is for a short
       sentence the provider published; it must not become a way for "INSERT COURSE DESCRIPTION" to
       clear the guard, which is what a recorded source did to it. The list is exact strings, not a
       heuristic - see backend/lib/placeholder-descriptions.js. */
    const placeholder = placeholderReason(text);
    if (placeholder) {
      /* A row a person has already listed in blanked-descriptions.json is a known state, not a new
         fabrication: the seed blanks it on the next run, and that run's diff is the proof. Reporting
         it as a failure here would keep the gate red for a reason the next run fixes by itself,
         which is how a gate teaches people to ignore it. A placeholder that is NOT listed fails. */
      if (blankedIds.has(String(row.id || ''))) listedPlaceholders.push({ row, text, why: placeholder });
      else placeholders.push({ row, text, why: placeholder });
      shared.set(text, (shared.get(text) || 0) + 1);
      continue;
    }
    const sourced = String((row && row.descriptionSource) || '').trim();
    if (CANNED_DESCRIPTION_PATTERNS.some((rx) => rx.test(text))) canned.push(row);
    else if (text.length < MIN_DESCRIPTION_CHARS && !sourced) stubs.push({ row, length: text.length });
    shared.set(text, (shared.get(text) || 0) + 1);
  }
  if (canned.length) {
    fabrications += 1;
    const sample = canned.slice(0, 3).map((row) => row.id || row.title || '(no id)').join(', ');
    console.error(`CANNED-DESCRIPTION: ${canned.length} row(s) in ${file} carry a sentence we wrote, not the source's (e.g. ${sample}).`);
  }
  if (listedPlaceholders.length) {
    console.warn(`PLACEHOLDER-LISTED: ${listedPlaceholders.length} row(s) in ${file} still carry a placeholder that database/registry/blanked-descriptions.json already names; the next seed blanks them: ${listedPlaceholders.map((p) => p.row.id || '(no id)').join(', ')}`);
  }
  if (placeholders.length) {
    fabrications += 1;
    console.error(`PLACEHOLDER-DESCRIPTION: ${placeholders.length} row(s) in ${file} carry a placeholder as a description, whatever their provenance:`);
    for (const p of placeholders) console.error(`  ${p.row.id || p.row.title || '(no id)'} carries "${p.text}" (${p.why})`);
  }
  if (stubs.length) {
    fabrications += 1;
    /* EVERY ONE, NOT THREE. A guard that names three of eight names the same three next run, so
     * nobody can find, look at or correct the rest: on 21 December the run reported "8 row(s)"
     * and three ids, and the other five could not be identified from any output. The list is the
     * work order, so it is printed whole - id and length, one per line - and it says why each one
     * is a stub: no recorded source, so nothing says the text came from the provider. */
    console.error(`STUB-DESCRIPTION: ${stubs.length} row(s) in ${file} carry a description under ${MIN_DESCRIPTION_CHARS} characters with no recorded source:`);
    for (const s of stubs) console.error(`  ${s.row.id || s.row.title || '(no id)'} (${s.length} chars)`);
  }
  const repeatedText = [...shared.entries()].filter(([, n]) => n > 1);
  if (repeatedText.length) {
    // Not fatal: two postings from one employer can legitimately say the same thing. It is
    // printed so a template creeping back in is visible before it is a habit.
    const worst = repeatedText.sort((a, b) => b[1] - a[1])[0];
    console.warn(`SHARED-DESCRIPTION: ${repeatedText.length} description text(s) in ${file} appear on more than one row (worst: ${worst[1]} rows, ${String(worst[0]).slice(0, 60)}...)`);
  }
}

/*
 * The card must not supply a description the record does not have. This is a source check, not a
 * data check: the fallback lived in the renderer, so the renderer is where it has to stay gone.
 */
const CARD_RENDERER = 'frontend/js/catalog-store.js';
try {
  const source = fs.readFileSync(path.join(root, CARD_RENDERER), 'utf-8');
  if (/Verified opportunity with structured skills and career track alignment/i.test(source)) {
    fabrications += 1;
    console.error(`CARD-FALLBACK: ${CARD_RENDERER} still prints a description the record does not have.`);
  }
} catch (err) {
  fabrications += 1;
  console.error(`MISSING ${CARD_RENDERER}: ${err.message}`);
}

if (fabrications > 0) {
  console.error('');
  console.error(`${fabrications} fabricated-field check(s) failed. A value the source never stated would`);
  console.error('be printed to visitors as fact. Fix the generator or the data before this build ships.');
  process.exit(1);
}

console.log('no fabricated fields in the shipped data');

/* The README quotes these same figures to anyone who reads the repository, and it did so wrongly for
   weeks: it named a course count a third of the catalogue's and a day two generations old, because
   nothing compared it with the file. It is rendered from counts.json by scripts/ci/render-readme-counts.js,
   so it is checked at this same gate: a README that disagrees with the data stops the build here,
   before a deploy, the same way a disagreeing catalogue does. */
const { splice: spliceReadmeCounts } = require('./render-readme-counts');
const readmePath = path.join(root, 'README.md');
const readmeNow = fs.readFileSync(readmePath, 'utf8');
const readmeNext = spliceReadmeCounts(readmeNow);
if (readmeNext === null) {
  console.error('');
  console.error('README.md has no counts block, so nothing ties its figures to frontend/data/counts.json.');
  console.error('Run: node scripts/ci/render-readme-counts.js');
  process.exit(1);
}
if (readmeNext !== readmeNow) {
  console.error('');
  console.error('README.md does not quote the figures frontend/data/counts.json holds.');
  console.error('Run: node scripts/ci/render-readme-counts.js and commit the result.');
  process.exit(1);
}
console.log('README counts match frontend/data/counts.json');

/*
 * Manual postings.
 *
 * Some providers will never be reachable from a collector, so an administrator can add a course,
 * an internship or a job by hand. Those rows ship in frontend/data/manual-postings.json and are
 * read beside the catalogue, never inside it: a manual row must not be able to pad a count, keep a
 * floor green through a night that fetched nothing, or pass itself off as something a collector
 * found. So this section checks them with the catalogue's own rules, requires the provenance a
 * typed row needs, refuses a row that duplicates or shadows a collected one, and counts them in a
 * line of their own.
 */
const { checkManualDoc } = require(path.join(root, 'scripts', 'ci', 'manual-checks.js'));
let manualDoc = null;
try {
  manualDoc = readJson('frontend/data/manual-postings.json');
} catch (err) {
  console.error(`MISSING frontend/data/manual-postings.json: ${err.message}. The admin's hand-added rows live there; without it they cannot ship.`);
  process.exit(1);
}
const manualCheck = checkManualDoc({
  doc: manualDoc,
  courses: readJson('frontend/data/courses-catalog.json'),
  opportunities: readJson('frontend/data/opportunities.json'),
  jobs: readJson('frontend/data/jobs-live.json'),
  providers: readJson('frontend/data/providers.json'),
  counts,
});
if (manualCheck.failures.length) {
  for (const failure of manualCheck.failures.slice(0, 12)) console.error(failure);
  if (manualCheck.failures.length > 12) console.error(`... and ${manualCheck.failures.length - 12} more manual-row failure(s)`);
  console.error('');
  console.error(`${manualCheck.failures.length} hand-added row(s) break the rules the catalogue is held to.`);
  console.error('They are not counted with the catalogue, so a bad one is not hidden by a good count.');
  process.exit(1);
}
const manualTally = manualCheck.tally;
console.log(`ok manual: ${manualCheck.rows.length} hand-added row(s) - ${manualTally.course} course(s), ${manualTally.internship} internship(s), ${manualTally.job} job(s) - checked and excluded from counts.json`);

/*
 * The provider and connector export.
 *
 * The admin downloads this file and forwards it, so the one thing it must never contain is a
 * credential. It is built from the registry, which holds credential NAMES only, and this check is
 * the belt to that braces: it looks for anything shaped like a key in both files and fails the
 * build rather than let one ship. It also refuses a stale CSV: the two files are written in one
 * run, so a CSV with a different row count was edited by hand or left behind.
 */
const CONNECTOR_JSON = 'frontend/data/provider-connectors.json';
const CONNECTOR_CSV = 'frontend/data/provider-connectors.csv';
const CONNECTOR_TYPES = ['platform-partner', 'site-crawl', 'ats', 'unknown'];
const SECRET_SHAPES = [
  [/ghp_[A-Za-z0-9]{20,}/, 'a GitHub token'],
  [/github_pat_[A-Za-z0-9_]{20,}/, 'a GitHub token'],
  [/\bsk-[A-Za-z0-9]{16,}/, 'an API key'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS key id'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  [/\b[A-Fa-f0-9]{40,}\b/, 'a long hex string'],
  [/\bBearer\s+[A-Za-z0-9._-]{16,}/i, 'a bearer token'],
];
let connectorFailures = 0;
let connectorDoc = null;
try {
  connectorDoc = readJson(CONNECTOR_JSON);
} catch (err) {
  connectorFailures += 1;
  console.error(`MISSING ${CONNECTOR_JSON}: ${err.message}. The admin's provider and connector export has nothing to read.`);
}
if (connectorDoc) {
  const rows = Array.isArray(connectorDoc.rows) ? connectorDoc.rows : [];
  if (!rows.length) {
    connectorFailures += 1;
    console.error(`EMPTY ${CONNECTOR_JSON}: no provider rows`);
  }
  for (const row of rows) {
    if (!row || !row.provider) {
      connectorFailures += 1;
      console.error(`CONNECTOR-ROW ${CONNECTOR_JSON}: a row carries no provider name`);
      break;
    }
    if (!CONNECTOR_TYPES.includes(row.connector_type)) {
      connectorFailures += 1;
      console.error(`CONNECTOR-TYPE ${row.provider}: connector_type "${row.connector_type}" is not one of ${CONNECTOR_TYPES.join(', ')}`);
      break;
    }
  }
  const csvText = (() => { try { return fs.readFileSync(path.join(root, CONNECTOR_CSV), 'utf-8'); } catch (err) { return ''; } })();
  const haystacks = [[CONNECTOR_JSON, JSON.stringify(connectorDoc)], [CONNECTOR_CSV, csvText]];
  for (const [file, text] of haystacks) {
    if (!text) {
      connectorFailures += 1;
      console.error(`MISSING ${file}: the export ships as a JSON and a CSV written in one run`);
      continue;
    }
    for (const [pattern, label] of SECRET_SHAPES) {
      const hit = text.match(pattern);
      if (hit) {
        connectorFailures += 1;
        console.error(`SECRET-IN-EXPORT ${file}: a cell looks like ${label} (${String(hit[0]).slice(0, 4)}... ${String(hit[0]).length} chars). The export carries names, never values.`);
      }
    }
  }
  try {
    const lines = fs.readFileSync(path.join(root, CONNECTOR_CSV), 'utf-8').trim().split(/\r?\n/);
    const dataLines = lines.length - 1;
    if (dataLines !== rows.length) {
      connectorFailures += 1;
      console.error(`CONNECTOR-STALE ${CONNECTOR_CSV}: ${dataLines} row(s) against ${rows.length} in the JSON. Both are written by scripts/admin/build-provider-connectors.js in one run.`);
    }
  } catch (err) {
    connectorFailures += 1;
    console.error(`MISSING ${CONNECTOR_CSV}: ${err.message}`);
  }
  /*
   * The tally is a second copy of the row counts, written into the file the admin screen prints its
   * sentence from. Nothing compared it with the rows, so a tally could disagree with the file it
   * describes and the screen would still read as if it had been counted. The four connector kinds
   * are the only buckets, and each one's number is the rows of that kind: a provider reached two
   * ways is two rows, which is why this file can hold more rows than the directory holds
   * providers (5,347 against 5,346 today, Anthropic being the provider with two).
   */
  const tally = connectorDoc.tally || {};
  const byType = {};
  for (const row of rows) byType[row.connector_type] = (byType[row.connector_type] || 0) + 1;
  for (const type of CONNECTOR_TYPES) {
    const said = Number(tally[type] || 0);
    const held = Number(byType[type] || 0);
    if (said !== held) {
      connectorFailures += 1;
      console.error(`CONNECTOR-TALLY ${type}: the file's tally says ${said}, its rows hold ${held}`);
    }
  }
  for (const key of Object.keys(tally)) {
    if (!CONNECTOR_TYPES.includes(key)) {
      connectorFailures += 1;
      console.error(`CONNECTOR-TALLY ${key}: the tally names a connector kind the rows cannot carry`);
    }
  }
  if (connectorFailures === 0) {
    console.log(`ok connectors: ${rows.length} connector row(s) for the ${counts.providers} providers in the directory, ${Object.keys(tally).sort().map((k) => `${k} ${tally[k]}`).join(', ')}, no credential-shaped value in either file`);
  }
}
if (connectorFailures > 0) {
  console.error('');
  console.error(`${connectorFailures} provider/connector export check(s) failed. This file is downloaded and forwarded;`);
  console.error('a credential in it is a credential that has to be rotated everywhere.');
  process.exit(1);
}

/*
 * counts.json is regenerated from the data by scripts/export/frontend-data.js, which the nightly
 * sync now runs before this guard. That makes the three comparisons above a file compared with
 * itself, so they can no longer catch a collapse. These two checks do not read counts.json at
 * all: absolute floors, and a no-regression test against the last committed numbers. Together
 * they stop the failure this guard was written for - a night that fetches 1,976 courses and
 * blesses it because the counts file now agrees with it.
 */
const actualCourses = lengthOf(readJson('frontend/data/courses-catalog.json'));
const actualInternships = lengthOf(readJson('frontend/data/opportunities.json'));
const actualProviders = lengthOf(readJson('frontend/data/providers.json'));

/*
 * The floors and the ratchet live in database/registry/data-floor.json and scripts/ci/data-floor.js,
 * so there is one place a count is lowered and one place a run is stopped. This block used to keep a
 * second copy: three absolute floors about 17% below the real catalogue, and a no-regression test
 * against the counts.json at git HEAD. HEAD is whatever last night's run committed, so a night that
 * passed at a 1% drop became the baseline for the next one. It now reads the floor file, which a
 * green run raises and only a person lowers.
 */
let floorDoc = null;
try {
  floorDoc = readJson('database/registry/data-floor.json');
} catch (err) {
  floorDoc = null;
}
/* The merge report, for the same reason the export gets it: a merge removes catalogue rows on
 * purpose and writes down how many, and this guard read the floor without it, so it called the
 * export's own number a collapse (run 25, 15 December: the export accepted 10,121 as the floor of
 * 10,276 less the 155 the merge removed, and this printed "FLOOR courses: 10121 is below 10276").
 * scripts/lib/merge-floor.js owns the arithmetic so the two cannot drift apart again. */
const merge = readMergeReport(process.argv.slice(2));
/* The second recorded removal: internships the employer's board no longer lists. The count that may
 * reduce the floor is the number of ids in that report which closed-postings.json accounts for, not
 * the number the pass reports about itself - see scripts/lib/merge-floor.js. */
const archiveReport = readArchiveReport(process.argv.slice(2));
let archive = { reported: 0, verified: 0, unaccounted: [] };
try {
  archive = verifiedArchived(archiveReport, readJson('database/registry/closed-postings.json'));
} catch (err) {
  archive = { reported: archiveReport.ids.length, verified: 0, unaccounted: archiveReport.ids };
}
let collapses = 0;
if (floorDoc && floorDoc.counts) {
  const measured = { courses: actualCourses, internships: actualInternships, providers: actualProviders };
  for (const [name, actual] of Object.entries(measured)) {
    const entry = floorDoc.counts[name];
    if (!entry || !Number.isFinite(Number(entry.floor))) {
      collapses += 1;
      console.error(`FLOOR ${name}: no floor recorded in database/registry/data-floor.json, so a run that lost it would pass`);
      continue;
    }
    const lowest = Math.ceil(Number(entry.floor) * (1 - Number(entry.tolerance || 0) / 100));
    const applied = floorFor(name, lowest, merge, archive);
    if (actual < applied.used) {
      collapses += 1;
      const why = applied.merged > 0
        ? `${entry.floor} less the ${applied.merged} row(s) the merge pass removed, less ${entry.tolerance}% churn (${applied.used}), and the merge report does not explain the difference`
        : `${entry.floor} less ${entry.tolerance}% churn (${applied.used}), and the merge report does not explain the difference (${merge.said})`;
      console.error(`FLOOR ${name}: ${actual} is below ${why}. A run that fetches less than this has lost data, not found it.`);
    } else if (applied.merged > 0 && actual < lowest) {
      // Said out loud, as the export does: a green that used a reduced floor is worth a line.
      console.log(`FLOOR-MERGE ${name}: ${actual} row(s), at the floor of ${entry.floor} less the ${applied.merged} row(s) the merge pass removed (${applied.used})`);
    } else if (applied.archived > 0 && actual < lowest) {
      /* Both numbers, always: what the pass said it archived and what the record accounts for. A
       * pass that claims more than the record holds is the misfire this checks for. */
      const short = archive.reported > archive.verified
        ? `, and ${archive.reported - archive.verified} more id(s) it reported that closed-postings.json does not account for (${archive.unaccounted.slice(0, 4).join(', ')})`
        : '';
      console.log(`FLOOR-ARCHIVE ${name}: ${actual} row(s), at the floor of ${entry.floor} less the ${applied.archived} posting(s) closed-postings.json accounts for out of ${archive.reported} reported this run (${applied.used})${short}`);
    } else {
      console.log(`ok floor ${name}: ${actual} >= ${applied.used}`);
    }
  }
} else {
  collapses += 1;
  console.error('FLOOR none: database/registry/data-floor.json is missing or unreadable, so no volume can be checked');
}
if (collapses > 0) {
  console.error('');
  console.error(`${collapses} data-collapse check(s) failed. The floors are a record in`);
  console.error('database/registry/data-floor.json, not a number this run can move.');
  process.exit(1);
}
console.log('data volumes hold against database/registry/data-floor.json');

/*
 * A card whose description is the same as another card's description is not describing that
 * course. The card prints the first 130 characters of the description (frontend/js/catalog-store.js),
 * so that window is what a reader compares between two cards.
 *
 * Measured on the shipped data on 2026-12-08: 41 groups covering 222 rows. The two largest are a
 * Coursera Coach announcement (78 rows) and the same announcement with an "Updated in May 2025"
 * prefix (37 rows). The course's own text sits after the announcement, past the 130 characters the
 * card shows, so those cards show no course content at all.
 */
/* The card window, the five-row threshold and the allowlist all come from backend/lib/card-openings.js,
   which is also the rule that strips a collection opening before the row is written. A second copy of
   the threshold here would be a rule that strips at four and a guard that fails at five. */
const {
  CARD_WINDOW_CHARS: CARD_DESCRIPTION_CHARS,
  SHARED_OPENING_MIN: SHARED_CARD_FATAL_MIN,
  SHARED_OPENING_ALLOWLIST,
  cardWindow: cardWindowOf,
} = require('../../backend/lib/card-openings');
const cardWindow = (row) => cardWindowOf(row && row.description);
/*
 * A collection-level introduction is the provider's own text for every course in a collection
 * ("one of 10 courses available in the Goldman Sachs 10,000 Women collection"). It is not a wrong
 * description, and deleting real text to make a check green is backwards, so it is named here
 * rather than covered by raising the threshold. Each entry is the exact opening of a collection
 * whose rows were read; anything else that repeats still fails.
 */

/* ONE DEFINITION, IMPORTED BY BOTH SIDES. This check used to carry its own two patterns while the
 * writer carried four of its own, and between 23 and 24 December that split cost five runs: each fix
 * taught the writer a shape the check already refused, and the next row with a shape neither had
 * thought of stopped the night again. A check that refuses what the writer was willing to write is
 * only useful if the two ask the same question, so the question is now scripts/ingestion/
 * platform-announcements.js's - the module the writer itself calls - and there is no second copy of
 * it to drift. The check stays the independent witness on whether the strip ran: it reads the files
 * the run wrote, which the writer cannot make true by agreeing with itself. */
const { hasPlatformAnnouncement } = require('../../scripts/ingestion/platform-announcements');

// Every copy the site and the mirrors carry is checked, not just the one the card reads. A mirror
// that keeps an announcement while the frontend is clean is the failure nobody notices until the
// API serves it, and the nosql mirror has already sat at the wrong row count once.
const DESCRIPTION_COPIES = ['frontend/data/courses-catalog.json', 'database/registry/courses-catalog.json'];
let catalogueRows = [];
const sharedByCopy = [];
for (const copy of DESCRIPTION_COPIES) {
  const rows = rowsOf(copy);
  if (!catalogueRows.length) catalogueRows = rows;
  const cardGroups = new Map();
  for (const row of rows) {
    const key = cardWindow(row);
    if (!key) continue;
    if (!cardGroups.has(key)) cardGroups.set(key, []);
    cardGroups.get(key).push(row);
  }
  for (const [text, groupRows] of cardGroups.entries()) {
    const titles = new Set(groupRows.map((row) => row && row.title));
    if (titles.size > 1) sharedByCopy.push({ copy, text, rows: groupRows, titles });
  }
}
sharedByCopy.sort((a, b) => b.rows.length - a.rows.length);
// A group of two to four is usually a series: each course has its own text after the shared
// opening paragraph, so the card repeats itself without being wrong. Five or more is a block that
// was written once for many courses, which is what a wrong or invented description looks like.
const allowlistedCardGroups = sharedByCopy.filter((group) => SHARED_OPENING_ALLOWLIST.some((rx) => rx.test(group.text)));
const countedCardGroups = sharedByCopy.filter((group) => !allowlistedCardGroups.includes(group));
const fatalCardGroups = countedCardGroups.filter((group) => group.rows.length >= SHARED_CARD_FATAL_MIN);
const seriesCardGroups = countedCardGroups.filter((group) => group.rows.length < SHARED_CARD_FATAL_MIN);

if (allowlistedCardGroups.length) {
  const involved = allowlistedCardGroups.reduce((total, group) => total + group.rows.length, 0);
  console.warn(`SHARED-CARD-DESCRIPTION-ALLOWED: ${allowlistedCardGroups.length} opening(s) match a recorded collection introduction (${involved} rows). The provider wrote that paragraph for the whole collection, so it is not a wrong description.`);
}

for (const group of fatalCardGroups) {
  const ids = group.rows.slice(0, 3).map((row) => row.id).join(', ');
  console.error(`SHARED-CARD-DESCRIPTION: ${group.copy} x${group.rows.length} ${JSON.stringify(group.text.slice(0, 56))} -> ${ids}${group.rows.length > 3 ? ', ...' : ''}`);
}
if (fatalCardGroups.length) console.error('');
if (seriesCardGroups.length) {
  const involved = seriesCardGroups.reduce((total, group) => total + group.rows.length, 0);
  console.warn(`SHARED-CARD-DESCRIPTION-SERIES: ${seriesCardGroups.length} opening(s) are shared by two to four titles (${involved} rows). Not fatal: a series shares its first paragraph. Printed so a real block cannot hide among them.`);
  for (const group of seriesCardGroups.slice(0, 20)) {
    const ids = group.rows.slice(0, 2).map((row) => row.id).join(', ');
    console.warn(`  ${group.copy} x${group.rows.length} ${JSON.stringify(group.text.slice(0, 44))} -> ${ids}`);
  }
  if (seriesCardGroups.length > 20) console.warn(`  ... ${seriesCardGroups.length - 20} more`);
}

const boilerplateByCopy = new Map();
for (const copy of DESCRIPTION_COPIES) {
  const hits = rowsOf(copy).filter((row) => hasPlatformAnnouncement(row.description));
  if (hits.length) boilerplateByCopy.set(copy, hits);
}
const boilerplateCount = [...boilerplateByCopy.values()].reduce((total, hits) => total + hits.length, 0);
for (const [copy, hits] of boilerplateByCopy) {
  const providers = [...new Set(hits.map((row) => row.provider).filter(Boolean))];
  console.error(`PLATFORM-BOILERPLATE: ${hits.length} description(s) in ${copy} open with a platform announcement instead of course text (providers: ${providers.slice(0, 4).join(', ')}).`);
  /* EVERY ONE, NOT A COUNT AND A SAMPLE. On 24 December this printed "6 description(s) ... (providers:
     Packt)" and named no row at all, so the six could not be found by anyone reading the run - the
     workspace is gone by then. The list is the work order, so it is printed whole, with the opening of
     each description: that is the part that reaches the card, and it is what a person needs in order to
     judge whether the strip got the right text. */
  for (const row of hits) {
    console.error(`  ${row.id || row.title || '(no id)'} (${row.provider || 'no provider'}): "${String(row.description || '').slice(0, 120)}"`);
  }
}

/*
 * A description that names a different course's title is reported, not failed: a prerequisite
 * sentence ("building on the SIR model"), a degree programme ("part of CU Boulder's Master of
 * Science in Electrical Engineering degree") and a sibling course in a series all read the same
 * way. On 2026-12-08 this printed 62 rows and every one read by hand was legitimate.
 */
const TITLE_SIGNATURE_CHARS = 25;
const normaliseText = (value) => String(value || '')
  .toLowerCase()
  .replace(/&[a-z#0-9]+;/g, ' ')
  .replace(/[^a-z0-9\u0600-\u06ff ]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();
const titleSignatures = new Map();
for (const row of catalogueRows) {
  const signature = normaliseText(row.title);
  if (signature.length >= TITLE_SIGNATURE_CHARS && !titleSignatures.has(signature)) titleSignatures.set(signature, row);
}
/* Every title of 25 characters or more, indexed by its first two words, so a description is scanned
 * once instead of being compared with every title it could name. The first form of this walked each
 * description's words and built a longer phrase at every step - up to 30 concatenations per starting
 * word, over 34,000 descriptions - and a Map lookup per phrase. It found the same 1,389 mentions and
 * cost 32 of this check's 68 seconds, which is a third of the whole nightly step spent on a report
 * nobody gates on. The lookup below asks only the titles that begin with the words in front of it,
 * and compares word by word instead of building strings. */
const titleIndex = new Map();
for (const signature of titleSignatures.keys()) {
  const firstSpace = signature.indexOf(' ');
  const secondSpace = firstSpace === -1 ? -1 : signature.indexOf(' ', firstSpace + 1);
  const head = secondSpace === -1 ? signature : signature.slice(0, secondSpace);
  if (!titleIndex.has(head)) titleIndex.set(head, []);
  titleIndex.get(head).push(signature);
}
/* Shortest first. The form this replaces extended a phrase one word at a time and stopped at the
 * first title it matched, so when two titles share a beginning - "Search Engine Optimization" and
 * "Search Engine Optimization (SEO)" - it named the shorter one. A bucket in insertion order names
 * whichever title was indexed first, which is a different report, not a faster one: on this
 * catalogue that was 23 of 1,389 lines. Ordered by length, the two scans agree on every line. */
for (const bucket of titleIndex.values()) bucket.sort((a, b) => a.length - b.length);
const mentions = [];
for (const row of catalogueRows) {
  const own = normaliseText(row.title);
  const words = normaliseText(row.description).split(' ').filter(Boolean);
  if (words.length < 3) continue;
  let named = null;
  for (let start = 0; start < words.length && !named; start += 1) {
    const head = start + 1 < words.length ? `${words[start]} ${words[start + 1]}` : words[start];
    const candidates = titleIndex.get(head);
    if (!candidates) continue;
    for (const signature of candidates) {
      if (signature.length > 220) continue;
      const parts = signature.split(' ');
      if (start + parts.length > words.length) continue;
      let same = true;
      for (let i = 0; i < parts.length; i += 1) {
        if (words[start + i] !== parts[i]) { same = false; break; }
      }
      if (!same) continue;
      const other = titleSignatures.get(signature);
      if (signature !== own && other.id !== row.id && !own.includes(signature)) { named = other.title; break; }
    }
  }
  if (named) mentions.push({ id: row.id, title: row.title, names: named });
}
if (mentions.length) {
  console.warn(`FOREIGN-TITLE-MENTION: ${mentions.length} description(s) name another course title of ${TITLE_SIGNATURE_CHARS} characters or more. Reported, not failed; read them before treating any as wrong text.`);
  for (const mention of mentions) {
    console.warn(`  ${mention.id} ${JSON.stringify(mention.title)} names ${JSON.stringify(mention.names)}`);
  }
}

if (fatalCardGroups.length || boilerplateCount) {
  if (fatalCardGroups.length) {
    const involved = fatalCardGroups.reduce((total, group) => total + group.rows.length, 0);
    console.error(`${fatalCardGroups.length} description block(s) are printed on ${involved} cards under more than one`);
    console.error(`title, at least ${SHARED_CARD_FATAL_MIN} rows each. Fix the collector or the rows, not this check:`);
    console.error('a card that repeats another card is showing text that belongs to a different course,');
    console.error('or to no course at all.');
  }
  if (boilerplateCount) {
    console.error(`${boilerplateCount} description(s) carry a platform announcement. The collector strips it as it`);
    console.error('writes (scripts/ingestion/platform-announcements.js), so a row that still carries one means');
    console.error('the collector regressed, or a new announcement shape was added and is not in the pattern list.');
  }
  process.exit(1);
}
console.log('no card repeats another card description, and no description carries a platform announcement');

/*
 * Display-text entity guard.
 *
 * A field a visitor reads is written into the page as text, and the page escapes what it prints.
 * So a value that holds an entity-encoded sequence prints that sequence: on 2026-12-08, 212 of the
 * 512 job rows carried one in their description (2,341 sequences, 204 of them escaped HTML markup
 * such as &lt;p&gt;), 157 of the 309 internship rows did (1,843 sequences), and 24 Arabic course
 * titles held &nbsp; and &quot;. A student read "&lt;p&gt;&lt;strong&gt;About us&lt;/strong&gt;"
 * and "Research &amp; Development".
 *
 * backend/lib/display-text.js converts such a field once, and no more than once per layer: the
 * feeds send HTML and some send it already escaped, so the conversion restores the feed's HTML and
 * drops the tags. scripts/ci/decode-display-entities.js applied it to the shipped data. This check
 * is what keeps it applied. It walks every shipped JSON file, including the courses catalogue, the
 * opportunities and the description shards, and fails on any entity-encoded sequence in a field a
 * visitor reads, so a collector that writes escaped text again, or a hand edit that pastes an
 * escaped title, stops the build instead of shipping.
 *
 * A field whose characters are data rather than words - a url to fetch, an id to match - is not a
 * field a visitor reads, and an entity in one of those is left alone and counted in the line this
 * check prints. That is the whole allowlist: it is by field name in display-text.js, and a new
 * display field is covered without being added here.
 *
 * The third fault in the family is a misread encoding, and it is the one this check is really for.
 * Two upstreams handed this repository text whose bytes had been decoded as ISO-8859-1 instead of
 * UTF-8: thirteen Japanese, Taiwanese and Korean course titles that arrived that way in the first
 * import of the catalogue, and four job postings whose own board publishes the misread. Nothing
 * failed on either, for weeks, because a misread field is still letters and every check here asked
 * whether the letters were escaped or tagged, never whether they were the right letters. So this
 * guard is not here because this repository broke those rows. It is here because a source we do not
 * control can hand us text that looks like words, and a boundary check is the only thing that
 * catches that.
 */
const { findEntities, findMarkup, findControls, isDataField } = require(path.join(root, 'backend', 'lib', 'display-text.js'));

const SHIPPED_DIRS = ['frontend/data', 'database/registry', 'database/nosql'];

function shippedJson(dir, out) {
  let entries = [];
  try {
    entries = fs.readdirSync(path.join(root, dir)).sort();
  } catch (err) {
    return out;
  }
  for (const name of entries) {
    const rel = dir + '/' + name;
    const stat = fs.statSync(path.join(root, rel));
    if (stat.isDirectory()) shippedJson(rel, out);
    else if (name.endsWith('.json')) out.push(rel);
  }
  return out;
}

function rowsOfShipped(doc) {
  if (Array.isArray(doc)) return doc;
  for (const key of ['jobs', 'records', 'items', 'data', 'courses', 'providers']) {
    if (Array.isArray(doc[key])) return doc[key];
  }
  return null;
}

/** how many U+FFFD a string carries: a decoder's record of bytes it could not read */
function countReplacement(value) {
  let count = 0;
  for (const ch of value) if (ch === '\uFFFD') count += 1;
  return count;
}

/** the text either side of the first U+FFFD, so the reader sees which word lost a letter */
function excerptAroundReplacement(value) {
  const at = value.indexOf('\uFFFD');
  const from = Math.max(0, at - 12);
  const to = Math.min(value.length, at + 14);
  return (from > 0 ? '...' : '') + value.slice(from, to) + (to < value.length ? '...' : '');
}

let entityFailures = 0;
let markupFailures = 0;
let controlFailures = 0;
let replacementFailures = 0;
const replacementRows = [];
const encodedRows = [];
const markupRows = [];
const controlRows = [];
let dataFieldEntities = 0;

function checkValue(value, field, id, file) {
  if (typeof value === 'string') {
    // U+FFFD is the fourth fault in this family and the only one that cannot be undone downstream:
    // it is what a decoder writes in place of a byte sequence it could not read. It is checked in
    // every field, URLs included, because a replacement character in a URL is as wrong as one in a
    // title. A field the source page can be re-read from is recoverable; a guess is not.
    const replacements = countReplacement(value);
    if (replacements) {
      replacementFailures += 1;
      replacementRows.push({ file, field, id, count: replacements, sample: excerptAroundReplacement(value) });
    }
    const found = findEntities(value);
    // Tag-shaped markup is the same fault one layer down: "<br/>" in a description is written into
    // the page as text, so the visitor reads the tag. Only tag-shaped sequences count - a bare "<"
    // is text ("revenue < 5m"), and a check that failed on it would be a check people switch off.
    const tags = findMarkup(value);
    // A C1 control is the third fault in the same family: text whose bytes were read as ISO-8859-1
    // instead of UTF-8 carries them where the multi-byte characters were. See display-text.js.
    const controls = findControls(value);
    if (!found.length && !tags.length && !controls.length) return;
    if (isDataField(field)) {
      dataFieldEntities += found.length + tags.length;
      return;
    }
    if (found.length) {
      entityFailures += 1;
      encodedRows.push({ file, field, id, count: found.length, sample: found.slice(0, 3).join(' ') });
    }
    if (tags.length) {
      markupFailures += 1;
      markupRows.push({ file, field, id, count: tags.length, sample: tags.slice(0, 3).join(' ') });
    }
    if (controls.length) {
      controlFailures += 1;
      const points = controls.slice(0, 3).map((c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'));
      controlRows.push({ file, field, id, count: controls.length, sample: points.join(' ') });
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => checkValue(item, field, id, file));
    return;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) checkValue(value[key], field ? field + '.' + key : key, id, file);
  }
}

for (const file of shippedJson('frontend/data', []).concat(shippedJson('database/registry', []), shippedJson('database/nosql', []))) {
  let doc;
  try {
    /* Read without the cache. This loop touches every shipped file, and readJson keeps each parsed
       document alive for the rest of the run: 795 of them at once, the catalogue and its registry
       twin among them, is what put this check over a 2 GB box's memory. One document is scanned and
       dropped here, so the peak is one file rather than the whole dataset. */
    doc = JSON.parse(fs.readFileSync(path.join(root, file), 'utf-8'));
  } catch (err) {
    continue;
  }
  const rows = rowsOfShipped(doc);
  if (rows) {
    rows.forEach((row, index) => {
      if (!row || typeof row !== 'object') return;
      const id = row.id || row.slug || (/(^|\/)jobs-live\.json$/.test(file) ? 'job-' + index : 'row-' + index);
      for (const key of Object.keys(row)) checkValue(row[key], key, id, file);
    });
  } else if (doc && typeof doc === 'object') {
    for (const key of Object.keys(doc)) checkValue(doc[key], key, key, file);
  }
}

if (replacementFailures > 0) {
  for (const row of replacementRows.slice(0, 25)) {
    console.error(`REPLACEMENT-CHARACTER ${row.file}: ${row.id} carries ${row.count} U+FFFD in ${row.field} ("${row.sample}")`);
  }
  if (replacementRows.length > 25) console.error(`  ... ${replacementRows.length - 25} more`);
  console.error('');
  console.error(`${replacementFailures} field(s) in the shipped data carry U+FFFD, the character a decoder writes`);
  console.error('where it could not read a byte sequence. Two of them in a row is usually one two-byte');
  console.error('character decoded in two pieces (the bytes of a single Arabic or Hebrew letter, split).');
  console.error('Nothing downstream can undo it: recover the field from its source page, or fix the collector');
  console.error('that read the bytes.');
  process.exit(1);
}

if (entityFailures > 0 || markupFailures > 0 || controlFailures > 0) {
  for (const row of encodedRows.slice(0, 25)) {
    console.error(`ENTITY-ENCODED ${row.file}: ${row.id} carries ${row.count} entity-encoded sequence(s) in ${row.field} (${row.sample})`);
  }
  if (encodedRows.length > 25) console.error(`  ... ${encodedRows.length - 25} more`);
  for (const row of markupRows.slice(0, 25)) {
    console.error(`TAG-ENCODED ${row.file}: ${row.id} carries ${row.count} tag(s) in ${row.field} (${row.sample})`);
  }
  if (markupRows.length > 25) console.error(`  ... ${markupRows.length - 25} more`);
  for (const row of controlRows.slice(0, 25)) {
    console.error(`MISDECODED ${row.file}: ${row.id} carries ${row.count} C1 control character(s) in ${row.field} (${row.sample})`);
  }
  if (controlRows.length > 25) console.error(`  ... ${controlRows.length - 25} more`);
  console.error('');
  if (entityFailures > 0) {
    console.error(`${entityFailures} row(s) carry an entity-encoded sequence in a field a visitor reads. The page`);
    console.error('escapes what it prints, so the student sees the entity itself. Decode the field once with');
    console.error('backend/lib/display-text.js (scripts/ci/decode-display-entities.js does it for the whole');
    console.error('dataset), or fix the collector that wrote it.');
  }
  if (markupFailures > 0) {
    console.error(`${markupFailures} row(s) carry an HTML tag in a field a visitor reads. The page escapes what it`);
    console.error('prints, so the student sees the tag. Strip it with backend/lib/display-text.js, or fix the');
    console.error('collector that stored the feed markup as text.');
  }
  if (controlFailures > 0) {
    console.error(`${controlFailures} row(s) carry a C1 control character in a field a visitor reads. A field whose`);
    console.error('bytes were decoded as ISO-8859-1 instead of UTF-8 turns every multi-byte character into two');
    console.error('to four of these, so the page prints the misread bytes as letters. Recover the field from its');
    console.error('source page, or fix the collector that read the bytes: nothing downstream can undo it.');
  }
  process.exit(1);
}
console.log(`ok display text: no entity-encoded sequence, no HTML tag, no C1 control character and no U+FFFD in any field a visitor reads, across ${shippedJson('frontend/data', []).length + shippedJson('database/registry', []).length + shippedJson('database/nosql', []).length} shipped file(s)${dataFieldEntities ? ` (${dataFieldEntities} left alone in url fields, which are fetched rather than read)` : ''}`);

/*
 * A company name that came from a board slug.
 *
 * scripts/ingestion/ats-jobs-ingestion.js holds the one table that says what each board slug is
 * called. The harvest that produced the opportunities document did not have it, so it capitalised
 * the slug: 63 rows shipped with "Andurilindustries", "Jensenhughes" and "Veeamsoftware". Those rows
 * read as fine until someone looks at them, which is how one of them reached a search result.
 *
 * The document is the input the seed reads and the harvest that wrote it is not in this repository,
 * so the guard is what keeps it right: a row whose slug the board table knows must carry the name the
 * table gives it. It covers both documents, because one rule produced the wrong names and the same
 * harvest could have fed either.
 */
const { boardNameMismatches, slugOfOpportunity } = require('../../backend/lib/board-names');

const nameChecks = [
  { file: 'database/registry/opportunities.json', nameKey: 'orgName', slugOf: slugOfOpportunity },
  { file: 'frontend/data/opportunities.json', nameKey: 'orgName', slugOf: slugOfOpportunity },
  { file: 'database/registry/providers.json', nameKey: 'name' },
  { file: 'frontend/data/providers.json', nameKey: 'name' },
];
const nameFailures = [];
let nameRows = 0;
for (const check of nameChecks) {
  let rows;
  try {
    const doc = readJson(check.file);
    rows = Array.isArray(doc) ? doc : doc.providers || doc.opportunities || doc.records || [];
  } catch (err) {
    continue;
  }
  nameRows += rows.length;
  for (const mismatch of boardNameMismatches(rows, check)) nameFailures.push({ ...mismatch, file: check.file });
}
if (nameFailures.length > 0) {
  for (const mismatch of nameFailures.slice(0, 25)) {
    console.error(`SLUG-NAME ${mismatch.file}: ${mismatch.id} is named "${mismatch.name}"; the board table calls ${mismatch.slug} "${mismatch.expected}"`);
  }
  if (nameFailures.length > 25) console.error(`  ... ${nameFailures.length - 25} more`);
  console.error('');
  console.error(`${nameFailures.length} row(s) carry a company name that is a capitalised board slug. The board table in`);
  console.error('scripts/ingestion/ats-jobs-ingestion.js already holds the real name for that slug; the document');
  console.error('was written by a harvest that did not have it. Correct the name in the document the seed reads,');
  console.error('then reseed and run npm run data:export so the shipped copy follows the database.');
  process.exit(1);
}
console.log(`ok board names: every row whose slug the board table knows carries the name the table gives it, across ${nameRows} row(s) in ${nameChecks.length} file(s)`);

/*
 * provider-coverage.json states two totals about the provider directory it describes: how many
 * providers are reached through a platform partner, and how many have their own course pages. The
 * connector generator rewrites them from the inventory in the same run, but nothing checked them
 * outside the Docker smoke, so a hand edit to either number shipped - and a page prints the split
 * the inventory does not support. Recomputed here with the generator's own functions, so the rule
 * lives in one place, and compared against both copies of the document.
 */
const connectorBuilder = require('../../scripts/admin/build-provider-connectors.js');
const coverageTotals = connectorBuilder.coverageTotals(connectorBuilder.build().rows, connectorBuilder.coverageMap());
const coverageDrift = [];
/* One copy, since the registry copy went: it had no reader, the seed reads the shipped file, and a
   second copy that nothing reads is the shape this repository deletes. */
{
  const file = 'frontend/data/provider-coverage.json';
  const doc = readJson(file);
  for (const [name, value] of Object.entries(coverageTotals)) {
    if (Number(doc[name]) === value) continue;
    coverageDrift.push(`${file} says ${name} ${doc[name]}, the connector inventory says ${value}`);
  }
}
if (coverageDrift.length) {
  for (const line of coverageDrift) console.error(`COVERAGE-TOTAL ${line}`);
  console.error('');
  console.error('Run node scripts/admin/build-provider-connectors.js: it rewrites both totals from');
  console.error('the inventory, and a number typed by hand is a number the pages cannot back.');
  process.exit(1);
}
console.log(`ok coverage: via_platform_partner ${coverageTotals.via_platform_partner}, own_course_pages ${coverageTotals.own_course_pages} in the shipped copy`);

/*
 * An organisation the opportunities document names and the provider directory does not carry.
 *
 * The seed stores a null provider when it cannot resolve a name, and the search page then prints the
 * organisation itself as a provider result: Palantir appeared as a provider with twenty-four internships
 * while providers.json held no such row. The board table is what says which of those organisations are
 * real employers with a real slug, so this checks the directory against it. It is a floor rather than a
 * census - an organisation the table does not list is invisible here - and the count says so.
 */
const { missingProviderRows } = require('../../backend/lib/board-names');

const missingProviders = missingProviderRows(
  readJson('database/registry/opportunities.json'),
  readJson('database/registry/providers.json')
);
if (missingProviders.length > 0) {
  for (const missing of missingProviders.slice(0, 25)) {
    console.error(`NO-PROVIDER ${missing.company} (${missing.slug}, ${missing.source}) has ${missing.rows} opportunit(y/ies) and no provider row`);
  }
  if (missingProviders.length > 25) console.error(`  ... ${missingProviders.length - 25} more`);
  console.error('');
  console.error(`${missingProviders.length} organisation(s) the board table names have opportunities in the document and no`);
  console.error('row in the provider directory. The seed stores a null provider for them and the search page prints');
  console.error('the organisation as a provider. Add the row to database/registry/providers.json with the name and');
  console.error('slug the board table gives it, then reseed and run npm run data:export.');
  process.exit(1);
}
console.log('ok providers: every organisation the board table names and the opportunities document uses has a provider row');

/*
 * A course id that belongs to more than one row.
 *
 * The catalogue shipped 10,241 rows under 9,309 ids: 935 Open University rows carried one of three
 * ids, because the harvest built the id from the last segment of the course's URL -
 * "openlearn-dataset-content-section-0" - and every course on that site ends its path the same way.
 * The seed hid it by appending --2, --3 ... to the stored id, so the database looked unique while the
 * published id pointed at 867 different courses, and the provider page listed them all under one id.
 *
 * A course id is what a link, a provider's course list and a correction all point at, so it has to
 * name one row. This checks both copies of the catalogue and names the ids that are shared.
 */
const courseIdChecks = ['database/registry/courses-catalog.json', 'frontend/data/courses-catalog.json'];
const sharedCourseIds = [];
for (const file of courseIdChecks) {
  let rows;
  try {
    const doc = readJson(file);
    rows = Array.isArray(doc) ? doc : doc.courses || doc.records || [];
  } catch (err) {
    continue;
  }
  const seen = new Map();
  for (const row of rows) {
    const id = String((row && row.id) || '');
    if (!id) continue;
    seen.set(id, (seen.get(id) || 0) + 1);
  }
  for (const [id, count] of seen) {
    if (count > 1) sharedCourseIds.push({ file, id, count });
  }
}
if (sharedCourseIds.length > 0) {
  for (const shared of sharedCourseIds.slice(0, 25)) {
    console.error(`SHARED-COURSE-ID ${shared.file}: "${shared.id}" is the id of ${shared.count} row(s)`);
  }
  if (sharedCourseIds.length > 25) console.error(`  ... ${sharedCourseIds.length - 25} more`);
  console.error('');
  console.error('A course id names one course: it is what a link, a course list and a correction point at.');
  console.error('Give each row the id its own identity implies - for a course whose id was cut from the last');
  console.error('segment of its URL, the whole path - then reseed and run npm run data:export.');
  process.exit(1);
}
console.log(`ok course ids: every row in both copies of the catalogue has its own id, across ${courseIdChecks.length} file(s)`);

/*
 * A course title that starts with punctuation.
 *
 * Not a failure: Spanish opens a question with a question mark and a title can legitimately begin
 * with a quotation mark, a bracket or a dot (".NET Core AppSettings"), so a build that refused these
 * would refuse correct data. What it does do is count them and name the shape that is not correct:
 * a title whose first character is a separator a scrape left behind - an em dash, a colon, a
 * hyphen, a chevron, a guillemet, or a row that is nothing but punctuation.
 */
const separatorStart = /^[\u2014\u2013:;>\u00bb\-\u2022|/]+$/u;
const punctuationTitles = titleRows.filter((row) => {
  const title = String((row && row.title) || '');
  return title.length > 0 && !/^[\p{L}\p{N}]/u.test(title);
});
const scrapedStarts = punctuationTitles.filter((row) => {
  const title = String(row.title || '');
  return separatorStart.test(title[0]) || /^\.\./.test(title);
});
console.log(`titles: ${punctuationTitles.length} of ${titleRows.length} course titles start with punctuation, ${scrapedStarts.length} of them with a separator a scrape left behind`);
if (scrapedStarts.length > 0) {
  for (const row of scrapedStarts.slice(0, 10)) {
    console.log(`  separator start: ${JSON.stringify(String(row.title).slice(0, 60))} (${row.provider})`);
  }
}



