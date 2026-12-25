'use strict';
const { opportunityImages } = require('./opportunity-images');
const { shippedDescription } = require('./description-minimum');
/**
 * The shipped dataset's own record shape.
 *
 * GET /api/v1/data/<file> has to answer with what frontend/data/<file> holds, and
 * scripts/export/frontend-data.js has to write that file byte for byte from the
 * same rows. That means more than the same field names:
 *
 *   - a key the source published is in the record, and a key it did not publish is
 *     not: the seed stores the source row's own key list in field_order, and that
 *     list is what decides (4,942 of 10,243 courses carry source-only keys, 1,500
 *     carry no rating at all, 14 opportunities carry no `verified`)
 *   - null, "" and a value are three different answers, not one: null stays null
 *     (isFree, website, logo_url, site_reachable), "" stays "", and a number stays
 *     a number
 *   - timestamps are the string the dataset published, kept verbatim in
 *     verified_at_text ("2026-12-08", not "2026-12-08T00:00:00.000Z")
 *   - skills keep the order the dataset lists them in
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
 * A number the source published, in the form it published it. The *_text column
 * holds that form ("4.8", "", or null when the source said nothing); the numeric
 * column is the projection the API filters on and the fallback for rows seeded
 * before the column existed.
 */
function publishedNumber(publishedJson, numericValue) {
  if (publishedJson !== null && publishedJson !== undefined && publishedJson !== '') {
    // the column holds the JSON token the file carries: "\"\"", "0", "10", "4.8"
    try {
      return JSON.parse(publishedJson);
    } catch (err) {
      return publishedJson;
    }
  }
  if (numericValue === null || numericValue === undefined) return null;
  return Number(numericValue);
}

/** A value the source published as text, falling back to a derived form. */
function publishedText(publishedText, fallback) {
  if (publishedText !== null && publishedText !== undefined) return publishedText;
  return fallback === undefined ? null : fallback;
}

/**
 * Emit the record's own key order when the seed stored it, then any known key the
 * order does not mention (a dataset change should never lose a field).
 */
function ordered(record, values, fallbackOrder) {
  const out = {};
  const order = record.field_order ? String(record.field_order).split(',') : fallbackOrder;
  for (const key of order) {
    if (Object.prototype.hasOwnProperty.call(values, key)) out[key] = values[key];
  }
  // when the record carries its own key list, that list is the whole row: the file
  // it came from does not publish a key it never had (the mit-learn rows ship no
  // duration, rating or language at all, and a null there is a different answer)
  if (!record.field_order) {
    for (const key of fallbackOrder) {
      if (!Object.prototype.hasOwnProperty.call(out, key) && Object.prototype.hasOwnProperty.call(values, key)) {
        out[key] = values[key];
      }
    }
  }
  // an optional key the order does not mention (coverage_source) still ships, last,
  // but only when the record published no order of its own to follow
  if (!record.field_order) {
    for (const key of Object.keys(values)) {
      if (!Object.prototype.hasOwnProperty.call(out, key)) out[key] = values[key];
    }
  }
  return out;
}

const COURSE_ORDER = [
  'id', 'title', 'provider', 'platform', 'track', 'faculty', 'duration', 'level', 'isFree',
  'certificate', 'rating', 'reviewsCount', 'language', 'enrollmentUrl', 'skills', 'description',
  'region', 'startDate', 'endDate', 'enrolledCount', 'thumbnail', 'verifiedAt',
];

/**
 * A catalogue row. `attributes` holds the source's own keys (topics, courseNumber,
 * asTaughtIn, license, ...) that no column names, keyed by name.
 */
