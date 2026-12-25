'use strict';
const { placeholderReason } = require('./placeholder-descriptions');
/**
 * The shipped data files, built from the database.
 *
 * Every function here returns exactly what frontend/data/<file> holds: same
 * records, same values ("" where the file says "", null where it says null),
 * same row order, same key order, same skill order. lib/dataset-shapes.js owns
 * that record shape; this file owns which rows go in which file.
 *
 * Two callers use it and they must never disagree:
 *   - backend/routes/data.api.routes.js serves the same payloads over HTTP, so a
 *     page can read /api/v1/data/<file> instead of the static copy
 *   - scripts/export/frontend-data.js writes the static copy itself, so the
 *     files in the repository are a projection of the database and not an input
 *     anyone edits by hand
 *
 * The files that are authored content or geometry rather than data (the world
 * outlines, the earth pins, the strip marks, the track ladders, the harvest
 * registry, the coverage reference, the manual postings queue) are not built
 * here: they have no table behind them, and scripts/export/frontend-data.js
 * lists them with the reason they are left alone.
 */
const fs = require('fs');
const path = require('path');
const { queryAll, one } = require('../db/mysql');
const mongo = require('../db/mongo');
const {
  datasetCourse,
  datasetProvider,
  datasetOpportunity,
  datasetJob,
} = require('./dataset-shapes');
const { providerSkillsByCourse } = require('./provider-skills');
const { countsFromFiles, jobsGeneratedFrom } = require('./counts-from-files');
const { shippedDescription } = require('./description-minimum');

/** course_id / internship_id / job_id -> [skill, ...] in the dataset's order */
async function skillsByOwner(table, column) {
  const rows = await queryAll(`SELECT ${column} AS id, skill FROM ${table} ORDER BY ${column}, position, skill`);
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.id)) map.set(row.id, []);
    map.get(row.id).push(row.skill);
  }
  return map;
}

async function datasetMeta() {
  const doc = await mongo.collections().taxonomies.findOne({ _id: 'dataset-meta' });
  return doc || { generated: null, jobsMeta: null };
}

const root = path.join(__dirname, '..', '..');

/**
 * The date the catalogue was last written.
 *
 * `generated` used to come from the `dataset-meta` document, and the seed fills that document from
 * counts.json itself: the export read back the date it had written the run before. The field could
 * not advance on its own, so it still said 8 December while the catalogue had been rebuilt on the
 * 11th, and the courses page, which preferred the jobs date, printed 11 December for a catalogue
 * that had no date of its own. A field fed from its own output is not a measurement.
 *
 * The catalogue's producer records when it wrote the rows: the ingestion run's report names the
 * export that published them, and that report is committed beside the data it describes. So the
 * date is read from there. dataset-meta stays as the fallback for a tree that carries no report,
 * which is the only case where nothing better is available.
 */
function catalogueWriteDate() {
  /* The stamp the export writes when it writes the catalogue: the day the rows on disk were
     written, which is the only date the page may print beside "the catalogue is a snapshot as of".
     It was read from the ingestion run's report instead, and that report records the harvest, not
     the catalogue: on 21 December the catalogue was rewritten from 10,121 rows to 34,454 and every
     provider page still said the snapshot was 15 December, because the harvest had not run since. */
  try {
    const stamp = JSON.parse(fs.readFileSync(path.join(root, 'database/registry/catalogue-written.json'), 'utf-8'));
    const written = stamp && stamp.writtenAt ? String(stamp.writtenAt).slice(0, 10) : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(written)) return written;
  } catch (err) {
    // a tree that predates the stamp: fall through to the report below
  }
  try {
    const report = JSON.parse(fs.readFileSync(path.join(root, 'database/registry/ingestion-run-report.json'), 'utf-8'));
    const at = report && report.generatedAt ? String(report.generatedAt).slice(0, 10) : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(at)) return at;
  } catch (err) {
    // a tree without the report: fall through to the document, and say nothing about it
  }
  return '';
}

