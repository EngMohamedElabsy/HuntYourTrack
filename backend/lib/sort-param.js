'use strict';
/**
 * A sort a list does not have is refused, not quietly swapped for another one.
 *
 * Both catalogue backends used to answer 200 for any ?sort= value. The lite store returned the
 * catalogue in file order when the key was not in its sort map; the MySQL route ordered by rating
 * whenever COURSE_SORTS had no entry, and then echoed the caller's own string back in the body's
 * `sort` field, so a client read that its sort had been applied. A caller cannot tell a sort that
 * worked from one that was ignored, and the two backends carry different vocabularies, so the same
 * request could be ignored on one deployment and honoured on the other.
 *
 * The accepted set is passed in from the map the route actually sorts with, so the sentence a
 * caller reads cannot drift away from the code that does the sorting.
 */
const { ApiError } = require('./http');

function listWords(values) {
  if (values.length === 1) return values[0];
  return `${values.slice(0, -1).join(', ')} or ${values[values.length - 1]}`;
}

/**
 * @param {*} value       the raw ?sort= value, undefined when the caller sent none
 * @param {string[]} accepted  the sorts this endpoint really has, in the order to print them
 * @param {string} endpoint    how the caller reaches it, e.g. 'GET /api/v1/courses'
 * @param {string} fallback    the sort it uses when ?sort= is absent
 * @returns {string|null} the sort to apply, or null for the fallback
 */
function checkSort(value, accepted, endpoint, fallback) {
  if (value === undefined || value === null || String(value) === '') return null;
  const key = String(value);
  if (accepted.includes(key)) return key;
  throw new ApiError(400,
    `?sort=${key} is not a sort ${endpoint} has. It sorts by ${listWords(accepted)}. `
    + `Leave ?sort= off and it sorts by ${fallback}.`);
}

module.exports = { checkSort, listWords };