function datasetCourse(row, skills = [], attributes = {}, providerFacts = null) {
  const values = {
    // the id the dataset publishes: 932 catalogue rows repeat one, so the unique
    // external_id and the published id are not the same value
    id: row.dataset_id || row.external_id,
    title: row.title,
    provider: row.provider_name,
    platform: text(row.platform),
    track: text(row.track),
    faculty: text(row.faculty),
    duration: text(row.duration),
    level: text(row.level),
    isFree: boolOrNull(row.is_free),
    certificate: text(row.certificate),
    rating: publishedNumber(row.rating_json, row.rating),
    reviewsCount: publishedNumber(row.reviews_count_json, row.reviews_count),
    language: text(row.language),
    enrollmentUrl: text(row.enrollment_url),
    skills,
    /* THE SHIPPED DESCRIPTION GOES THROUGH THE RULE, NOT STRAIGHT FROM THE COLUMN. This is the row
       the export writes frontend/data/courses-catalog.json from, and it read the column directly
       while the builder in backend/lib/dataset-files.js asked shippedDescription - so the export
       wrote "Lorem Ipsum is simply dummy text..." onto course-madura-state-polytechnic-5cec0a after
       the writer had blanked that same placeholder in the registry copy, and the card printed the
       text the rule exists to keep off it. Two builders with two ideas of the shipped body is the
       three-copies fault in miniature: both ask backend/lib/description-minimum.js now, which asks
       the placeholder rule the writer applies. Measured before the change: of 32,645 rows exactly
       one - that one - has its text changed by this, and no stub changes. */
    description: shippedDescription({ description: row.description, descriptionSource: row.description_source }),
    region: text(row.region),
    startDate: publishedText(row.start_date_text, row.start_date ? dateOnly(row.start_date) : ''),
    endDate: publishedText(row.end_date_text, row.end_date ? dateOnly(row.end_date) : ''),
    enrolledCount: publishedNumber(row.enrolled_count_json, row.enrolled_count),
    thumbnail: text(row.thumbnail_url),
    verifiedAt: publishedText(row.verified_at_text, stamp(row.verified_at)),
  };
  // published only on the rows that carry them: 5,395 courses have no source_url key
  if (row.source_url !== null && row.source_url !== undefined) values.source_url = row.source_url;
  if (row.free_checked_at_text !== null && row.free_checked_at_text !== undefined) values.freeCheckedAt = row.free_checked_at_text;
  const out = withAttributes(ordered(row, values, COURSE_ORDER), attributes, row.field_order);
  // the provider's own skills list, with the page it was read from and the day. Absent means the
  // provider published none we could publish - not that it published none - so a row with no facts
  // carries no key rather than an empty list. It sits before descriptionSource, which the exporter
  // keeps last (tests/catalogue-key-order asserts the order on every row of every copy).
  if (providerFacts) {
    out.providerSkills = providerFacts.skills.slice();
    out.providerSkillsFrom = { url: providerFacts.url, readAt: providerFacts.readAt, heading: providerFacts.heading };
  }
  // provenance the site can act on. Absent means unknown, which is not the same as
  // 'page': only a row that proves its text came from the page carries the key.
  if (row.description_source) out.descriptionSource = row.description_source;
  return out;
}

/**
 * Keys the record's own order did not name still ship, last: a source that starts
 * publishing a new key must not lose it because nobody added a column yet.
 */
function withAttributes(record, attributes, fieldOrder) {
  const merged = Object.assign({}, record);
  for (const [key, value] of Object.entries(attributes || {})) {
    if (!Object.prototype.hasOwnProperty.call(merged, key)) merged[key] = value;
  }
  if (!fieldOrder) return merged;
  // the order is the source's; a key it did not name does not ship, and a key it
  // named comes back even when its value is null (isFree is null on 4,764 rows)
  const out = {};
  for (const key of String(fieldOrder).split(',')) {
    if (Object.prototype.hasOwnProperty.call(merged, key)) out[key] = merged[key];
  }
  for (const key of Object.keys(merged)) {
    if (!Object.prototype.hasOwnProperty.call(out, key)) out[key] = merged[key];
  }
  return out;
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
  // 2,017 providers carry a logo file and its kind; the other 3,287 carry neither key
  if (row.logo_kind !== null && row.logo_kind !== undefined) values.logo_kind = row.logo_kind;
  if (row.local_logo !== null && row.local_logo !== undefined) values.logo_file = row.local_logo;
  // 45 providers state where their courses came from; the other 5,259 have no key
  if (row.coverage_source !== null && row.coverage_source !== undefined) {
    values.coverage_source = row.coverage_source;
  }
  return ordered(row, values, PROVIDER_ORDER);
}