/* ------------------------------------------------------------------ entity files */

async function buildCourses() {
  const rows = await queryAll("SELECT c.* FROM courses c WHERE c.visibility = 'visible' ORDER BY c.id");
  const skills = await skillsByOwner('course_skills', 'course_id');
  // the source's own keys (topics, courseNumber, license ...): 21,167 of them over
  // 3,706 courses, kept per course in the order the record lists them
  const attributeRows = await queryAll('SELECT course_id, name, value_json FROM course_attributes ORDER BY course_id, position, name');
  const attributes = new Map();
  for (const row of attributeRows) {
    if (!attributes.has(row.course_id)) attributes.set(row.course_id, {});
    // mysql2 hands a JSON column back already parsed
    attributes.get(row.course_id)[row.name] = row.value_json;
  }
  /* The provider's own skills, read off its course page by the enrichment and kept in
     database/registry/page-reads/courses.json (backend/lib/provider-skills.js says why the merge is
     here rather than only in the writer that has no database behind it). Keyed by the id the
     catalogue publishes, which is what the page reader was given. */
  const providerFacts = providerSkillsByCourse();
  return rows.map((row) => datasetCourse(
    row,
    skills.get(row.id) || [],
    attributes.get(row.id) || {},
    providerFacts.get(String(row.dataset_id || row.external_id)) || null,
  ));
}

/**
 * The detail text behind a card excerpt.
 *
 * The catalogue ships a 300 character excerpt per course and the full text in a
 * shard named after a hash of the course id, so a detail page fetches one small
 * file instead of the whole catalogue. Both come from the database now: the
 * excerpt from courses.description, the full text from courses.description_full.
 * A course whose excerpt does not end in an ellipsis has no shard entry.
 */
function shardNameOf(id) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i) & 0xffff;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `0${(hash % 256).toString(16)}`.slice(-2);
}

async function buildCourseDescriptionShards() {
  const rows = await queryAll(
    "SELECT external_id, dataset_id, description, description_full, description_source FROM courses WHERE visibility = 'visible' ORDER BY dataset_position, id"
  );
  const shards = new Map();
  for (const row of rows) {
    const excerpt = row.description === null || row.description === undefined ? '' : String(row.description);
    if (!excerpt.endsWith('\u2026')) continue;
    /* A ROW WHOSE DESCRIPTION IS A PROVIDER'S FORM SHIPS NO FULL TEXT EITHER. The excerpt the card
       prints is blanked by shippedDescription, but this shard carries description_full, which is what
       the details page prints, and it read the column directly: on 25 December course-madura-state-
       polytechnic-5cec0a kept its 2,287 characters of "Lorem Ipsum is simply dummy text..." here while
       the catalogue row for it went empty, so the placeholder moved from the card to the page instead
       of leaving. One rule, asked here too. */
    if (placeholderReason(row.description)) continue;
    // the shard is keyed by the id the catalogue publishes, which is the id the
    // detail page asks for (duplicates overwrite, exactly as the harvest wrote them)
    const publishedId = row.dataset_id || row.external_id;
    const name = shardNameOf(String(publishedId));
    if (!shards.has(name)) shards.set(name, {});
    shards.get(name)[publishedId] = String(row.description_full === null || row.description_full === undefined ? '' : row.description_full);
  }
  return shards;
}

/**
 * The card index: one row per course with only the fields a card draws, so the first
 * card on the home page does not wait for the full catalogue to arrive and parse.
 * The excerpt is in it. It used to be left out on the reasoning that a card reads its
 * description from the description shards, but nothing on a card ever fetched a shard:
 * the shards are one file per id and only the details page asks for one. So on the
 * database path every card arrived with no description at all, and the back of a card -
 * which prints the record's own prose - came out empty, while the same record read from
 * the shipped files had its excerpt. Measured on "Introduction to Cybersecurity"
 * (course-sec-02): full mode drew a back with two facts and no prose, static mode drew
 * the description. The excerpt is one column already on the same row, so carrying it
 * costs the index one string per course and saves every card from a blank back.
 */
