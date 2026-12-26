'use strict';
/**
 * The fields a published profile may carry, and nothing else.
 *
 * The server used to accept whatever the share page sent, checked only for a name: the payload is an
 * opaque blob, so nothing on this side could say what a public link exposes. A stale page, a cached
 * bundle or a hand-made request could therefore publish an email, a CV body or an account id and the
 * server would store it and serve it to anyone holding the link.
 *
 * This is the list the page actually builds (`frontend/js/profile-share.js`, `snapshot()`), written
 * down on the server so the set is decided here rather than by whichever client happens to be open.
 * A payload carrying a field outside it is refused, not trimmed: silently dropping a field would tell
 * the student their profile carries something it does not.
 *
 * `id` is on the list on purpose, and it is not an oversight to remove later. The share page compares
 * the published profile's id with the signed-in account's id to answer "is this profile mine?"
 * (`frontend/js/student-profile.js:2374,2412,2470`) and `frontend/js/person.js:606` rebuilds the link
 * from it. Take it out and every student gets the visitor's view of their own page. It is a uuid and
 * not enumerable, and every route that uses an id still resolves the caller from the session, so
 * holding it grants nothing.
 */
const PUBLIC_FIELDS = Object.freeze([
  'v',
  'at',
  'id',
  'name',
  'department',
  'faculty',
  'country',
  'bio',
  'track',
  'steps',
  'skills',
  'achievements',
  'certificates',
  'courses',
  'links',
  'photo',
  'done',
]);

/**
 * The payload as it was actually written, before the share page's own snapshot() narrows it.
 *
 * This matters: SHARE.decode() returns `snapshot(json)`, which rebuilds only the known fields, so a
 * check on its result can never fail. The bytes that get stored and served are the original blob,
 * which is what a reader who decodes the link themselves sees. So the list is checked against the
 * raw JSON, not against the snapshot.
 */
function rawProfile(text) {
  try {
    return JSON.parse(Buffer.from(String(text), 'base64url').toString('utf8'));
  } catch (err) {
    return null;
  }
}

/** The keys on this profile that a published profile may not carry. */
function outsideTheList(profile) {
  if (!profile || typeof profile !== 'object') return [];
  return Object.keys(profile).filter((key) => !PUBLIC_FIELDS.includes(key));
}

module.exports = { PUBLIC_FIELDS, outsideTheList, rawProfile };
