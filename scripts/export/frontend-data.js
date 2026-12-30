#!/usr/bin/env node
'use strict';
/**
 * Writes frontend/data from the database.
 *
 * The site is static: GitHub Pages has no server, so a page cannot query MySQL at
 * request time. That is why the JSON files exist. It is not a reason for them to be
 * the place the data lives. This script is the only thing that writes them:
 *
 *   npm run data:export     write the files
 *   npm run data:check      compare, exit 1 if a file on disk is not what the
 *                           database would produce (CI runs this after migrate+seed)
 *
 * The builders live in backend/lib/dataset-files.js, the same ones
 * /api/v1/data/<file> serves, so the files and the API cannot drift apart.
 *
 * Files that are not written here are listed in NOT_EXPORTED with the reason. They
 * are authored content, geometry, or the harvest's own bookkeeping documents, and
 * none of them has a table behind it.
 */
const fs = require('fs');
const path = require('path');
const env = require('../../backend/config/env');
const files = require('../../backend/lib/dataset-files');
const { duplicateIdentities } = require('../../backend/lib/catalogue-identity');
const { pool } = require('../../backend/db/mysql');
const mongo = require('../../backend/db/mongo');
const { mirrorDrift, twinDrift, pairCoverage, EXPORT_WRITTEN } = require('../../backend/lib/export-mirrors');
const { copyDisagreements, describeDisagreements } = require('../../backend/lib/catalogue-copies');
/* The same file the floor guard writes when it refuses: one name for it, in backend/lib/refusal.js. */
const { writeRefusal, clearRefusal } = require('../../backend/lib/refusal');

const ROOT = path.join(__dirname, '..', '..');
const REGISTRY_DIR = path.join(ROOT, 'database', 'registry');

/** the description the corrections document says each id should hold, where it says anything */
function correctionDescriptions() {
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'registry', 'course-corrections.json'), 'utf8'));
    const map = new Map();
    for (const fix of (doc && Array.isArray(doc.corrections) ? doc.corrections : [])) {
      if (fix && fix.id && Object.prototype.hasOwnProperty.call(fix, 'description')) map.set(String(fix.id), fix.description);
    }
    return map;
  } catch (err) {
    return new Map();
  }
}
const OUT_DIR = env.dataDir;
const SHIPPED_DATA = path.join(ROOT, 'frontend', 'data');
const SHARDS_DIR = path.join(OUT_DIR, 'descriptions');

/**
 * Nothing. Every document this export writes is now output only.
 *
 * providers.json used to be written to both paths from one built text, because the registry copy
 * was a hand-kept duplicate. It is the other way round now: database/registry/providers.json is
 * the input the seed reads, and frontend/data/providers.json is this export's projection of the
 * database seeded from it. Writing the input here would put the two ends of the round trip in one
 * file again, which is the shape that made data:check unable to fail.
 *
 * The map is what carries a file the export writes to both trees, and backend/lib/export-mirrors.js
 * checks that this list and its own EXPORT_WRITTEN agree. jobs-live.json is the first entry: the
 * ingest writes both copies and the export writes both again from the jobs table, so the pair cannot
 * be left half-written by a run.
 */
const MIRRORS = {
  /* jobs-live.json was written by two hands: the ingest wrote both copies, and this export wrote
   * the frontend one again from the jobs table. They agreed for as long as the round trip was
   * lossless and stopped agreeing on 21 December, on row 3 of 2,500 - and because the pair is
   * declared mirrored, the run then refused at step 24 with "the two copies are not in step".
   * The export writes both copies now, from one built text, so a pair it produces cannot disagree
   * with itself. The ingest still writes both first; this is the last word on the night's file,
   * which is what the seed reads next run and what the site serves. */
  'jobs-live.json': [path.join(ROOT, 'database', 'registry', 'jobs-live.json')],
};

/**
 * Each file keeps the shape it already ships in, because the export's job is to
 * replace the writer without changing the artefact: two files are compact (a page
 * fetches them and parses them), two are one-space indented, the rest are two-space
 * indented. Anything else would be a 29 MB formatting diff hiding the real one.
 */
const pretty = (value) => `${JSON.stringify(value, null, 2)}\n`;          // the catalogue and the files beside it
const prettyOne = (value) => `${JSON.stringify(value, null, 1)}\n`;       // counts.json
const prettyOneNoNewline = (value) => JSON.stringify(value, null, 1);      // provider-logos.json
const compactJs = (value) => JSON.stringify(value);                        // skill-courses, tracks-hierarchy
/** the description shards are written compact: a page fetches one and reads all of it */
const compact = (value) => JSON.stringify(value);
// 26 of the 256 shards were rewritten pretty by a later cleanup script; the export
// writes every shard compact, which is what the other 230 already are
/**
 * courses-arabic.json was written by a Python harvest (json.dumps with its default
 * ", " and ": " separators, ensure_ascii=False). It is still one array of records,
 * and it is still written the same way, so the file does not churn.
 */
