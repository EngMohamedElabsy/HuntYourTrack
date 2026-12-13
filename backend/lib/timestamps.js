'use strict';
/**
 * One shape for a timestamp on the way out: an ISO 8601 instant with an explicit zone.
 *
 * Two endpoints were answering the same `applications.submitted_at` value in two shapes. The
 * employer's list sent "2026-12-13T22:07:29.000Z" and the student's list sent
 * "2026-12-13 22:07:29" with no zone at all. A browser parses the first as an instant and the
 * second as LOCAL time, so a page that printed the student's copy showed a Cairo reader a time two
 * hours behind the clock, on their own applications list. The value was the same row both times.
 *
 * The rows are written on one clock (docker-compose pins TZ=UTC and MySQL to +00:00), and mysql2 is
 * configured with dateStrings, so a DATETIME arrives as 'YYYY-MM-DD HH:MM:SS' in UTC. This function
 * says so out loud: the naked string is read as UTC and answered as an instant, and anything that
 * already carries a zone is passed through the same normaliser.
 *
 * A DATE column is not a timestamp and is not this function's business: a day has no time of day
 * and no zone, and a caller that needs one slices it to ten characters where it reads it.
 */
function isoAt(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  const text = String(value).trim();
  if (!text) return null;
  /* 'YYYY-MM-DD HH:MM:SS' or 'YYYY-MM-DDTHH:MM:SS' with no zone: the database's own format, in UTC. */
  const bare = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(text);
  const ms = Date.parse(bare ? `${text.replace(' ', 'T')}Z` : text);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

module.exports = { isoAt };
