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

/* A harvested title sometimes opens with the separator its source page used between the
   institution and the course - "— INHA University in Tashkent", ": Chiang Mai University,
   THAILAND", "| American University of Armenia" - and that is the first thing a reader sees on a
   card, the clearest sign that the catalogue was scraped.

   The rule strips the separator, not words. "Course: Disruptive Innovation" is the course's own
   name and keeps it, so only leading punctuation goes. A single leading dot belongs to the name
   (".NET Core AppSettings From Start to Finish"), so a dot is a separator only when there are two
   or more of them, which is how ".. ( 4 ) ( .. 2562)" is read. A title that is nothing but a
   separator keeps what it had - a colon is better than a name nobody wrote - and the guard in
   tests/course-title.test.js names that row rather than inventing one for it. */
const LEADING_SEPARATOR = /^(?:[\s\u00a0]*[-\u2013\u2014:|\u2022\u00b7\u00bb>]+[\s\u00a0]*)+|^[\s\u00a0]*\.{2,}[\s\u00a0]*/;

function courseTitle(value) {
  const raw = String(value === null || value === undefined ? '' : value);
  const stripped = raw.replace(LEADING_SEPARATOR, '').trim();
  return stripped || raw.trim();
}

module.exports = { EXCERPT_LENGTH, excerptOf, courseTitle, COURSE_COLUMNS, sourceAttributes };
