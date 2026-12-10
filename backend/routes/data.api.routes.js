'use strict';
/**
 * DB-backed mirrors of the frontend's static JSON files.
 *
 * The frontend may read `data/<file>.json` through here instead of off disk, so
 * these payloads must be indistinguishable from the files: same records, same
 * values ("" where the file says "", null where it says null), same row order,
 * same key order, same skill order. lib/dataset-shapes.js holds that contract.
 *
 * Twelve of the eighteen files come from MySQL and MongoDB. Six are build-time
 * artefacts and are served from the shipped copy: provider-coverage (a reference
 * document), providers-registry (a different, larger harvest registry),
 * earth-pins, earth-landmask, constellation and track-ladders (authored content).
 */
const path = require('path');
const express = require('express');
const env = require('../config/env');
const { queryAll } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const files = require('../lib/dataset-files');
const {
  datasetCourse,
  datasetProvider,
  datasetOpportunity,
  datasetJob,
} = require('../lib/dataset-shapes');
const mongo = require('../db/mongo');

const router = express.Router();
const CACHE = 'public, max-age=60';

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

router.get('/data/courses-catalog.json', asyncHandler(async (req, res) => {
  const rows = await queryAll(
    "SELECT c.* FROM courses c WHERE c.visibility = 'visible' ORDER BY c.id"
  );
  const skills = await skillsByOwner('course_skills', 'course_id');
  // the source's own keys (topics, courseNumber, asTaughtIn, license ...), the same map
  // buildCourses in lib/dataset-files.js passes: without it this response dropped five
  // keys the file carries on 3,706 courses, and the export and the API disagreed
  const attributeRows = await queryAll(
    'SELECT course_id, name, value_json FROM course_attributes ORDER BY course_id, position, name'
  );
  const attributes = new Map();
  for (const row of attributeRows) {
    if (!attributes.has(row.course_id)) attributes.set(row.course_id, {});
    // mysql2 hands a JSON column back already parsed
    attributes.get(row.course_id)[row.name] = row.value_json;
  }
  res.set('Cache-Control', CACHE);
  res.json(rows.map((row) => datasetCourse(row, skills.get(row.id) || [], attributes.get(row.id) || {})));
}));

router.get('/data/providers.json', asyncHandler(async (req, res) => {
  // dataset order, not alphabetical: the home page strip shows the first 24
  const rows = await queryAll('SELECT * FROM providers ORDER BY dataset_position, id');
  res.set('Cache-Control', CACHE);
  res.json(rows.map((row) => datasetProvider(row)));
}));