function pythonJson(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return JSON.stringify(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(pythonJson).join(', ')}]`;
  return `{${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${pythonJson(v)}`).join(', ')}}`;
}

const FILES = [
  { name: 'courses-catalog.json', build: files.buildCourses, write: pretty },
  /* what the front door draws: sixty rows and a count per track, so the landing page does not
     fetch the whole catalogue to render nine cards and label seven chips */
  { name: 'home.json', build: files.buildHomeFile, write: pretty },
  { name: 'providers.json', build: files.buildProviders, write: pretty },
  { name: 'providers-first.json', build: files.buildProvidersFirst, write: pretty },
  { name: 'provider-courses.json', build: files.buildProviderCourses, write: pretty },
  { name: 'opportunities.json', build: files.buildOpportunities, write: pretty },
  { name: 'jobs-live.json', build: files.buildJobs, write: pretty },
  { name: 'courses-arabic.json', build: files.buildArabicCourses, write: pythonJson },
  { name: 'counts.json', build: files.buildCounts, write: prettyOne },
  // the 80-skill list was imported once (015_skill_index.sql) and is now written from
  // the database like the rest
  { name: 'country-courses.json', build: files.buildCountryCourses, write: pretty, keys: true },
  { name: 'region-courses.json', build: files.buildRegionCourses, write: pretty },
  { name: 'tracks-hierarchy.json', build: files.buildTracksHierarchy, write: compactJs },
  { name: 'provider-logos.json', build: files.buildProviderLogos, write: prettyOneNoNewline },
];

/**
 * Not written from the database, and why. Every one of these is either authored
 * content that no table holds or a document about the harvest itself.
 */
const NOT_EXPORTED = {
  // Not written from a table, because no table holds this answer. The map is generated by
  // scripts/build/skill-courses.js from the CV check's own course finder: an entry names a course
  // only when that course's own data names the skill, its title names it too, and it is taught in
  // English or Arabic, and an entry with "none" is a finding rather than a gap to fill. The
  // skill_index table answers a different question (the best rated course whose tags contain the
  // word) and produced offers that taught something else, so it no longer writes this file.
  'skill-courses.json': 'generated by scripts/build/skill-courses.js from backend/cv/match.js createCourseFinder; skill_index cannot produce it, and its rows produced courses that taught something else',
  // Built from the database (backend/lib/dataset-files.js buildCardIndex) but not written yet:
  // no page loads it, and a 5.3 MB artefact nothing reads is not a shipped file. It joins this
  // list the moment a page reads it, in the same patch, so the check and the file arrive together.
  'card-index.json': 'built from the database, but nothing reads it yet: it ships in the patch that makes a page load it',
  'world-countries-110m.json': 'authored geometry: the world outline the globe draws',
  'earth-landmask.json': 'authored geometry: the land mask behind the earth pins',
  'earth-pins.json': 'generated by scripts/build/earth-pins.js from frontend/data/providers.json: the landing globe\'s provider pins, counted by country',
  'strip-marks.json': 'authored content: the marks on the home page strip',
  'constellation.json': 'authored content: the constellation graphic on the landing page',
  'track-ladders.json': 'authored content: the career ladder copy the roadmap page shows',
  'providers-registry.json': 'the harvest registry, larger than the provider directory and not served as data',
  'provider-coverage.json': 'the coverage reference document the connector inventory is built from',
  'provider-identity.json': 'the harvest identity map (aliases and canonical names)',
  'provider-logo-order.json': 'the logo strip order, an editorial choice rather than a fact',
  'provider-connectors.json': 'the connector inventory, rebuilt by scripts/admin/build-provider-connectors.js',
  'provider-connectors.csv': 'the same inventory as a CSV for the admin spreadsheet',
  'manual-postings.json': 'the manual posting queue an admin edits by hand (employer_postings is the table, and it is written by the admin tool)',
  'course-instructors.json': 'the instructor names Coursera\'s public API returns for each of its courses, written by scripts/ingestion/coursera-instructors.js; the file carries the date it was read, and the details page prints that date beside the names',
  'jobs-demo.json': 'a demo fixture for the jobs page',
  'students.json': 'the demo directory a build with no server answers /profiles from, built by scripts/build/students-demo.js out of the seeded demo seats; nothing has been published on a static host, so there is no table behind it',
  'company-logos.json': 'a build artefact of the logo pipeline',
  'covers-manifest.json': 'a build artefact of the cover pipeline',
  'sync-diff.json': 'the output of the sync comparison, not data',
};

/**
 * The floor every shipped file has to clear before it may be compared or written.
 *
 * The numbers are what the database held on 2026-12-08, measured after the seed this export was
 * verified against: 10,241 courses, 10,241 provider listing entries (one per course), 80 skills,
 * 256 description shards, 2,536 tracks, 1,917 logos.
 *
 * A floor is not a target. It exists because an empty database compares equal to a file that is
 * empty for the same reason, which is how a comparison can pass while a page ships blank. When
 * rows are legitimately removed, lower the number in the same commit that removes them and say
 * why in the message. A file in FILES with no floor here is itself a failure.
 *
 * providers.json has no number here on purpose: its floor is database/registry/data-floor.json's
 * providers entry, the same one the nightly is held to. This file used to carry its own copy and
 * the copy stopped at 5,277 while the site shipped 5,297 and the floor file said 5,304, so the
 * export would have blessed a list 20 rows shorter than the one already published.
 */
const dataFloor = require('../../database/registry/data-floor.json');
const { missingKeysNote } = require('../lib/floor-message');
const FLOORS = [
  { name: 'courses-catalog.json', rows: (v) => (Array.isArray(v) ? v.length : 0), floor: Number(dataFloor.counts.courses.floor), pending: true },
  { name: 'providers.json', rows: (v) => (Array.isArray(v) ? v.length : 0), floor: Number(dataFloor.counts.providers.floor) },
  { name: 'providers-first.json', rows: (v) => (Array.isArray(v) ? v.length : 0), floor: 24 },
  /* the landing file is fixed at sixty rows by buildHomeFile, so fewer than fifty is a broken run */
  { name: 'home.json', rows: (v) => (v && Array.isArray(v.courses) ? v.courses.length : 0), floor: 50 },
  { name: 'provider-courses.json', rows: (v) => Object.values(v || {}).reduce((n, x) => n + (Array.isArray(x) ? x.length : 0), 0), floor: Number(dataFloor.counts.courses.floor), pending: true },
  /* The internships floor is database/registry/data-floor.json's, like every other entry here. It was
     typed in as 309, and on 23 December the link-health pass archived eleven rows the employers' own
     boards no longer list - each kept whole in closed-postings.json with the answer that closed it -
     so the catalogue is 307, the floor file says 307 in the commit that moved it, and this line still
     demanded 309. One number in two places is how a gate goes red for a reason nobody can fix by
     writing code. */
  { name: 'opportunities.json', rows: (v) => (Array.isArray(v) ? v.length : 0), floor: Number(dataFloor.counts.internships.floor) },
  // The ingest holds jobs-live.json to MAX_FILE_ROWS (2,500) and never writes more, so the cap bounds
  // the file above and this bounds it below. The gap between them, a fifth of the cap, is the room a
  // run has to lose postings legitimately when boards go quiet or close: a file that falls from
  // 2,500 to 2,100 is a bad week, not a broken run, and must not fail CI, or everyone learns to
  // bypass the guard. It is not the cap, on purpose. What it catches is the collapse (2,500 to 600),
  // which the old floor of 512 let through.
  { name: 'jobs-live.json', rows: (v) => (v && Array.isArray(v.jobs) ? v.jobs.length : 0), floor: 2000 },
  /* Same rule as opportunities above: the floor is database/registry/data-floor.json's arabicEditions
     figure, not a number typed here. It agrees at 1,757 today, which is the coincidence that makes a
     second copy dangerous - the first time the Arabic catalogue is meant to move down, this line goes
     red for a reason nobody will connect to a typed number in an export list. */
  { name: 'courses-arabic.json', rows: (v) => (Array.isArray(v) ? v.length : 0), floor: Number(dataFloor.counts.arabicEditions.floor) },
  /* catalogueCourses, not courses: the floor is the collected catalogue's, and a hand-added row
     must never stand in for a collector regression. */
  { name: 'counts.json', rows: (v) => Number((v && (v.catalogueCourses ?? v.courses)) || 0), floor: Number(dataFloor.counts.courses.floor), pending: true },
  // skill-courses.json is not built from a table any more, so it has no row here: its floor moved
  // to scripts/build/skill-courses.js, which is the thing that writes it. Keeping the row would
  // have made this check demand that the database produce a file the database no longer produces,
  // which is exactly how #1951 went red on CI while a local green could not see it.
  // 134 countries and 9 regions on 22 December 2026. The floor moved from 137 to 136 in the commit
  // that stopped the nine regions of the world counting as countries, and from 136 to 134 when the
  // provider-country mapping found three course regions - Grenada, Vatican City and the Marshall
  // Islands, 15 rows - whose provider country no source names: the value came from the provider and
  // the provider no longer carries one, so the rows were cleared with it. A country no source names
  // is not a country the catalogue can name.
  /* 133: 'Central Asia' is a region of the world, and the 7 courses it names moved to
     region-courses.json in the commit that added it to the region vocabulary. The key left this
     file, so the floor follows it; nothing else moved. */
  { name: 'country-courses.json', rows: (v) => Object.keys(v || {}).length, floor: 133 },
  { name: 'region-courses.json', rows: (v) => Object.keys(v || {}).length, floor: 9 },
  { name: 'tracks-hierarchy.json', rows: (v) => (v && Array.isArray(v.trackTitles) ? v.trackTitles.length : 0), floor: 2536 },
  // 1,924: the mark pass deleted 54 files whose content was another organisation's mark, a
  // photograph or a badge, and 0011 dropped the bySlug, byName and kindByFile entries that still
  // named them, which took this file from the 1,971 names it shipped with to 1,917. The stale-key
  // sweep then removed six more names, five of them byName keys in title case that the seed's
  // lowercased lookup could never have matched, so the file held 1,924. Ten Egyptian universities
  // then got the marks their own sites carry, Alexandria included, which is 1,935. The symbol pass
  // then took it to 1,934, and not because a mark was lost: the pruning that came with it dropped
  // three byName keys - nasdaq, inc., university of tampere and tampere university of technology -
  // each a name no provider row carries, so no lookup the seed makes could ever have resolved one.
  // A name that resolves nothing is not a mark; the three files are still in the folder. The floor
  // is what the site is known to ship, so it moves by three in the commit that pruned them, and
  // the next reader who sees it move should read this rather than assume a deletion.
  // Then three byName keys came out on 2026-12-17 because the marks under them belonged to other
  // institutions, not because a name stopped resolving: royal irish academy of music carried Trinity
  // College Dublin's crest, university for the arts sciences and communication carried a CNA-Chile
  // accreditation badge, and franz liszt memorial museum and research center carried the academy's
  // own favicon from a second domain. The change is made in database/registry/providers.json - each
  // provider keeps its row and loses its mark, which is the honest state, because a card with no
  // mark reads as "no logo yet" while a card with someone else's crest reads as a mistake - so this
  // floor follows the registry rather than a hand edit to the shipped file. Their own sites offered
  // nothing usable to replace them with, which is recorded in the pull request that made the change.
  { name: 'provider-logos.json', rows: (v) => Object.keys((v && v.byName) || {}).length, floor: 1931 },
];

/** the description shards are the one output that is a directory, so they are counted both ways.
 *  Entries: a shard is a map of course id to that course's description, so it is counted by its
 *  keys. 5,574 of the 10,066 catalogued courses carry a description from their own source; the
 *  rest publish none, which is a fact about the sources and not a hole in the export. The floor is
 *  the count the site is known to ship, so a run that loses a description fails here. It was 5,750
 *  until the catalogue merge took 201 MIT term variants down to their newest term and removed 174
 *  ids that still had a description in the shards: the export, which builds from the merged
 *  catalogue, produced 5,576 and the floor caught the 174 rows the merge left behind. */
// The entry floor is database/registry/data-floor.json's descriptionEntries entry, not a second
// copy kept here. It was a copy, and the copy went stale the moment rows moved: the shards dropped
// to 5,574 when three duplicate MIT courses were merged into their feed rows and this line still
// said 5,576, so the export would have failed on a tree the floor file had already blessed. One
// number, one owner.
const DESCRIPTIONS_FLOOR = { shards: 256, entries: Number(dataFloor.counts.descriptionEntries.floor) };

/* A merge is the one legitimate reason the database holds fewer rows than the floor.
 *
 * scripts/ci/course-merges.js --record --report FILE writes the count of rows the merge pass
 * removed this run, and that count is the most the floor may be reduced by. The bound is the merge
 * count itself, so a connector that goes quiet cannot be laundered into a lower floor, and a
 * shortfall the report does not account for - no report at all, or a report smaller than the fall -
 * still refuses, because a lost or truncated report must not turn a guard into a silent pass.
 *
 * The floor number itself is never written here. It is lowered in database/registry/data-floor.json
 * by scripts/ci/data-floor.js, in the commit that says why; this only reads it and subtracts.
 */
/* The reader and the rule both live in scripts/lib/merge-floor.js, because this file and
 * scripts/ci/verify-data-counts.js have to subtract the same number or one of them calls a merge a
 * collapse. See that file for why the bound is the merge count itself. */
const { readMergeReport, readFoldDeclaration } = require('../lib/merge-floor');
const { pendingRemovalIds, droppedIds, catalogueGeneration } = require('../ci/shipped-course-count');

const MERGE = readMergeReport(process.argv.slice(2));
/* The second declared reason the database holds fewer catalogue rows than the floor: the fold.
 * backend/seed/seed.js writes one row for two ids that are one course, and the pass that folded
 * them declares the ids in database/registry/catalogue-duplicates-folded.json. scripts/ci/data-floor.js
 * has read that document through --dedupe-file since 822ec22405; the export did not, so a correctly
 * folded database came out 1,944 rows short and this file called it a collapse. The reader and the
 * bound live in scripts/lib/merge-floor.js, with the merge's, so the gate and the export subtract
 * the same numbers. */
const FOLD = readFoldDeclaration(process.argv.slice(2));

/* The removal list is the second recorded reason the database holds fewer rows than the floor, and
 * it is not a merge: nothing was merged, and no number in the floor file moves for it.
 *
 * backend/seed/seed.js:283 filters every id that database/registry/course-corrections.json lists
 * under `removed`, so the database - and the export that projects it - holds one row fewer for each
 * id the shipped catalogue still carries. The shipped catalogue keeps a removed row until the
 * catalogue itself is rebuilt, so the floor, which is a statement about the tree, still counts it
 * while the database cannot. That gap is this, and it is not a loss: a row that disappeared for any
 * other reason still fails, and so does one more row than the list names.
 *
 * The ids and the rule are scripts/ci/shipped-course-count.js's, which the stack smoke already
 * asks for the same reason. This asks that file rather than counting the list again: two copies of
 * this arithmetic is how a gate goes red on a number nobody can move by writing code. The
 * description shards lose one entry per removed course that has a description, so they are counted
 * through the same ids. */
let pendingCache = null;
/* The ids the harvest published in this run. A merge recorded during the run names a row the fetch
 * brought back and the merge then folded into another; that row is in the harvest's copy and not yet
 * in the shipped one, so asking only the shipped copy calls a correct merge a stale entry and stops
 * the export. Measured on 23 December: mit-learn-3345 was fetched, merged into mit-learn-117452, and
 * the export refused with "the catalogue written 2026-12-21 does not hold" - true, and about the
 * wrong generation. */
function harvestedIds() {
  try {
    const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'registry', 'courses-catalog.json'), 'utf8'));
    return new Set(Array.isArray(rows) ? rows.map((row) => String((row && row.id) || '')).filter(Boolean) : []);
  } catch (err) {
    return null;
  }
}