async function buildCardIndex() {
  const rows = await queryAll(
    `SELECT id, dataset_id, external_id, title, provider_name, platform, track, faculty, level,
            duration, is_free, certificate, rating, reviews_count, language, region, thumbnail_url,
            enrollment_url, verified_at, description_source, description
       FROM courses WHERE visibility = 'visible' ORDER BY dataset_position, id`
  );
  const skills = await skillsByOwner('course_skills', 'course_id');
  return rows.map((row) => {
    const card = { id: row.dataset_id || row.external_id, title: row.title, provider: row.provider_name };
    const put = (key, value) => {
      if (value !== null && value !== undefined && value !== '') card[key] = value;
    };
    put('platform', row.platform);
    put('track', row.track);
    put('faculty', row.faculty);
    put('level', row.level);
    put('duration', row.duration);
    if (row.is_free !== null && row.is_free !== undefined) card.isFree = Boolean(Number(row.is_free));
    put('certificate', row.certificate);
    if (row.rating !== null && row.rating !== undefined) card.rating = Number(row.rating);
    if (row.reviews_count !== null && row.reviews_count !== undefined) card.reviewsCount = Number(row.reviews_count);
    put('language', row.language);
    put('region', row.region);
    const skill = skills.get(row.id);
    if (skill && skill.length) card.skills = skill;
    put('thumbnail', row.thumbnail_url);
    put('enrollmentUrl', row.enrollment_url);
    put('verifiedAt', row.verified_at ? String(row.verified_at).slice(0, 10) : null);
    put('descriptionSource', row.description_source);
    /* the excerpt the card draws, and the prose its back prints - and never a stub: the harvest
       blanks one as it writes the registry copies, and the export is the other producer, so it asks
       the same function rather than shipping text the guard will reject. */
    put('description', shippedDescription({ description: row.description, descriptionSource: row.description_source }));
    return card;
  });
}

async function buildProviders() {
  const rows = await queryAll('SELECT * FROM providers ORDER BY dataset_position, id');
  return rows.map((row) => datasetProvider(row));
}

async function buildProvidersFirst() {
  const rows = await queryAll('SELECT * FROM providers ORDER BY dataset_position, id LIMIT 24');
  return rows.map((row) => datasetProvider(row));
}

async function buildProviderCourses() {
  // a listing is its own relation: 244 courses sit in two of them, and the id a
  // listing publishes repeats, so the entry is (slug, position, published id)
  const rows = await queryAll(
    'SELECT listing_slug, position, published_id FROM course_listings ORDER BY listing_slug, position'
  );
  const groups = new Map();
  const firstId = new Map();
  for (const row of rows) {
    if (!groups.has(row.listing_slug)) {
      groups.set(row.listing_slug, []);
      firstId.set(row.listing_slug, Number(row.position));
    } else if (Number(row.position) < firstId.get(row.listing_slug)) {
      firstId.set(row.listing_slug, Number(row.position));
    }
    groups.get(row.listing_slug).push(row.published_id);
  }
  const orderDoc = await mongo.collections().taxonomies.findOne({ _id: 'provider-course-order' });
  const stored = orderDoc && Array.isArray(orderDoc.order) ? orderDoc.order : [];
  const payload = {};
  for (const slug of stored) {
    if (groups.has(slug)) payload[slug] = groups.get(slug);
  }
  for (const slug of [...groups.keys()].sort((a, b) => firstId.get(a) - firstId.get(b))) {
    if (!(slug in payload)) payload[slug] = groups.get(slug);
  }
  return payload;
}

async function buildOpportunities() {
  /* The same rule the courses export keeps: a row an administrator took out of the catalogue is not
     in the file the site ships. Without it the export would put a retired posting back on the site
     at the next rebuild. */
  const rows = await queryAll("SELECT * FROM internships WHERE visibility = 'visible' ORDER BY dataset_position, id");
  const skills = await skillsByOwner('internship_skills', 'internship_id');
  return rows.map((row) => datasetOpportunity(row, skills.get(row.id) || []));
}

