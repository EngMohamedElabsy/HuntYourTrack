'use strict';
/**
 * The two text rules the catalogue needs, in one place.
 *
 * excerptOf is the card rule: the catalogue ships at most 300 characters of a
 * description on a card and the full text in a shard the detail page fetches. The
 * ingestion has always applied it (scripts/ingestion/run-providers.js); the seed
 * applies it now, because the database holds the full text and the excerpt is
 * derived from it rather than stored beside it. It reproduces all 10,243 shipped
 * excerpts exactly from database/registry/courses-catalog.json.
 *
 * sourceAttributes is the other half: a harvest source adds keys of its own
 * (topics, courseNumber, asTaughtIn, license, credit, subject ...) that no column
 * names. Those keys are what the record publishes, so they are kept, per course,
 * in course_attributes rather than dropped.
 */

const EXCERPT_LENGTH = 300;

function excerptOf(value) {
  const text = String(value === null || value === undefined ? '' : value).trim();
  if (text.length <= EXCERPT_LENGTH) return text;
  const cut = text.slice(0, EXCERPT_LENGTH);
  const boundary = cut.lastIndexOf(' ');
  return `${(boundary > EXCERPT_LENGTH * 0.6 ? cut.slice(0, boundary) : cut).trim()}\u2026`;
}

/** The keys a catalogue record has a column for; anything else is a source key. */
const COURSE_COLUMNS = new Set([
  'id', 'title', 'provider', 'platform', 'track', 'faculty', 'duration', 'level', 'isFree',
  'certificate', 'rating', 'reviewsCount', 'language', 'enrollmentUrl', 'skills', 'description',
  'region', 'startDate', 'endDate', 'enrolledCount', 'thumbnail', 'verifiedAt', 'source_url',
  'freeCheckedAt',
]);

function sourceAttributes(record) {
  const out = {};
  for (const [key, value] of Object.entries(record || {})) {
    if (!COURSE_COLUMNS.has(key)) out[key] = value;
  }
  return out;
}

module.exports = { EXCERPT_LENGTH, excerptOf, COURSE_COLUMNS, sourceAttributes };