function pendingRemovals() {
  const alsoPresent = harvestedIds() || new Set();
  /* The ids this run's merge pass took out. A merge records the row it removed, and by export time
     neither catalogue holds it - the merge took it out of the one the seed reads. Without these the
     guard reads a correct merge as a stale removal and stops the night (run 53, 23 December:
     mit-learn-3345, merged into mit-learn-117452, recorded, applied, and then reported as not found). */
  for (const id of (MERGE.ids || [])) alsoPresent.add(String(id));
  /* And the removals the writers have already taken out, with the day the copies were written. By
     export time a removal the harvest dropped is in neither catalogue, so without this record the
     guard reads a removal the same run applied as one that found no row: run 58, 24 December,
     refused at step 16 on coursera-a2asKeq9EemeQRI4Rr1Jpg, which step 8 had dropped an hour earlier.
     The record is the answer to "did this id ever exist, and did we already remove it" - a removal
     that is in neither is still a typo and still stops the run. */
  const ids = pendingRemovalIds({ alsoPresent, dropped: droppedIds(), generation: catalogueGeneration() });
  let descriptions = 0;
  try {
    for (const file of fs.readdirSync(SHARDS_DIR).filter((name) => name.endsWith('.json'))) {
      const doc = JSON.parse(fs.readFileSync(path.join(SHARDS_DIR, file), 'utf8'));
      for (const id of Object.keys(doc || {})) if (ids.has(id)) descriptions += 1;
    }
  } catch (err) {
    /* A tree whose shards cannot be read is not a tree to guess about: with no reduction the floor
     * is the plain one, so a real loss still fails and a pending removal is reported rather than
     * excused. */
    console.error(`[data:export] cannot count the descriptions the removal list takes out (${err.message}); the floor applies unreduced`);
    return { courses: 0, descriptions: 0 };
  }
  return { courses: ids.size, descriptions };
}
const pendingNow = () => (pendingCache || (pendingCache = pendingRemovals()));

