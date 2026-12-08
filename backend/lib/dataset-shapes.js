'use strict';
/**
 * The shipped dataset's own record shape.
 *
 * GET /api/v1/data/<file> has to answer with what frontend/data/<file> holds, so
 * the site can read either one. That means more than the same field names:
 *
 *   - an absent text value is "" in the dataset, not null (and null where the
 *     dataset itself says null: website, logo_url, rating, isFree, site_reachable)
 *   - timestamps are ISO strings with milliseconds ("2026-12-07T14:47:10.445Z")
 *   - skills keep the order the dataset lists them in
 *   - a record's keys appear in the order that record had in the file, which is
 *     not the same for every harvest pass (stored in field_order at seed time)
 *   - optional keys (_vcode, track, localFallbackThumbnail, coverage_source)
 *     appear only on the records that carry them
 *
 * Nothing here is used by the API's own endpoints; they keep their documented
 * shapes in lib/shapes.js.
 */
const { dateOnly } = require('./shapes');

/** null stays null, "" stays "", numbers/booleans become strings */
function text(value) {
  if (value === null || value === undefined) return null;
  return String(value);
}

/** the dataset writes "" where a text field is absent */
function textOrEmpty(value) {
  if (value === null || value === undefined) return '';
  return String(value);
}

function boolOrNull(value) {
  if (value === null || value === undefined) return null;
  return Boolean(value);
}

/** DATETIME(3) as the driver returns it ("2026-12-07 14:47:10.445") -> ISO string */
function stamp(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return value.toISOString();
  const raw = String(value);
  if (raw.includes('T')) return raw.endsWith('Z') ? raw : `${raw}Z`;
  const [date, time = '00:00:00'] = raw.split(' ');
  const withMs = time.includes('.') ? time : `${time}.000`;
  return `${date}T${withMs}Z`;
}

/**
 * Emit the record's own key order when the seed stored it, then any known key
 * the order does not mention (a dataset change should never lose a field).
 */
function ordered(record, values, fallbackOrder) {
  const out = {};
  const order = record.field_order ? String(record.field_order).split(',') : fallbackOrder;
  for (const key of order) {
    if (Object.prototype.hasOwnProperty.call(values, key)) out[key] = values[key];
  }
  for (const key of fallbackOrder) {
    if (!Object.prototype.hasOwnProperty.call(out, key) && Object.prototype.hasOwnProperty.call(values, key)) {
      out[key] = values[key];
    }
  }
  // an optional key the order does not mention (coverage_source) still ships, last
  for (const key of Object.keys(values)) {
    if (!Object.prototype.hasOwnProperty.call(out, key)) out[key] = values[key];
  }
  return out;
}

const COURSE_ORDER = [
  'id', 'title', 'provider', 'platform', 'track', 'faculty', 'duration', 'level', 'isFree',
  'certificate', 'rating', 'reviewsCount', 'language', 'enrollmentUrl', 'skills', 'description',
  'region', 'startDate', 'endDate', 'enrolledCount', 'thumbnail', 'verifiedAt',
];

function datasetCourse(row, skills = []) {
  const values = {
    id: row.external_id,
    title: row.title,
    provider: row.provider_name,
    platform: text(row.platform),
    track: text(row.track),
    faculty: text(row.faculty),
    duration: textOrEmpty(row.duration),
    level: textOrEmpty(row.level),
    isFree: boolOrNull(row.is_free),
    certificate: textOrEmpty(row.certificate),
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    reviewsCount: Number(row.reviews_count || 0),
    language: text(row.language),
    enrollmentUrl: text(row.enrollment_url),
    skills,
    description: textOrEmpty(row.description),
    region: textOrEmpty(row.region),
    startDate: row.start_date ? dateOnly(row.start_date) : '',
    endDate: row.end_date ? dateOnly(row.end_date) : '',
    enrolledCount: Number(row.enrolled_count || 0),
    thumbnail: textOrEmpty(row.thumbnail_url),
    verifiedAt: row.verified_at_text !== null && row.verified_at_text !== undefined
      ? row.verified_at_text
      : stamp(row.verified_at),
  };
  return ordered(row, values, COURSE_ORDER);
}