async function buildJobs() {
  // The export reproduces the input file's order, not the table's. The seed upserts on
  // external_id, so a row keeps its id forever and a new row takes a new one: id order is
  // first-seen order, and after a reseed over an existing database it no longer matches the
  // file the rows came from. dataset_position is the position in that file, so it is what the
  // shipped document is written in.
  const rows = await queryAll("SELECT * FROM jobs WHERE visibility = 'visible' ORDER BY dataset_position, id");
  const skills = await skillsByOwner('job_skills', 'job_id');
  const meta = await datasetMeta();
  return {
    meta: meta.jobsMeta || {},
    jobs: rows.map((row) => datasetJob(row, skills.get(row.id) || [])),
  };
}

async function buildArabicCourses() {
  const rows = await queryAll('SELECT * FROM arabic_courses ORDER BY dataset_position, id');
  return rows.map((row) => {
    const out = {
      id: row.external_id,
      title: row.title,
      provider: row.provider,
      platform: row.platform,
      language: row.language,
      compact: Boolean(row.compact),
      enrollmentUrl: row.enrollment_url,
      source: row.source,
    };
    if (row.verified_at_text !== null && row.verified_at_text !== undefined) out.verifiedAt = row.verified_at_text;
    if (row.thumbnail !== null && row.thumbnail !== undefined) out.thumbnail = row.thumbnail;
    return out;
  });
}

async function buildTracksHierarchy() {
  const doc = await mongo.collections().taxonomies.findOne({ _id: 'tracks-hierarchy' });
  return doc ? doc.data : null;
}

async function buildProviderLogos() {
  const doc = await mongo.collections().taxonomies.findOne({ _id: 'provider-logos' });
  return doc ? doc.data : null;
}

/* ------------------------------------------------------------------ derived files */

/**
 * counts.json, from the files it describes.
 *
 * Every figure below is a length or a distinct count of a payload the same run writes to disk:
 * courses-catalog, providers, provider-courses, opportunities, courses-arabic, provider-logos and
 * jobs-live. Asking the database for the same number a second time gives one figure two authors:
 * an alias merge, a filter or an order added to a file builder and not to its counter ships a page
 * whose count line and whose lead describe different registries, which is how 5,304 and 5,277 were
 * both true at once.
 *
 * The export passes the payloads it has already built, so nothing is queried twice. The API route
 * calls it with none and this builds them, so both callers quote the same author. The arithmetic
 * itself lives in counts-from-files.js, which the shipped-file guard also calls, so the file and
 * the check on it cannot be two opinions.
 */
/** the rows an admin added by hand, which the pages draw beside the collected files */
function manualPostings() {
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'data', 'manual-postings.json'), 'utf8'));
    return Array.isArray(doc) ? doc : (Array.isArray(doc && doc.rows) ? doc.rows : []);
  } catch (err) {
    return [];
  }
}

async function buildCounts(built) {
  const payload = (name, build) => (built && built.has(name) ? Promise.resolve(built.get(name)) : build());
  const courses = (await payload('courses-catalog.json', buildCourses)) || [];
  const providers = (await payload('providers.json', buildProviders)) || [];
  const listings = (await payload('provider-courses.json', buildProviderCourses)) || {};
  const opportunities = (await payload('opportunities.json', buildOpportunities)) || [];
  const arabic = (await payload('courses-arabic.json', buildArabicCourses)) || [];
  const logos = (await payload('provider-logos.json', buildProviderLogos)) || {};
  const jobsFile = (await payload('jobs-live.json', buildJobs)) || { meta: {}, jobs: [] };
  const meta = await datasetMeta();

  return {
    generated: catalogueWriteDate() || meta.generated || '',
    ...countsFromFiles({ courses, providers, listings, opportunities, arabic, logos, jobsFile, manual: manualPostings() }),
    jobsGenerated: jobsGeneratedFrom(jobsFile.meta, meta),
  };
}