/** one shard's entry count, whichever shape it was written in */
function shardEntries(body) {
  const parsed = JSON.parse(body);
  if (Array.isArray(parsed)) return parsed.length;
  if (parsed && typeof parsed === 'object') return Object.keys(parsed).length;
  return NaN;
}

/** every reason the database is too thin to be compared against the files, one line each */
/* `floors` lets a test hold the rule without holding today's numbers: the nightly moves the floor
 * in the same run that then runs the tests, so a test that reads database/registry/data-floor.json
 * is testing the state of the tree rather than the arithmetic (run 28, 15 December: the description
 * floor moved to what the run shipped, the test's fall became zero, and the test failed for that
 * reason and not because the rule was broken). Production always calls this with the real floor. */
/* The floors the export is held to on this tree, with the pending removals that the tree itself
 * accounts for. A caller that brings its own floors brings its own arithmetic: that is what lets a
 * test hold the rule without holding today's numbers. */
function treeFloors() {
  return { entries: FLOORS, descriptions: DESCRIPTIONS_FLOOR, pending: pendingNow() };
}

/* The fold is passed in, not read here: the export's own call passes FOLD, and a caller that models
 * floors with its own numbers (tests/export-floor-merge.test.js) must not inherit the repository's
 * declaration behind its back - a 1,944-row declaration swamps a fixture's two-row fall and turns a
 * refusal into a pass. */
function floorFailures(built, names, merge = MERGE, floors = treeFloors(), fold = null) {
  const pending = floors.pending || { courses: 0, descriptions: 0 };
  /* The fold is a catalogue fact: only the counts a merge may reduce are held to it, the same set
     scripts/lib/merge-floor.js uses, so a fold can never excuse a missing internship or country. */
  const { MERGE_REDUCIBLE } = require('../lib/merge-floor');
  /* The floors here are keyed by the file each count ships in, and the set that says what a fold may
     reduce is keyed by the count. Two vocabularies, one fact - so the mapping is written down once
     and an unmapped file is not reducible, which is what keeps a fold out of the country count. */
  const FOLDABLE_FILES = new Map([
    ['courses-catalog.json', 'courses'],
    ['counts.json', 'courses'],
    ['provider-courses.json', 'providersWithCourses'],
  ]);
  const foldAllows = (name) => MERGE_REDUCIBLE.has(FOLDABLE_FILES.get(name) || name);
  /* A FOLD EXPLAINS A FALL ONLY FOR THE ROWS THE SHIPPED COPY STILL CARRIES, which is the same
     bound the removal list is held to one paragraph up. On the night the seed folds, the shipped
     catalogue is still the unfolded one: every declared id is in it, so the fall is explained. Once
     the floor follows the fold into the same commit - as it did on 25 December, 34,589 to 32,645 -
     the ids are gone from the shipped copy, the declaration explains nothing, and the floor is the
     guard again. Without this bound the declaration would excuse a real loss of 1,944 rows every
     night, and a floor that hides the loss it was written to catch is the defect, not the guard. */
  const stillShipped = (ids, has) => {
    let count = 0;
    for (const id of ids) if (has(id)) count += 1;
    return count;
  };
  const shippedCatalogueIds = (() => {
    try {
      const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'courses-catalog.json'), 'utf8'));
      return new Set((Array.isArray(doc) ? doc : []).map((row) => String((row && row.id) || '')).filter(Boolean));
    } catch (err) {
      return new Set();
    }
  })();
  const shippedDescriptionIds = (() => {
    const dir = path.join(ROOT, 'frontend', 'data', 'descriptions');
    const out = new Set();
    try {
      for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
        const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
        for (const key of Object.keys(doc || {})) out.add(key);
      }
    } catch (err) {
      return new Set();
    }
    return out;
  })();
  const foldIds = Array.isArray(fold && fold.ids) ? fold.ids : [];
  const foldedFor = (name) => {
    if (!foldAllows(name)) return 0;
    const declared = Math.max(0, Number((fold && fold.folded) || 0));
    if (!foldIds.length) return declared;
    return Math.min(declared, stillShipped(foldIds, (id) => shippedCatalogueIds.has(id)));
  };
  const covered = new Set(floors.entries.map((entry) => entry.name));
  const out = [];
  const reduced = [];
  const pendingLines = [];
  for (const name of names || FILES.map((file) => file.name)) {
    if (!covered.has(name)) out.push(`${name}: no floor recorded, so an empty database could pass as matching an empty file`);
  }
  for (const entry of floors.entries) {
    const text = built.get(entry.name);
    if (text === undefined) {
      out.push(`${entry.name}: the database produced nothing for it`);
      continue;
    }
    let value;
    try {
      value = JSON.parse(text);
    } catch (err) {
      out.push(`${entry.name}: the database produced invalid JSON (${err.message})`);
      continue;
    }
    const rows = entry.rows(value);
    /* The floor the database is held to is the recorded floor less the rows the removal list names
     * that the shipped catalogue still carries: the seed filters them, so the database holds one
     * fewer for each and counting them against it would call a recorded removal a collapse. */
    const folded = foldedFor(entry.name);
    const pendingRows = entry.pending ? pending.courses : 0;
    const recorded = entry.floor - pendingRows;
    const floorWords = pendingRows > 0
      ? `${entry.floor} less the ${pendingRows} row(s) the removal list names that the shipped catalogue still holds (${recorded})`
      : `${entry.floor}`;
    if (!(rows >= recorded)) {
      /* A merge and a fold are both declared removals, and both are subtracted here or neither is:
       * one number, one sentence, so a reader is not told half the arithmetic. */
      const declared = merge.merged + folded;
      const used = recorded - declared;
      /* The sentence names only what actually explained something: with no fold declared it reads
         exactly as it did before this change, and a fold adds itself and its arithmetic. */
      const removedWords = folded > 0
        ? `${declared} row(s) declared removed (${merge.merged} merged, ${folded} folded)`
        : `${merge.merged} row(s) the merge pass removed`;
      if (declared > 0 && rows >= used) {
        reduced.push(`${entry.name}: ${rows} row(s), at the floor of ${floorWords} less the ${removedWords} (${used})`);
      } else {
        const why = declared > 0
          ? `below the floor of ${floorWords} less the ${removedWords} (${used}), and ${folded > 0 ? 'neither the merge report nor the fold declaration explains' : 'the merge report does not explain'} the difference`
          : `below the floor of ${floorWords}, and the merge report does not explain the difference (${merge.said})`;
        /* A KEYED FILE THAT LOST A KEY SAYS WHICH ONE. The count alone ("132 row(s), below the floor
           of 133") is arithmetic about a file; the key and the row behind it are what a person acts
           on. On 25 December that was Uruguay and one ORT Uruguay course whose region came back from
           the provider as "Latin America & Caribbean". */
        out.push(`${entry.name}: the database holds ${rows} row(s), ${why}${entry.keys ? missingKeysNote({
          built: value,
          current: (() => { try { return JSON.parse(fs.readFileSync(path.join(OUT_DIR, entry.name), 'utf8')); } catch (err) { return null; } })(),
          rows: (() => { try { return JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'courses-catalog.json'), 'utf8')); } catch (err) { return []; } })(),
        }) : ''}`);
      }
    } else if (pendingRows > 0 && rows < entry.floor) {
      // a green that used a reduced floor is worth a line, as the merge reduction already is
      pendingLines.push(`${entry.name}: ${rows} row(s), at the floor of ${floorWords}`);
    }
  }
  const shards = built.get('descriptions');
  if (!(shards instanceof Map)) {
    out.push('descriptions: the database produced no shards');
  } else {
    let entries = 0;
    for (const body of shards.values()) {
      try {
        entries += shardEntries(body);
      } catch (err) {
        // a shard that will not parse is a failure, not a zero: it must not slip under the floor
        entries = NaN;
        break;
      }
    }
    if (shards.size < floors.descriptions.shards) out.push(`descriptions: ${shards.size} shard(s), below the floor of ${floors.descriptions.shards}`);
    // written as "not at least" rather than "below" so a count that came out NaN fails too: the
    // previous form compared NaN with the floor, which is false, so this floor could never fire
    if (!(entries >= floors.descriptions.entries - pending.descriptions)) {
      const recordedEntries = floors.descriptions.entries - pending.descriptions;
      const descriptionFloor = pending.descriptions > 0
        ? `${floors.descriptions.entries} less the ${pending.descriptions} entry(ies) the removal list names that the shipped shards still hold (${recordedEntries})`
        : `${floors.descriptions.entries}`;
      /* the same bound, against the shards the shipped tree still holds */
      const folded = Math.min(foldedFor('descriptions'), foldIds.length
        ? stillShipped(foldIds, (id) => shippedDescriptionIds.has(id))
        : Number((fold && fold.folded) || 0));
      const declaredEntries = merge.merged + folded;
      const used = recordedEntries - declaredEntries;
      const removedWords = folded > 0
        ? `${declaredEntries} row(s) declared removed (${merge.merged} merged, ${folded} folded)`
        : `${merge.merged} row(s) the merge pass removed`;
      if (declaredEntries > 0 && entries >= used) {
        reduced.push(`descriptions: ${entries} entry(ies), at the floor of ${descriptionFloor} less the ${removedWords} (${used})`);
      } else {
        const why = declaredEntries > 0
          ? `below the floor of ${descriptionFloor} less the ${removedWords} (${used}), and ${folded > 0 ? 'neither the merge report nor the fold declaration explains' : 'the merge report does not explain'} the difference`
          : `below the floor of ${descriptionFloor}, and the merge report does not explain the difference (${merge.said})`;
        out.push(`descriptions: ${entries} entry(ies) across the shards, ${why}`);
      }
    }
  }
  /* Said out loud rather than silently accepted: a red run's message should not be the only place
   * the arithmetic appears, and a green one that quietly used a reduced floor is worth a line. */
  for (const line of reduced) console.log(`FLOOR-MERGE ${line}`);
  /* The pending removals are a different fact from a merge and are said as one: the floor did not
   * move, the database is one row fewer per removal the shipped catalogue still carries. */
  for (const line of pendingLines) console.log(`FLOOR-PENDING ${line}`);
  return out;
}