const PROVIDER_ORDER = [
  'name', 'slug', 'type', 'country', 'region', 'website', 'logo_url',
  'has_courses', 'course_count', 'site_reachable',
];

function datasetProvider(row) {
  const values = {
    name: row.name,
    slug: row.slug,
    type: row.type,
    country: textOrEmpty(row.country),
    region: text(row.region),
    website: text(row.website),
    logo_url: text(row.logo_url),
    has_courses: Boolean(row.has_courses),
    course_count: Number(row.course_count || 0),
    site_reachable: boolOrNull(row.site_reachable),
  };
  // 45 providers state where their courses came from; the other 5,255 have no key
  if (row.coverage_source !== null && row.coverage_source !== undefined) {
    values.coverage_source = row.coverage_source;
  }
  return ordered(row, values, PROVIDER_ORDER);
}

const OPPORTUNITY_ORDER = [
  'id', 'title', 'orgName', 'orgLogoText', 'type', 'discipline', 'facultyTrack', 'targetFaculty',
  'desc', 'deadline', 'applyUrl', 'stipend', 'term', 'location', 'skills', 'verified', 'region',
  'language', 'startDate', 'endDate', 'applicantsCount', 'imageUrl', 'thumbnail', 'verifiedAt',
];

function datasetOpportunity(row, skills = []) {
  const values = {
    id: row.dataset_id || row.external_id,
    title: row.title,
    orgName: row.org_name,
    orgLogoText: text(row.org_logo_text),
    type: row.type,
    discipline: text(row.discipline),
    facultyTrack: text(row.faculty_track),
    targetFaculty: text(row.target_faculty),
    desc: textOrEmpty(row.description),
    deadline: row.deadline ? dateOnly(row.deadline) : '',
    applyUrl: text(row.apply_url),
    stipend: textOrEmpty(row.stipend),
    term: textOrEmpty(row.term),
    location: text(row.location),
    skills,
    verified: Boolean(row.verified),
    region: textOrEmpty(row.region),
    language: text(row.language),
    startDate: row.start_date ? dateOnly(row.start_date) : '',
    endDate: row.end_date ? dateOnly(row.end_date) : '',
    applicantsCount: Number(row.applicants_count || 0),
    imageUrl: textOrEmpty(row.image_url),
    thumbnail: textOrEmpty(row.image_url),
    verifiedAt: row.verified_at_text !== null && row.verified_at_text !== undefined
      ? row.verified_at_text
      : stamp(row.verified_at),
  };
  // three optional keys, present on 269 of the 309 rows in three different places
  if (row.vcode !== null && row.vcode !== undefined) values._vcode = row.vcode;
  if (row.harvest_track !== null && row.harvest_track !== undefined) values.track = row.harvest_track;
  if (row.local_fallback_thumbnail !== null && row.local_fallback_thumbnail !== undefined) {
    values.localFallbackThumbnail = row.local_fallback_thumbnail;
  }
  return ordered(row, values, OPPORTUNITY_ORDER);
}

const JOB_ORDER = [
  'title', 'company', 'location', 'employment_type', 'salary_range', 'posted_date',
  'description', 'skills', 'apply_url', 'source', 'country', 'remote', 'landed_url', 'verification',
];

function datasetJob(row, skills = []) {
  const values = {
    title: row.title,
    company: row.company,
    location: textOrEmpty(row.location),
    employment_type: textOrEmpty(row.employment_type),
    salary_range: textOrEmpty(row.salary_range),
    posted_date: row.posted_date ? dateOnly(row.posted_date) : '',
    description: textOrEmpty(row.description),
    skills,
    apply_url: text(row.apply_url),
    source: text(row.source),
    country: textOrEmpty(row.country),
    remote: Boolean(row.remote),
    landed_url: text(row.landed_url),
    verification: text(row.verification),
  };
  return ordered(row, values, JOB_ORDER);
}

module.exports = {
  text,
  textOrEmpty,
  boolOrNull,
  stamp,
  ordered,
  datasetCourse,
  datasetProvider,
  datasetOpportunity,
  datasetJob,
  COURSE_ORDER,
  PROVIDER_ORDER,
  OPPORTUNITY_ORDER,
  JOB_ORDER,
};