/**
 * home.json: everything the front door draws, in one file.
 *
 * index.html used to hydrate the whole catalogue - 10,063 rows, 11.4 MB - for two things: the nine
 * cards in the course row, and the per-track tallies printed on the seven radar chips. Nothing else
 * on that page reads a course row. This file carries exactly those two answers: the sixty rows a
 * home row can draw, and a count per track, which is a few dozen numbers.
 *
 * It is written by the export from the same builder as the catalogue, so the slice cannot drift
 * from the file it was cut from, and a harvest that adds courses changes both in one run. The name
 * is home.json rather than a slice of the catalogue because there must not be two payload files:
 * anything else the front door needs later (the globe's pins, the logo strip) joins this file
 * instead of adding a second one.
 */
const HOME_COURSE_SLICE = 60;

async function buildHomeFile() {
  const courses = await buildCourses();
  const trackCounts = {};
  for (const course of courses) {
    if (course && course.track) trackCounts[course.track] = (trackCounts[course.track] || 0) + 1;
  }
  return { courses: courses.slice(0, HOME_COURSE_SLICE), trackCounts };
}

async function buildSkillCourses() {
  // read straight from skill_index: the list and its published values were imported
  // once (015_skill_index.sql) and the file is now written from them, not the reverse
  const rows = await queryAll(
    'SELECT skill, published_id, title, provider, url, is_free, rating, courses_count FROM skill_index ORDER BY position'
  );
  const skills = {};
  for (const row of rows) {
    skills[row.skill] = {
      id: row.published_id,
      title: row.title,
      provider: row.provider,
      url: row.url,
      free: row.is_free === null ? null : Boolean(Number(row.is_free)),
      rating: row.rating === null ? null : Number(row.rating),
      courses: Number(row.courses_count) || 0,
    };
  }
  const meta = await datasetMeta();
  return { generated: catalogueWriteDate() || meta.generated || '', skills };
}

/**
 * The region vocabulary lives in backend/lib/region-vocabulary.js.
 *
 * Two modules ask it: this one, which decides what country-courses.json may hold, and
 * backend/lib/catalogue-identity.js, whose fold may not delete the only row that names a country.
 * It sits in its own file so the second can ask it without loading this one, which opens a
 * database connection.
 */
const { worldRegions, isWorldRegion, isCountryLabel } = require('./region-vocabulary');


/**
 * The country buckets, counted from any list of rows that carry a region.
 *
 * The DB's courses table and the shipped catalogue answer the same question, and they are counted by
 * this one function so they cannot answer it differently. That is the fix for 23 December: the
 * catalogue was restored by hand twice (0bb461d9, 4af0857a) and the files derived from the database
 * fell 102 rows behind, because the only thing that could rebuild them was an export with a MySQL
 * connection. scripts/ci/rebuild-country-files.js reads the catalogue and calls this.
 */
/**
 * Every row that names a place, in exactly one of the two files.
 *
 * country-courses.json holds the rows a country names; region-courses.json holds the rows that name a
 * region of the world instead. The split is one decision per row, made here and nowhere else, because
 * two builders deciding it separately is how the same row ends up in both files: on 25 December the
 * provider join added Hong Kong (26 rows) and Türkiye (9) to the country file while
 * region-courses.json still held the same 35 rows, and the invariant "the country file plus the region
 * file is every row that names a place" read 18,094 against 18,059.
 *
 * The order is what makes it a split rather than two counts:
 *   1. a row whose own region is a country belongs to that country;
 *   2. a row whose provider states a country no row names belongs to that country - the join rescues a
 *      key that would otherwise leave with the fetch (Uruguay on 25 December), and the row leaves the
 *      region file with it, so nothing is counted twice;
 *   3. everything else that names a region of the world belongs to the region file.
 */
