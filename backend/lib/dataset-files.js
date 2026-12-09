'use strict';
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
const { queryAll, one } = require('../db/mysql');
const mongo = require('../db/mongo');
const {
  datasetCourse,
  datasetProvider,
  datasetOpportunity,
  datasetJob,
} = require('./dataset-shapes');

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

/* ------------------------------------------------------------------ entity files */

async function buildCourses() {
  const rows = await queryAll("SELECT c.* FROM courses c WHERE c.visibility = 'visible' ORDER BY c.id");
  const skills = await skillsByOwner('course_skills', 'course_id');
  // the source's own keys (topics, courseNumber, license ...): 21,167 of them over
  // 4,942 courses, kept per course in the order the record lists them
  const attributeRows = await queryAll('SELECT course_id, name, value_json FROM course_attributes ORDER BY course_id, position, name');
  const attributes = new Map();
  for (const row of attributeRows) {
    if (!attributes.has(row.course_id)) attributes.set(row.course_id, {});
    // mysql2 hands a JSON column back already parsed
    attributes.get(row.course_id)[row.name] = row.value_json;
  }
  return rows.map((row) => datasetCourse(row, skills.get(row.id) || [], attributes.get(row.id) || {}));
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
    "SELECT external_id, dataset_id, description, description_full FROM courses WHERE visibility = 'visible' ORDER BY dataset_position, id"
  );
  const shards = new Map();
  for (const row of rows) {
    const excerpt = row.description === null || row.description === undefined ? '' : String(row.description);
    if (!excerpt.endsWith('\u2026')) continue;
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
 * Descriptions are not in it: a card reads the excerpt from the description shards,
 * which are already one file per id, and the full catalogue loads only for the views
 * that need every key (details, search over descriptions, the galaxy).
 */
async function buildCardIndex() {
  const rows = await queryAll(
    `SELECT id, dataset_id, external_id, title, provider_name, platform, track, faculty, level,
            duration, is_free, certificate, rating, reviews_count, language, region, thumbnail_url,
            enrollment_url, verified_at, description_source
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
  const rows = await queryAll('SELECT * FROM internships ORDER BY dataset_position, id');
  const skills = await skillsByOwner('internship_skills', 'internship_id');
  return rows.map((row) => datasetOpportunity(row, skills.get(row.id) || []));
}

async function buildJobs() {
  // The export reproduces the input file's order, not the table's. The seed upserts on
  // external_id, so a row keeps its id forever and a new row takes a new one: id order is
  // first-seen order, and after a reseed over an existing database it no longer matches the
  // file the rows came from. dataset_position is the position in that file, so it is what the
  // shipped document is written in.
  const rows = await queryAll('SELECT * FROM jobs ORDER BY dataset_position, id');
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

async function buildCounts() {
  // The provider figure is the length of the list buildProviders writes, not a second count of
  // the same table. Two queries over one table are two authors: an alias merge, a filter or an
  // order added to the file builder and not to the counter ships a page whose count line and
  // whose lead describe different registries. This reads the list, so the number follows it.
  const providerRows = await buildProviders();
  const totals = await one(`SELECT
      (SELECT COUNT(*) FROM courses)     AS courses,
      (SELECT COUNT(*) FROM internships) AS internships,
      (SELECT COUNT(DISTINCT listing_slug) FROM courses WHERE listing_slug IS NOT NULL AND listing_slug <> '') AS providersWithCourses,
      (SELECT COUNT(DISTINCT track) FROM courses WHERE track IS NOT NULL AND track <> '')                        AS trackFamilies,
      (SELECT COUNT(*) FROM providers WHERE country IS NOT NULL AND country <> '')                              AS providersWithCountry,
      (SELECT COUNT(DISTINCT LOWER(country)) FROM providers
        WHERE country IS NOT NULL AND country <> '' AND LOWER(country) NOT IN ('other', 'not recorded'))         AS countries`);
  const localisations = Number(await one('SELECT COUNT(*) AS c FROM arabic_courses').then((r) => r.c));
  const logos = await mongo.collections().taxonomies.findOne({ _id: 'provider-logos' });
  const meta = await datasetMeta();

  // jobs are counted on distinct postings (the dataset holds 516 harvest rows and
  // 4 of them repeat a posting URL), exactly as tools/build-counts.js does
  const jobRows = await queryAll('SELECT title, apply_url, verification, country FROM jobs ORDER BY dataset_position, id');
  const distinct = new Map();
  for (const job of jobRows) {
    const key = String(job.apply_url || job.title || '').trim();
    if (key && !distinct.has(key)) distinct.set(key, job);
  }
  const postings = [...distinct.values()];
  const pageLoaded = (job) => String(job.verification || '').includes('page loaded');
  const feedOnly = (job) => !pageLoaded(job) && String(job.verification || '').toLowerCase().includes('feed');
  // postings per country over the same deduplicated set, in the order each country
  // first appears; a posting with no country is the "Remote / global" bucket
  const byCountry = new Map();
  for (const job of postings) {
    const raw = job.country === null || job.country === undefined ? '' : String(job.country).trim();
    const key = raw || 'Remote / global';
    byCountry.set(key, (byCountry.get(key) || 0) + 1);
  }

  // guided projects: the source labels them with their own `type` key
  const guided = await one("SELECT COUNT(*) AS c FROM course_attributes WHERE name = 'type' AND JSON_UNQUOTE(value_json) = 'Guided Project'");
  return {
    generated: meta.generated || '',
    courses: Number(totals.courses),
    guidedProjects: Number(guided.c),
    localisations,
    coursesWithLocalisations: Number(totals.courses) + localisations,
    providers: providerRows.length,
    providersWithCourses: Number(totals.providersWithCourses),
    trackFamilies: Number(totals.trackFamilies),
    internships: Number(totals.internships),
    logos: logos && logos.data && logos.data.byName ? Object.keys(logos.data.byName).length : 0,
    countries: Number(totals.countries),
    providersWithCountry: Number(totals.providersWithCountry),
    jobs: postings.length,
    jobsPageChecked: postings.filter(pageLoaded).length,
    jobsAtsFeed: postings.filter(feedOnly).length,
    jobsByCountry: Object.fromEntries(byCountry),
    dataGenerated: (meta.jobsMeta && meta.jobsMeta.generated) || '',
  };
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
  return { generated: meta.generated || '', skills };
}

async function buildCountryCourses() {
  // courses per region as the dataset publishes it: "USA" is folded into
  // "United States", empty regions and "Global" are left out, and the key order is
  // the order each region first appears in the catalogue
  const rows = await queryAll('SELECT region FROM courses ORDER BY dataset_position, id');
  const alias = { USA: 'United States', US: 'United States', 'United States of America': 'United States', 'U.S.': 'United States' };
  const counts = new Map();
  for (const row of rows) {
    const raw = row.region === null || row.region === undefined ? '' : String(row.region);
    const country = alias[raw] || raw;
    if (!country || country === 'Global') continue;
    counts.set(country, (counts.get(country) || 0) + 1);
  }
  // the dataset lists the biggest first, ties in the order they first appear
  const firstSeen = new Map([...counts.keys()].map((key, index) => [key, index]));
  const out = {};
  for (const key of [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || firstSeen.get(a) - firstSeen.get(b))) {
    out[key] = counts.get(key);
  }
  return out;
}

module.exports = {
  skillsByOwner,
  datasetMeta,
  shardNameOf,
  buildCourses,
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
};
