'use strict';
/**
 * The For you profile as the account holds it: the shape a page may save, and the shape it reads back.
 *
 * WHY THIS IS A LIB AND NOT TWO FUNCTIONS INSIDE THE ROUTE. The profile decides most of a
 * recommendation's score, so the one thing that must not drift is the vocabulary it is stored in:
 * `targetRole` is the free text the student typed, `skills` the same list of strings readProfile()
 * returns, `remoteOk` the flag the matcher reads. Keeping the normaliser here means the route, the
 * test and the page can hold the same names without loading Express or a database.
 *
 * The columns are all nullable (062_for_you_profile.sql), and NULL means "this account has not saved
 * a server profile yet" - which is what makes the browser copy a cache with a fallback rather than a
 * second source of truth.
 */
const { ApiError } = require('./http');

/** The columns this profile is stored in, in one place so a SELECT and an INSERT cannot disagree. */
const FOR_YOU_COLUMNS = 'for_you_target_role, for_you_skills_json, for_you_country, for_you_city, '
  + 'for_you_remote_ok, for_you_updated_at';

const MAX_ROLE = 120;
const MAX_PLACE = 80;
const MAX_SKILL = 60;
const MAX_SKILLS = 60;

function text(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

/**
 * What a page may save, in the vocabulary the matcher uses.
 *
 * A profile with nothing in it is refused rather than stored: an empty row would look like a
 * student who cleared their answers and would stop the browser copy being the fallback.
 */
function normaliseForYou(body = {}) {
  const targetRole = text(body.targetRole, MAX_ROLE);
  const country = text(body.country, MAX_PLACE);
  const city = text(body.city, MAX_PLACE);
  const skills = (Array.isArray(body.skills) ? body.skills : [])
    .map((skill) => text(skill, MAX_SKILL))
    .filter(Boolean)
    .slice(0, MAX_SKILLS);
  const remoteOk = body.remoteOk !== false;
  if (!targetRole && !skills.length && !country && !city) {
    throw new ApiError(400, 'A For you profile needs a target role, a skill, a country or a city.');
  }
  return { targetRole, skills, country, city, remoteOk };
}

/** A stored row as the page reads it, or null when the account has never saved one. */
function forYouOut(row) {
  if (!row) return null;
  let skills = [];
  try {
    skills = row.for_you_skills_json ? JSON.parse(row.for_you_skills_json) : [];
  } catch (err) {
    skills = [];
  }
  if (!Array.isArray(skills)) skills = [];
  const remote = row.for_you_remote_ok;
  return {
    v: 1,
    targetRole: row.for_you_target_role || '',
    skills: skills.filter((skill) => typeof skill === 'string' && skill),
    country: row.for_you_country || '',
    city: row.for_you_city || '',
    remoteOk: remote === null || remote === undefined ? true : !!Number(remote),
    updatedAt: row.for_you_updated_at ? new Date(row.for_you_updated_at).toISOString() : '',
  };
}

module.exports = { normaliseForYou, forYouOut, FOR_YOU_COLUMNS, MAX_SKILLS };