async function buildAll() {
  const out = new Map();
  // the payloads this run built, so counts.json can quote them instead of asking the
  // database for the same numbers a second time
  const payloads = new Map();
  for (const file of FILES) {
    // counts.json is derived from the files beside it, so it is built after them, below
    if (file.name === 'counts.json') continue;
    // the list of what is written and the list of what is not must never overlap:
    // a file that is the only record of something must not be one edit away from
    // being overwritten, so a contradiction here is a build failure, not a skip
    if (Object.prototype.hasOwnProperty.call(NOT_EXPORTED, file.name)) {
      throw new Error(`[data:export] ${file.name} is both exported and listed as not exported; fix the list before building`);
    }
    // eslint-disable-next-line no-await-in-loop
    const value = await file.build();
    payloads.set(file.name, value);
    out.set(file.name, file.write(value));
  }
  const counts = FILES.find((file) => file.name === 'counts.json');
  out.set(counts.name, counts.write(await counts.build(payloads)));
  const shards = await files.buildCourseDescriptionShards();
  out.set('descriptions', new Map([...shards].map(([name, entries]) => [`${name}.json`, compact(entries)])));
  return out;
}

function readIfPresent(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (err) {
    return null;
  }
}

/** where two JSON documents first differ, in terms a person can act on */
/** where two objects with the same fields part company: the first key at a different position */
function keyOrderHint(want, have) {
  const a = Object.keys(want || {});
  const b = Object.keys(have || {});
  const limit = Math.min(a.length, b.length);
  for (let i = 0; i < limit; i += 1) {
    if (a[i] !== b[i]) return `database has "${a[i]}" at position ${i}, the file has "${b[i]}"`;
  }
  return a.length === b.length ? 'the same key list' : `${a.length} key(s) against ${b.length}`;
}

/* FIELDS THE TABLE DOES NOT HOLD, AND THE EXPORT CARRIES FORWARD RATHER THAN LOSING.
 *
 * jobs-live.json carries two keys no column can carry, so the round trip through the database cannot
 * reproduce them from the table:
 *   skills_source  which the ingest sets from the posting's own text (ats-jobs-ingestion.js). It is
 *                  READ FROM THE FILE by two CI passes - scripts/ci/backfill-skills-source.js (:28-29,
 *                  :46-47, :71-75) and scripts/ci/recompute-posting-skills.js (:26-27, :78, :141-146) -
 *                  and recompute skips every row that is not marked 'text'. Nothing reads it from the
 *                  table, which is true and is not the same statement.
 *   imageUrl       the ingest's own key for the posting's picture. datasetJob() does not emit it - it
 *                  emits `image` and `thumbnail`, which are columns - so it is file-only too.
 * A round trip that simply drops them cost 397 rows their skills_source and 82 their imageUrl, and
 * after that write recompute would have seen 2,266 unmarked rows and skipped every one of them while
 * the backfill re-derived marks it could not attribute. So the export no longer drops them: it reads
 * the copy it is about to replace and carries each named field forward, per row, by apply_url. The
 * names are still listed one at a time with a reason each, so a field missing for any other reason is
 * still drift, and the carry is checked below rather than trusted.
 */
