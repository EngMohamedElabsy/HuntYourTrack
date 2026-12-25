'use strict';
/**
 * Reads the harvested dataset files that ship in frontend/data and turns them
 * into rows shaped exactly like their MySQL tables. The reconciler diffs these
 * rows against what is already in the database, so this module is the one place
 * that says what the dataset claims today.
 */
const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const { slugify, dateOnly } = require('../lib/shapes');

const DATA = env.dataDir;
const REGISTRY = env.registryDir;
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8'));
// the catalogue is the harvest's file, and the harvest writes the registry copy: the reconciler
// has to diff MySQL against that same copy or it never sees the rows the harvest just added
const readHarvested = (file) => JSON.parse(fs.readFileSync(path.join(REGISTRY, file), 'utf8'));

function providerIdFor(map, name) {
  return map.get(`name:${String(name || '').toLowerCase()}`) || null;
}

function buildCourseRows(providerMap) {
  const courses = readHarvested('courses-catalog.json');
  const providerCourses = readJson('provider-courses.json');
  const courseToSlug = new Map();
  for (const [slug, ids] of Object.entries(providerCourses)) {
    if (!Array.isArray(ids)) continue;
    for (const id of ids) courseToSlug.set(id, slug);
  }
  const seen = new Set();
  const rows = [];
  for (const c of courses) {
    let externalId = String(c.id || '').trim();
    if (!externalId) continue;
    if (seen.has(externalId)) {
      let n = 2;
      while (seen.has(`${externalId}--${n}`)) n += 1;
      externalId = `${externalId}--${n}`;
    }
    seen.add(externalId);
    let providerId = providerIdFor(providerMap, c.provider);
    if (!providerId) {
      const slug = courseToSlug.get(externalId) || slugify(c.provider || '');
      providerId = providerMap.get(slug) || null;
    }
    rows.push([
      externalId,
      c.title || 'Untitled course',
      providerId,
      c.provider || 'Unknown provider',
      c.platform || null,
      c.track || null,
      c.faculty || null,
      c.level || null,
      c.duration || null,
      c.isFree ? 1 : 0,
      c.certificate || null,
      c.rating === undefined || c.rating === null ? null : Number(c.rating),
      Number(c.reviewsCount || 0),
      c.language || null,
      c.region || null,
      dateOnly(c.startDate),
      dateOnly(c.endDate),
      Number(c.enrolledCount || 0),
      c.thumbnail || null,
      c.enrollmentUrl || null,
      c.description || null,
      c.verifiedAt ? new Date(c.verifiedAt) : null,
    ]);
  }
  return rows;
}

const COURSE_COLUMNS = ['external_id', 'title', 'provider_id', 'provider_name', 'platform', 'track', 'faculty', 'level', 'duration', 'is_free', 'certificate', 'rating', 'reviews_count', 'language', 'region', 'start_date', 'end_date', 'enrolled_count', 'thumbnail_url', 'enrollment_url', 'description', 'verified_at'];

function buildInternshipRows(providerMap) {
  const items = readJson('opportunities.json');
  const seen = new Set();
  const rows = [];
  for (const o of items) {
    let externalId = String(o.id || '').trim();
    if (!externalId) continue;
    if (seen.has(externalId)) {
      let n = 2;
      while (seen.has(`${externalId}--${n}`)) n += 1;
      externalId = `${externalId}--${n}`;
    }
    seen.add(externalId);
    rows.push([
      externalId,
      o.title || 'Untitled opportunity',
      providerIdFor(providerMap, o.orgName),
      o.orgName || 'Unknown organisation',
      o.orgLogoText || null,
      o.type || 'internship',
      o.discipline || null,
      o.facultyTrack || null,
      o.targetFaculty || null,
      o.desc || null,
      dateOnly(o.deadline),
      o.applyUrl || null,
      o.stipend || null,
      o.term || null,
      o.location || null,
      o.region || null,
      o.language || null,
      dateOnly(o.startDate),
      dateOnly(o.endDate),
      Number(o.applicantsCount || 0),
      o.imageUrl || o.thumbnail || null,
      o.verified ? 1 : 0,
      o.verifiedAt ? new Date(o.verifiedAt) : null,
    ]);
  }
  return rows;
}

const INTERNSHIP_COLUMNS = ['external_id', 'title', 'provider_id', 'org_name', 'org_logo_text', 'type', 'discipline', 'faculty_track', 'target_faculty', 'description', 'deadline', 'apply_url', 'stipend', 'term', 'location', 'region', 'language', 'start_date', 'end_date', 'applicants_count', 'image_url', 'verified', 'verified_at'];

function buildJobRows(providerMap) {
  const { jobExternalId } = require('../lib/job-identity');
  const payload = readJson('jobs-live.json');
  const jobs = payload.jobs || [];
  const seen = new Set();
  const rows = [];
  for (const j of jobs) {
    const externalId = jobExternalId(j);
    if (!externalId || seen.has(externalId)) continue;
    seen.add(externalId);
    rows.push([
      externalId,
      j.title || 'Untitled role',
      j.company || 'Unknown company',
      providerIdFor(providerMap, j.company),
      j.location || null,
      j.country || null,
      j.remote ? 1 : 0,
      j.employment_type || null,
      j.salary_range || null,
      dateOnly(j.posted_date),
      j.description || null,
      j.apply_url || null,
      j.source || null,
      j.landed_url || null,
      j.verification || null,
      /* The two columns JOB_COLUMNS names and this builder did not write: the row came out fifteen
         wide against a seventeen-column list, so every sync run built a statement with two more
         placeholders per row than it had values for, mysql2 left those two `?` in the SQL, and MySQL
         answered "You have an error in your SQL syntax" - the jobs upsert never ran, and the run
         reported that error on the admin sync panel. Same normalisation as the seed
         (backend/seed/seed.js, the jobs insert): the picture as the harvest stamped it, the
         thumbnail as text. */
      j.thumbnail ? String(j.thumbnail) : null,
      j.image ? JSON.stringify(j.image) : null,
    ]);
  }
  return rows;
}

/* The columns a job row is written to and read from. It has to name every column the seed writes,
 * because this list is what the sync moves: `thumbnail` and `image` are stored by the seed
 * (backend/seed/seed.js, the jobs insert) and read back by the export
 * (backend/lib/dataset-shapes.js datasetJob reads row.thumbnail), and leaving them out of this list
 * made a synced row lose its picture - which the export then wrote as nothing, so the shipped file
 * and the table disagreed on 82 rows the night the ingest refreshed them. */
const JOB_COLUMNS = ['external_id', 'title', 'company', 'provider_id', 'location', 'country', 'remote', 'employment_type', 'salary_range', 'posted_date', 'description', 'apply_url', 'source', 'landed_url', 'verification', 'thumbnail', 'image'];

module.exports = {
  readJson,
  buildCourseRows,
  buildInternshipRows,
  buildJobRows,
  COURSE_COLUMNS,
  INTERNSHIP_COLUMNS,
  JOB_COLUMNS,
};