function placeSplit(rows, providerCountries = new Map()) {
  const alias = { USA: 'United States', US: 'United States', 'United States of America': 'United States', 'U.S.': 'United States' };
  const countryOf = (row) => {
    const raw = row && row.region !== null && row.region !== undefined ? String(row.region) : '';
    return alias[raw] || raw;
  };
  const countries = new Map();
  const claimed = [];
  for (const row of rows) {
    const country = countryOf(row);
    if (!isCountryLabel(country)) { claimed.push(row); continue; }
    countries.set(country, (countries.get(country) || 0) + 1);
  }
  /* WHICH COUNTRIES THE JOIN RESCUES IS DECIDED BEFORE ANY ROW IS COUNTED. Asking "is this country
     already a key" row by row adds exactly one row per rescued country - the first row puts the key
     there and every later row of the same country falls through to the region file - which is a
     country key with one course under it while its other courses sit in the region file. */
  const rescued = new Set();
  for (const row of claimed) {
    const stated = providerCountries.get(String((row && (row.provider || row.provider_name)) || '').trim());
    if (stated && isCountryLabel(stated) && !countries.has(stated)) rescued.add(stated);
  }
  const regions = new Map();
  for (const row of claimed) {
    const stated = providerCountries.get(String((row && (row.provider || row.provider_name)) || '').trim());
    if (stated && rescued.has(stated)) {
      countries.set(stated, (countries.get(stated) || 0) + 1);
      continue;
    }
    const raw = row && row.region !== null && row.region !== undefined ? String(row.region).trim() : '';
    if (!isWorldRegion(raw)) continue;
    regions.set(raw, (regions.get(raw) || 0) + 1);
  }
  return { countries, regions };
}

function countryCoursesFrom(rows, providerCountries = new Map()) {
  return biggestFirst(placeSplit(rows, providerCountries).countries);
}

/** the counts biggest first, ties in the order they first appear */
function biggestFirst(counts) {
  const firstSeen = new Map([...counts.keys()].map((key, index) => [key, index]));
  const out = {};
  for (const key of [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || firstSeen.get(a) - firstSeen.get(b))) {
    out[key] = counts.get(key);
  }
  return out;
}

async function buildCountryCourses() {
  const rows = await queryAll('SELECT region, provider_name FROM courses ORDER BY dataset_position, id');
  return countryCoursesFrom(rows, await providerCountriesFromDatabase());
}

/**
 * The same count, for the rows that name a region of the world instead of a country.
 *
 * Written beside country-courses.json rather than folded into it, because a block titled "courses
 * by country" may not contain a region. These rows are 928 of the catalogue's 10,066 on 12 December
 * 2026; they have no country, and a surface that wants them can say so.
 */
/** The same count, from the same rows: see countryCoursesFrom for why this is a function of rows. */
function regionCoursesFrom(rows, providerCountries = new Map()) {
  return biggestFirst(placeSplit(rows, providerCountries).regions);
}

/** the provider join, from the database rather than from the file the export is about to write */
async function providerCountriesFromDatabase() {
  const rows = await queryAll('SELECT name, country FROM providers');
  const stated = new Map();
  for (const row of rows) {
    const name = String((row && row.name) || '').trim();
    const country = String((row && row.country) || '').trim();
    if (name && country) stated.set(name, country);
  }
  return stated;
}

async function buildRegionCourses() {
  const rows = await queryAll('SELECT region, provider_name FROM courses ORDER BY dataset_position, id');
  return regionCoursesFrom(rows, await providerCountriesFromDatabase());
}

module.exports = {
  skillsByOwner,
  datasetMeta,
  shardNameOf,
  buildCourses,
  buildHomeFile,
  buildCardIndex,
  buildCourseDescriptionShards,
  buildProviders,
  buildProvidersFirst,
  buildProviderCourses,
  buildOpportunities,
  buildJobs,
  buildArabicCourses,
  buildTracksHierarchy,
  buildProviderLogos,
  buildCounts,
  buildSkillCourses,
  buildCountryCourses,
  buildRegionCourses,
  countryCoursesFrom,
  regionCoursesFrom,
  placeSplit,
  isCountryLabel,
  isWorldRegion,
  worldRegions,
};