router.get('/data/provider-courses.json', asyncHandler(async (req, res) => {
  // grouped by the provider listing the dataset publishes, not by the course's
  // own provider name: seven listings (cisco, meta-platforms, ...) would be empty
  // the arrays keep the dataset's order inside a listing, and the listings keep the
  // order in which each one's first course appears in the catalogue
  const rows = await queryAll(
    'SELECT listing_slug, external_id, id FROM courses WHERE listing_slug IS NOT NULL ORDER BY listing_slug, listing_position, id'
  );
  const groups = new Map();
  const firstId = new Map();
  for (const row of rows) {
    if (!groups.has(row.listing_slug)) {
      groups.set(row.listing_slug, []);
      firstId.set(row.listing_slug, Number(row.id));
    } else if (Number(row.id) < firstId.get(row.listing_slug)) {
      // "first appearance" is the lowest catalogue id, not the lowest listing
      // position: the scan is ordered by listing_slug, so the first row seen for a
      // slug is not necessarily the course that introduced it to the catalogue
      firstId.set(row.listing_slug, Number(row.id));
    }
    groups.get(row.listing_slug).push(row.external_id);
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
  res.set('Cache-Control', CACHE);
  res.json(payload);
}));

router.get('/data/opportunities.json', asyncHandler(async (req, res) => {
  const rows = await queryAll('SELECT * FROM internships ORDER BY id');
  const skills = await skillsByOwner('internship_skills', 'internship_id');
  res.set('Cache-Control', CACHE);
  res.json(rows.map((row) => datasetOpportunity(row, skills.get(row.id) || [])));
}));

router.get('/data/jobs-live.json', asyncHandler(async (req, res) => {
  const rows = await queryAll('SELECT * FROM jobs ORDER BY id');
  const skills = await skillsByOwner('job_skills', 'job_id');
  const meta = await datasetMeta();
  res.set('Cache-Control', CACHE);
  res.json({
    meta: meta.jobsMeta || {},
    jobs: rows.map((row) => datasetJob(row, skills.get(row.id) || [])),
  });
}));

router.get('/data/tracks-hierarchy.json', asyncHandler(async (req, res) => {
  const doc = await mongo.collections().taxonomies.findOne({ _id: 'tracks-hierarchy' });
  if (!doc) throw new ApiError(404, 'Taxonomy not seeded. Run: npm run seed');
  res.set('Cache-Control', CACHE);
  res.json(doc.data);
}));

router.get('/data/provider-logos.json', asyncHandler(async (req, res) => {
  const doc = await mongo.collections().taxonomies.findOne({ _id: 'provider-logos' });
  if (!doc) throw new ApiError(404, 'Logo manifest not seeded. Run: npm run seed');
  res.set('Cache-Control', CACHE);
  res.json(doc.data);
}));

router.get('/data/courses-arabic.json', asyncHandler(async (req, res) => {
  // natural order: the seed inserts them in the file's order
  const docs = await mongo.collections().localizations.find({}).toArray();
  res.set('Cache-Control', CACHE);
  res.json(docs.map((d) => {
    const row = {
      id: d.courseId,
      title: d.title,
      provider: d.provider,
      platform: d.platform,
      language: d.lang,
      compact: d.compact,
      enrollmentUrl: d.enrollmentUrl,
      source: d.source,
      verifiedAt: d.verifiedAt,
    };
    // 1,454 of the 1,757 editions publish a thumbnail and 303 publish no such key,
    // so the field is written only where the record has it
    if (d.thumbnail !== undefined && d.thumbnail !== null) row.thumbnail = d.thumbnail;
    return row;
  }));
}));

/* ------------------------------------------------------------------ derived
 * Four of the eighteen files are computed from the catalogue rather than stored:
 * the same rules the frontend's own build scripts use, run against the database.
 */

router.get('/data/counts.json', asyncHandler(async (req, res) => {
  // The same derivation the export writes to frontend/data/counts.json, run against the same
  // builders: one implementation for both callers, so the file on disk and this response cannot
  // quote two different authors for one figure.
  const counts = await files.buildCounts();
  res.set('Cache-Control', CACHE);
  res.json(counts);
}));

router.get('/data/skill-courses.json', asyncHandler(async (req, res) => {
  // The same builder `npm run data:export` writes the file with, run against the same
  // table, exactly as counts.json above: one implementation for both callers, so the
  // file on disk and this response cannot quote two different answers for one skill.
  // This route used to recompute its own list from courses and course_skills, which is
  // a third implementation and disagreed with the builder on the skill vocabulary.
  res.set('Cache-Control', CACHE);
  res.json(await files.buildSkillCourses());
}));

router.get('/data/country-courses.json', asyncHandler(async (req, res) => {
  // courses per region as the dataset publishes it: "USA" is folded into
  // "United States", empty regions and "Global" are left out, and the key order is
  // the order each region first appears in the catalogue
  const rows = await queryAll('SELECT region FROM courses ORDER BY id');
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
  res.set('Cache-Control', CACHE);
  res.json(out);
}));

router.get('/data/providers-first.json', asyncHandler(async (req, res) => {
  // the strip on the home page: the first 24 providers of the directory, in order
  const rows = await queryAll('SELECT * FROM providers ORDER BY dataset_position, id LIMIT 24');
  res.set('Cache-Control', CACHE);
  res.json(rows.map((row) => datasetProvider(row)));
}));

/* ------------------------------------------------- build-time artefacts only
 * These six cannot come from the tables: two are documents that describe the
 * harvest, four are authored content or geometry. They are served as shipped.
 */
const STATIC = [
  'provider-coverage.json',
  'providers-registry.json',
  'earth-pins.json',
  'earth-landmask.json',
  'constellation.json',
  'track-ladders.json',
];

for (const file of STATIC) {
  router.get(`/data/${file}`, (req, res, next) => {
    res.set('Cache-Control', 'public, max-age=300');
    res.sendFile(path.join(env.dataDir, file), (err) => (err ? next(err) : undefined));
  });
}

module.exports = router;