const FILE_ONLY_FIELDS = {
  'jobs-live.json': {
    skills_source: 'set by the ingest from the posting text; no column, and nothing reads it from the table',
    imageUrl: 'the ingest writes it and datasetJob does not emit it; the table stores image and thumbnail instead',
  },
};

/** the rows of a jobs document, whichever shape it is in */
function jobRowsOf(doc) {
  if (Array.isArray(doc)) return doc;
  if (doc && Array.isArray(doc.jobs)) return doc.jobs;
  return null;
}

/**
 * Carry the file-only fields forward from the copy this write replaces.
 *
 * The ingest is the producer of these fields and the table has no column for them, so the export is
 * not allowed to be the writer that loses them. Rows are matched by apply_url - the same identity the
 * drift explainer uses - and a field is taken only when the old row states one and the new row states
 * none: a value the database does state is never overwritten by a stale one.
 *
 * @param {string} text the document this export built
 * @param {string} previousText the document on disk, about to be replaced
 * @param {string} name the file name, so the field list is looked up rather than passed twice
 * @returns {string} the text to write
 */
function carryFileOnlyFields(text, previousText, name) {
  const fields = FILE_ONLY_FIELDS[name];
  if (!fields || !previousText) return text;
  let doc;
  let previous;
  try {
    doc = JSON.parse(text);
    previous = JSON.parse(previousText);
  } catch (err) {
    return text;
  }
  const rows = jobRowsOf(doc);
  const old = jobRowsOf(previous);
  if (!rows || !old) return text;
  const identity = (row) => String((row && (row.apply_url || row.external_id || row.slug || row.id)) || '');
  const byId = new Map();
  for (const row of old) {
    const id = identity(row);
    if (id) byId.set(id, row);
  }
  let carried = 0;
  for (const row of rows) {
    const before = byId.get(identity(row));
    if (!before) continue;
    for (const field of Object.keys(fields)) {
      if (!(field in before)) continue;
      if (row[field] === undefined) {
        row[field] = before[field];
        carried += 1;
      }
    }
  }
  if (!carried) return text;
  const entry = FILES.find((file) => file.name === name);
  const write = (entry && entry.write) || pretty;
  console.log(`[data:export] ${name}: ${carried} file-only field(s) carried forward from the copy this write replaces (${Object.keys(fields).join(', ')})`);
  return write(doc);
}

/**
 * The rows that would lose a file-only field this export cannot derive.
 *
 * The carry above is what keeps them; this is what says so when it fails. A field the old copy states
 * and the new one does not is a loss the ingest produced and the export dropped, and it is named with
 * the ids so the next reader does not have to diff two 3 MB files to find it.
 *
 * @returns {string[]} one line per file that would lose fields
 */
function fileOnlyFieldLosses(name, text, previousText) {
  const fields = FILE_ONLY_FIELDS[name];
  if (!fields || !previousText) return [];
  let doc;
  let previous;
  try {
    doc = JSON.parse(text);
    previous = JSON.parse(previousText);
  } catch (err) {
    return [];
  }
  const rows = jobRowsOf(doc);
  const old = jobRowsOf(previous);
  if (!rows || !old) return [];
  const identity = (row) => String((row && (row.apply_url || row.external_id || row.slug || row.id)) || '');
  const byId = new Map();
  for (const row of old) {
    const id = identity(row);
    if (id) byId.set(id, row);
  }
  const lost = [];
  for (const row of rows) {
    const before = byId.get(identity(row));
    if (!before) continue;
    for (const field of Object.keys(fields)) {
      if ((field in before) && row[field] === undefined) lost.push(`${identity(row)} (${field})`);
    }
  }
  if (!lost.length) return [];
  return [`${name}: ${lost.length} row(s) would lose a field the table cannot hold and the ingest wrote: ${lost.slice(0, 5).join(', ')}${lost.length > 5 ? `, and ${lost.length - 5} more` : ''}`];
}

function explain(expected, actual, name) {
  if (expected === actual) return null;
  let want;
  let have;
  try {
    want = JSON.parse(expected);
    have = JSON.parse(actual);
  } catch (err) {
    return `not valid JSON on disk (${err.message})`;
  }
  const lines = [];
  const ignoredSeen = new Set();
  if (Array.isArray(want) && Array.isArray(have)) {
    if (want.length !== have.length) lines.push(`rows: database ${want.length}, file ${have.length}`);
    const limit = Math.min(want.length, have.length);
    for (let i = 0; i < limit; i += 1) {
      if (JSON.stringify(want[i]) === JSON.stringify(have[i])) continue;
      const keys = new Set([...Object.keys(want[i] || {}), ...Object.keys(have[i] || {})]);
      const ignore = (FILE_ONLY_FIELDS[name] || {});
      for (const k of keys) if (k in ignore) ignoredSeen.add(k);
      const differing = [...keys].filter((k) => !(k in ignore) && JSON.stringify(want[i] && want[i][k]) !== JSON.stringify(have[i] && have[i][k]));
      if (!differing.length) {
        // every field on the row compares equal and the row still serialises differently, which
        // means the keys sit in a different order. Say that: CI printed "row 8:" and then nothing,
        // and a row index with no fields after it cost a session to read.
        lines.push(`row ${i}: the same fields in a different order (${keyOrderHint(want[i], have[i])})`);
        break;
      }
      lines.push(`row ${i}: ${differing.slice(0, 6).join(', ')}${differing.length > 6 ? ', ...' : ''}`);
      break;
    }
  } else if (want && have && typeof want === 'object' && typeof have === 'object') {
    const keys = new Set([...Object.keys(want), ...Object.keys(have)]);
    const ignoreHere = (FILE_ONLY_FIELDS[name] || {});
    for (const k of keys) if (k in ignoreHere) ignoredSeen.add(k);
    const differing = [...keys].filter((k) => !(k in ignoreHere) && JSON.stringify(want[k]) !== JSON.stringify(have[k]));
    lines.push(`keys: ${differing.slice(0, 8).join(', ')}${differing.length > 8 ? ', ...' : ''}`);
    if (!differing.length) lines.push(`the same keys in a different order (${keyOrderHint(want, have)})`);
    // A document whose rows differ says nothing useful with only the key name. Compare the rows by
    // their own identity rather than by position, then name the counts, the rows that are on one
    // side only and the fields the shared rows disagree on. "keys: meta, jobs" cost a second
    // session the first time a refresh landed in one copy and not the other.
    const identityOf = (row) => (row && typeof row === 'object'
      ? String(row.apply_url || row.external_id || row.slug || row.id || row.title || JSON.stringify(row))
      : String(row));
    for (const key of differing) {
      const mine = want[key];
      const theirs = have[key];
      if (!Array.isArray(mine) || !Array.isArray(theirs)) continue;
      const line = [`${key}: database ${mine.length}, file ${theirs.length}`];
      const mineById = new Map(mine.map((row) => [identityOf(row), row]));
      const theirsById = new Map(theirs.map((row) => [identityOf(row), row]));
      const onlyFile = [...theirsById.keys()].filter((id) => !mineById.has(id));
      const onlyDatabase = [...mineById.keys()].filter((id) => !theirsById.has(id));
      const fields = new Map();
      let changed = 0;
      for (const [id, row] of mineById) {
        const other = theirsById.get(id);
        if (!other || JSON.stringify(row) === JSON.stringify(other)) continue;
        const ignoreRow = (FILE_ONLY_FIELDS[name] || {});
        for (const field of Object.keys(row || {})) if (field in ignoreRow) ignoredSeen.add(field);
        for (const field of Object.keys(other || {})) if (field in ignoreRow) ignoredSeen.add(field);
        let named = 0;
        for (const field of new Set([...Object.keys(row || {}), ...Object.keys(other || {})])) {
          if (field in ignoreRow) continue;
          if (JSON.stringify((row || {})[field]) !== JSON.stringify((other || {})[field])) { fields.set(field, (fields.get(field) || 0) + 1); named += 1; }
        }
        /* a row whose only differences are fields the table does not hold is not a changed row */
        if (named) changed += 1;
      }
      if (onlyFile.length) line.push(`${onlyFile.length} only in the file (${onlyFile.slice(0, 3).join(', ')}${onlyFile.length > 3 ? ', ...' : ''})`);
      if (onlyDatabase.length) line.push(`${onlyDatabase.length} only in the database (${onlyDatabase.slice(0, 3).join(', ')}${onlyDatabase.length > 3 ? ', ...' : ''})`);
      if (changed) {
        const named = [...fields.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([field, n]) => `${field} on ${n}`);
        line.push(`${changed} row(s) differ in content (${named.join(', ')})`);
      }
      lines.push(line.join('; '));
    }
  } else {
    lines.push('the document shape itself differs');
  }
  /* Nothing above found a difference in the data, and the two strings still differ: that is the
     same document written two ways, which happens when one writer escapes a character the other
     leaves literal (\u2014 against an em dash). An empty message here read as "drift" with nothing
     after the colon and cost a session, so say what the difference actually is. */
  /* Every difference that was found is a field the table does not hold and is not meant to. That is
     * not drift, and it is not silent either: the caller reports it and does not fail the run. */
  /* The container lines ("keys: jobs", "jobs: database 3, file 3") are all that is left when the only
     row difference was a field the table does not hold, so they do not count as a finding alone. */
  const onlyContainers = lines.length > 0 && lines.every((line) => /^keys: /.test(line) || /^[\w-]+: database \d+, file \d+$/.test(line));
  if (ignoredSeen.size && (lines.length === 0 || onlyContainers)) {
    return `only fields the table does not hold differ (${[...ignoredSeen].join(', ')}): ${name}`;
  }
  if (!lines.length) {
    let at = 0;
    while (at < expected.length && at < actual.length && expected[at] === actual[at]) at += 1;
    return `the same data written differently: ${expected.length} bytes rebuilt, ${actual.length} in the file, `
      + `first difference at character ${at + 1} (${JSON.stringify(expected.slice(at, at + 12))} against ${JSON.stringify(actual.slice(at, at + 12))})`;
  }
  return lines.join('; ');
}

