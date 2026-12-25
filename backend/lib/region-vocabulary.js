'use strict';
/**
 * Which region labels are countries, and which are not.
 *
 * This vocabulary is asked in two places that must answer it the same way: backend/lib/dataset-files.js
 * decides what country-courses.json may hold, and backend/lib/catalogue-identity.js decides whether a
 * fold may drop the row that names a country. The second is loaded by the seed and by tests that touch
 * no database, so the vocabulary sits in a file of its own rather than inside dataset-files.js, which
 * opens a MySQL connection on require.
 *
 * The landing page keeps a copy of the region list (frontend/index.html, REGION_LABELS) and
 * tests/region-vocabulary.test.js compares the two, so a label added here and not there fails a test
 * instead of shipping as a country.
 */

/**
 * A region label that is not a country a visitor can choose.
 *
 * The catalogue's region field carries three different things: a country ("Turkey"), a region of
 * the world ("North America"), and the label the harvest writes when it could not name either
 * ("Other / not recorded"). The counts builder already drops that label when it counts provider
 * countries; country-courses.json counted it as a country and the page printed it as one, which
 * is how 911 courses came to sit under "Other / not recorded". The labels are matched whole and
 * case-insensitively, and "other / not recorded" is one entry because that is the string the
 * catalogue writes: splitting it into words would let "other" through on its own and still miss
 * the pair.
 */
const NON_COUNTRY_LABELS = new Set(['', 'global', 'other', 'not recorded', 'other / not recorded']);

/**
 * A region of the world is not a country either.
 *
 * The catalogue's region field carries a country ("Turkey") or a region of the world
 * ("North America"), and this file shipped both under one name. Measured on the shipped catalogue
 * on 12 December 2026: the nine region keys are 928 rows - North America 809, Europe 64, East Asia
 * 28, Middle East & North Africa 7, Oceania 6, Latin America & Caribbean 5, South Asia 4,
 * Southeast Asia 3, Sub-Saharan Africa 2 - and every one of them equals the number of rows whose
 * region is that exact string. None of them is the sum of the countries inside it: the United
 * States alone carries 3,843 rows against North America's 809, so these are separate buckets for
 * rows that name no country, not aggregates of the rows beneath them. Nothing double-counted, but
 * the landing page's "COURSES BY COUNTRY" rail sorted them as peers of countries and printed
 * North America third, above the Netherlands.
 *
 * So the predicate now answers the question the rail asks: is this a country a visitor can choose.
 * The rows themselves are not lost - buildRegionCourses publishes the same buckets under their own
 * name, where a surface can say "region" and mean it.
 */
const WORLD_REGIONS = new Set([
  'north america', 'europe', 'east asia', 'oceania', 'south asia', 'southeast asia',
  'latin america & caribbean', 'middle east & north africa', 'sub-saharan africa',
  // 'central asia' was missing, so a region sat in the country file as if a visitor could choose
  // it: 7 courses under "Central Asia" in country-courses.json. The list is the set the rail must
  // not offer as a country, and it is a region like the rest.
  'central asia'
]);
/** The region vocabulary, as a list a caller can compare against. The page keeps its own copy of
 *  this set (frontend/index.html, REGION_LABELS) and tests/region-vocabulary.test.js compares the
 *  two, so a label added here and not there fails a test instead of shipping as a country. */
function worldRegions() {
  return [...WORLD_REGIONS].sort();
}

function isWorldRegion(value) {
  const label = value === null || value === undefined ? '' : String(value).trim();
  return WORLD_REGIONS.has(label.toLowerCase());
}
function isCountryLabel(value) {
  const label = value === null || value === undefined ? '' : String(value).trim();
  if (NON_COUNTRY_LABELS.has(label.toLowerCase())) return false;
  return !WORLD_REGIONS.has(label.toLowerCase());
}

module.exports = { NON_COUNTRY_LABELS, WORLD_REGIONS, worldRegions, isWorldRegion, isCountryLabel };