const OPPORTUNITY_ORDER = [
  'id', 'title', 'orgName', 'orgLogoText', 'type', 'discipline', 'facultyTrack', 'targetFaculty',
  'desc', 'deadline', 'applyUrl', 'stipend', 'term', 'location', 'skills', 'verified', 'region',
  'language', 'startDate', 'endDate', 'applicantsCount', 'imageUrl', 'image', 'thumbnail', 'verifiedAt', 'file',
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
    region: textOrEmpty(row.region),
    language: text(row.language),
    startDate: row.start_date ? dateOnly(row.start_date) : '',
    endDate: row.end_date ? dateOnly(row.end_date) : '',
    applicantsCount: publishedNumber(row.applicants_count_json, row.applicants_count),
    ...opportunityImages({
      imageUrl: textOrEmpty(row.image_url),
      thumbnail: textOrEmpty(row.thumbnail ?? row.image_url),
      file: row.local_fallback_thumbnail,
    }),
    verifiedAt: publishedText(row.verified_at_text, ''),
  };
  /* The internship's own picture, out of the row it is stored on. Written only by the rows that have
     one, so a page that publishes nothing says nothing here. */
  if (row.image) {
    try { values.image = typeof row.image === 'string' ? JSON.parse(row.image) : row.image; } catch (err) { /* no picture */ }
  }
  // 14 of the 309 rows publish no `verified` at all; 295 publish true
  if (row.verified !== null && row.verified !== undefined) values.verified = Boolean(row.verified);
  // three optional keys, present on 269 of the 309 rows in three different places
  if (row.vcode !== null && row.vcode !== undefined) values._vcode = row.vcode;
  if (row.harvest_track !== null && row.harvest_track !== undefined) values.track = row.harvest_track;
  const result = ordered(row, values, OPPORTUNITY_ORDER);
  // Old seeds did not include file in field_order; keep their picture until the next seed.
  if (values.file) result.file = values.file;
  return result;
}

const JOB_ORDER = [
  'title', 'company', 'location', 'employment_type', 'salary_range', 'posted_date',
  'description', 'skills', 'apply_url', 'source', 'country', 'department', 'industry',
  'experience_level', 'remote', 'landed_url', 'verification', 'description_shard', 'stale', 'stale_since',
  // last_seen comes last because that is where the ingest's own backfill puts it on a row it
  // carried over from the previous file: appended, not inserted. See the note in the report - a
  // row fetched on a live run is built by makeRow, which places it after verification, so the
  // ingest needs one ordering pass before this can hold on every row.
  'last_seen',
  // The posting's own picture, appended by the harvest after last_seen, in this order. A key that is
  // not in this list is dropped by ordered(), which is why the export wrote neither of them at first
  // and the data path check reported 2,037 rows differing with no field to name.
  'thumbnail', 'image',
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
    // Every row carries last_seen, including the rows that have none: the ingest writes the key
    // with null when the sentence names no sighting, so an omitted key here would be a different
    // claim from a null one. The date decides: a row with a date but no kind still publishes its
    // date, with an empty kind in plain sight rather than a silently dropped row.
    last_seen: row.last_seen_date
      ? { date: dateOnly(row.last_seen_date), how: text(row.last_seen_how) }
      : null,
  };
  // the shard pointer and the stale mark are published only by the rows that have them: a
  // posting with no shard and an open posting say nothing, and a null there would be a claim
  // The board's own labels. The file carries them as "" when the board published nothing and
  // omits them entirely on the few rows harvested before the collector read them, so a NULL
  // column means "this posting never had the field" and "" means "it had it and it was empty".
  if (row.department !== null && row.department !== undefined) values.department = text(row.department);
  if (row.industry !== null && row.industry !== undefined) values.industry = text(row.industry);
  if (row.experience_level !== null && row.experience_level !== undefined) values.experience_level = text(row.experience_level);
  if (row.description_shard) values.description_shard = text(row.description_shard);
  /* The posting's own picture, straight out of the row it is stored on. It is written only by the
     rows that have one, so a posting whose page publishes nothing says nothing here rather than
     carrying a null the file never had. */
  if (row.image) {
    try { values.image = typeof row.image === 'string' ? JSON.parse(row.image) : row.image; } catch (err) { /* a malformed copy is no picture */ }
  }
  if (row.thumbnail) values.thumbnail = text(row.thumbnail);
  if (row.stale) {
    values.stale = true;
    if (row.stale_since) values.stale_since = dateOnly(row.stale_since);
  }
  return ordered(row, values, JOB_ORDER);
}

module.exports = {
  text,
  textOrEmpty,
  boolOrNull,
  stamp,
  publishedNumber,
  publishedText,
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