async function main() {
  const check = process.argv.includes('--check');

  // Before anything is built: a file this export writes in two places must not already disagree
  // with itself. A half-edited pair used to reach CI as drift that looked like a database fault,
  // so the run stops here instead, naming both paths and the first row that differs.
  const mismatched = mirrorDrift(Object.entries(MIRRORS).map(([name, mirrors]) => ({
    name,
    shipped: path.join(OUT_DIR, name),
    mirrors,
  })));
  // The same question for the copies this export never writes: provider-coverage.json is written
  // to both paths by the connector generator, and courses-catalog.json is the one pair meant to
  // differ. jobs-live.json was on this list until 21 December, when the export's own write to the
  // frontend copy broke the pair inside a run; it is written to both paths here now. A pair in neither state is named
  // here too, so a second copy cannot appear without someone saying which direction it runs.
  const declared = [...Object.keys(MIRRORS)].sort().join(',');
  const expected = [...EXPORT_WRITTEN].sort().join(',');
  if (declared !== expected) {
    console.error(`[data:export] MIRRORS names ${declared || '(nothing)'} and backend/lib/export-mirrors.js declares ${expected} as export-written; the two lists have to say the same thing`);
    process.exit(1);
  }
  const twins = [...twinDrift(ROOT), ...pairCoverage(ROOT)];
  if (mismatched.length || twins.length) {
    for (const line of mismatched) console.error(`[data:export] ${line}`);
    for (const line of twins) console.error(`[data:export] ${line}`);
    const count = mismatched.length + twins.length;
    console.error(`\n${count} file(s) ship in two places and the copies are not in step; nothing was built or written.`);
    process.exit(1);
  }
  // the document store is part of the database: the jobs meta block, the provider
  // listing order and the two taxonomies are documents, not tables
  await mongo.connect();
  const only = process.argv.find((a) => a.startsWith('--file='));
  const built = await buildAll();

  // The floor comes first: an empty or collapsed database must fail here, not compare equal to a
  // file that is empty for the same reason. Nothing is written when a floor is missed.
  const below = floorFailures(built, null, MERGE, treeFloors(), FOLD);
  if (below.length) {
    /* THE REFUSAL IS A FILE TOO. On 28 December this is where the nightly stopped, and its reason -
       which file, which floor, how many rows short - existed only in a job log nobody could read. The
       lines go through one `say` that both prints and records, so the artifact cannot disagree with
       the console, and the floor guard writes the same file with its own `mode`. */
    const printed = [];
    const say = (line) => { printed.push(line); console.error(line); };
    for (const line of below) say(`FLOOR ${line}`);
    say('');
    say(`${below.length} shipped output(s) are below the row count they must hold; nothing was written.`);
    writeRefusal({
      dir: REGISTRY_DIR,
      mode: 'export-floor',
      command: process.argv.slice(1).map((part) => path.relative(ROOT, part) || part).join(' '),
      lines: printed
    });
    await pool.end();
    await mongo.close();
    process.exit(1);
  }

  let failures = 0;
  /* The catalogue's own write date, stamped beside the data it dates: counts.json publishes it and
     the provider page prints it, so it has to be the day these rows were written rather than the
     day the last harvest ran. Written only when the catalogue itself changed. */
  let catalogueWritten = false;
  for (const [name, text] of built) {
    // nothing is written that the allow-list did not name
    if (Object.prototype.hasOwnProperty.call(NOT_EXPORTED, name)) {
      throw new Error(`[data:export] refusing to write ${name}: it is listed as not exported`);
    }
    if (only && name !== only.slice('--file='.length) && !(name === 'descriptions' && only.includes('descriptions'))) continue;
    /* THE INGEST'S FILE-ONLY FIELDS SURVIVE THE ROUND TRIP, OR THE RUN SAYS WHY IT COULD NOT.
       See FILE_ONLY_FIELDS: the table cannot hold them, two CI passes read them from this file, and a
       write that silently drops them leaves recompute skipping every row it cannot see marked. */
    let body = text;
    if (FILE_ONLY_FIELDS[name]) {
      const onDisk = readIfPresent(path.join(OUT_DIR, name));
      body = carryFileOnlyFields(body, onDisk, name);
      const losses = fileOnlyFieldLosses(name, body, onDisk);
      if (losses.length) {
        failures += 1;
        for (const line of losses) console.error(`FIELD-LOSS ${line}`);
        continue;
      }
    }
    /* A REFUSAL, NOT A DEDUPE. Two rows that agree on title, provider and enrollmentUrl are one
       course, and the rule that folds them lives in backend/lib/catalogue-identity.js - but this
       writer builds its rows from the database, so a row that entered twice upstream would be
       written twice here, and every surface that lists a provider's courses would show the same
       course twice. The seed applies the rule on the way in; this refuses to publish a copy that
       contradicts it, naming the count and the first ids the way the loss guard names rows. A
       silent fold here would hide the upstream writer that is producing them. */
    if (name === 'courses-catalog.json') {
      const rows = JSON.parse(text);
      const groups = duplicateIdentities(Array.isArray(rows) ? rows : (rows.rows || []));
      if (groups.length) {
        const extra = groups.reduce((total, ids) => total + ids.length - 1, 0);
        throw new Error(`[data:export] refusing to write ${name}: ${extra} row(s) in ${groups.length} group(s) share a title, a provider and an enrollmentUrl with another row, so the copy would list one course twice: ${groups.slice(0, 5).map((ids) => ids.join(' = ')).join('; ')}${groups.length > 5 ? `, and ${groups.length - 5} more group(s)` : ''}. The rule that makes them one row is backend/lib/catalogue-identity.js and the seed applies it on the way in, so a duplicate here means something wrote two ids into the database.`);
      }
    }
    for (const mirror of MIRRORS[name] || []) {
      const current = readIfPresent(mirror);
      if (current === body) continue;
      if (check) {
        failures += 1;
        console.error(`DRIFT ${path.relative(ROOT, mirror)}: ${explain(body, current || '', name)}`);
      } else {
        fs.writeFileSync(mirror, body);
        if (name === 'courses-catalog.json') catalogueWritten = true;
        console.log(`wrote ${path.relative(ROOT, mirror)} (${Buffer.byteLength(text)} bytes)`);
      }
    }
    if (name === 'descriptions') {
      fs.mkdirSync(SHARDS_DIR, { recursive: true });
      const existing = fs.existsSync(SHARDS_DIR) ? fs.readdirSync(SHARDS_DIR).filter((f) => f.endsWith('.json')) : [];
      for (const file of existing) {
        if (text.has(file)) continue;
        failures += check ? 1 : 0;
        if (check) console.error(`DRIFT descriptions/${file}: the database has no shard for it`);
        else fs.unlinkSync(path.join(SHARDS_DIR, file));
      }
      let written = 0;
      for (const [file, body] of text) {
        const target = path.join(SHARDS_DIR, file);
        const current = readIfPresent(target);
        if (current === body) continue;
        if (check) {
          failures += 1;
          console.error(`DRIFT descriptions/${file}: ${explain(body, current || '')}`);
        } else {
          fs.writeFileSync(target, body);
          written += 1;
        }
      }
      if (!check) console.log(`descriptions: ${text.size} shard(s), ${written} rewritten`);
      continue;
    }
    const target = path.join(OUT_DIR, name);
    const current = readIfPresent(target);
    if (current === body) {
      if (!check) console.log(`ok ${name} (unchanged)`);
      continue;
    }
    if (check) {
      const why = explain(body, current || '', name);
      /* A rebuild that parses to the same document as the file is not drift, however the bytes
         spell it: the check asks whether the shipped data is what the database holds. It is
         reported, so the difference is on the record, and it does not fail the run. */
      if (/^the same data written differently/.test(why || '') || /^only fields the table does not hold differ/.test(why || '')) {
        console.log(`ok ${name} (${why})`);
        continue;
      }
      failures += 1;
      console.error(`DRIFT ${name}: ${why}`);
    } else {
      /* The catalogue ships in three copies and this is the only one written from the database. The
         other two are the harvest's, and they are written by a different producer on purpose: they
         carry the full description text where this copy carries the card's excerpt. So this write is
         the moment where a copy left behind becomes visible, and it is a dozen steps earlier than the
         count check that would otherwise find it. If a sibling copy would be left holding a course
         this one does not have, or missing one it does, the write is refused and the copy is named.
         The repair belongs in the writer that dropped the row (backend/lib/catalogue-copies.js),
         never in the copy itself. */
      if (name === 'courses-catalog.json' && path.resolve(OUT_DIR) === SHIPPED_DATA) {
        const disagreements = copyDisagreements(JSON.parse(body), { root: ROOT, descriptions: correctionDescriptions() });
        if (disagreements.length) {
          /* THE REFUSAL IS WRITTEN DOWN, NOT ONLY PRINTED. These lines carry the three texts a reader
             needs - what the corrections document states, what the database built and what the copy
             holds - and on 30 December they existed only in a job log nobody could read afterwards:
             the run stopped on one row of 32,645 and the artifact held no reason, so settling it
             meant rebuilding the whole export by hand. The lines go through `say`, the same way the
             floor above writes its own, so the file cannot disagree with the console. */
          const printed = [];
          const say = (line) => { printed.push(line); console.error(line); };
          for (const line of describeDisagreements(disagreements)) say(`[data:export] ${line}`);
          say('');
          say('[data:export] refusing to write frontend/data/courses-catalog.json: the copies of the catalogue'
            + ' disagree, so this write would leave one of them behind. Nothing was written.');
          writeRefusal({
            dir: REGISTRY_DIR,
            mode: 'copies-disagree',
            command: process.argv.slice(1).map((part) => path.relative(ROOT, part) || part).join(' '),
            lines: printed
          });
          await pool.end();
          await mongo.close();
          process.exit(1);
        }
      }
      fs.writeFileSync(target, body);
      console.log(`wrote ${name} (${Buffer.byteLength(text)} bytes)`);
    }
  }

  if (catalogueWritten) {
    const stampPath = path.join(ROOT, 'database', 'registry', 'catalogue-written.json');
    const stamp = { writtenAt: new Date().toISOString(), note: 'when the export last wrote frontend/data/courses-catalog.json; counts.json publishes this day and the provider page prints it as the snapshot date' };
    fs.writeFileSync(stampPath, `${JSON.stringify(stamp, null, 2)}\n`);
    console.log(`wrote ${path.relative(ROOT, stampPath)} (${stamp.writtenAt})`);
  }
  if (!check) {
    console.log(`\n${Object.keys(NOT_EXPORTED).length} file(s) are not written from the database:`);
    for (const [name, reason] of Object.entries(NOT_EXPORTED)) console.log(`  ${name}: ${reason}`);
  }
  await pool.end();
  await mongo.close();
  if (failures) {
    console.error(`\n${failures} file(s) differ from what the database holds. Run: npm run data:export`);
    process.exit(1);
  }
  /* An export that passes leaves no refusal behind, so the file's presence in the failure artifact
     means this run was stopped rather than that one once was. */
  clearRefusal(REGISTRY_DIR);
  if (check) console.log('frontend/data matches the database');
}

module.exports = {
    explain, FLOORS, DESCRIPTIONS_FLOOR, floorFailures, explain, MIRRORS, EXPORTED_FILES: FILES.map((file) => file.name), carryFileOnlyFields, fileOnlyFieldLosses };

if (require.main === module) {
  main().catch(async (err) => {
    console.error('[data:export] failed:', err.message);
    try { await pool.end(); await mongo.close(); } catch (e) { /* closing twice is fine */ }
    process.exit(1);
  });
}
