'use strict';
/**
 * The opportunity types this site has, in one place.
 *
 * `internships.type` is the opportunity's own kind, and the site shows exactly two of them:
 * internships.html filters on them, and window.HYT_OPP_TYPE in frontend/js/opportunities.js maps
 * any stored value onto the same two before it prints a label. The shipped rows agree with both:
 * the 309 rows in frontend/data/opportunities.json carry "internship" 304 times and "training" 5
 * times, and no value is longer than 10 characters.
 *
 * A board's vocabulary is not this one. Arbeitnow publishes German contract labels in its own
 * job_types field - "Unbefristeter arbeitsvertrag, hilfstätigkeit / student" is 54 characters -
 * and such a value says something about the board's record, not about the opportunity. Nothing on
 * the site renders it, and it was longer than the column the ingest used to copy it into, which is
 * how it stopped a nightly seed.
 */
const OPPORTUNITY_TYPES = ['internship', 'training'];

/**
 * The site's own rule, kept identical to window.HYT_OPP_TYPE.group() in
 * frontend/js/opportunities.js: anything that says training or fellowship is a training
 * opportunity, and everything else - a missing value included - is an internship. The renderer has
 * applied this rule to every stored row since it shipped, so writing its answer into the column
 * makes the column agree with what the page already shows.
 */
function groupOf(raw) {
  const value = String(raw == null ? '' : raw).toLowerCase();
  return value.indexOf('train') >= 0 || value.indexOf('fellow') >= 0 ? 'training' : 'internship';
}

/** true when the value is one of the vocabulary, whatever its letter case */
function isOpportunityType(raw) {
  return OPPORTUNITY_TYPES.indexOf(String(raw == null ? '' : raw).trim().toLowerCase()) >= 0;
}

/** the vocabulary value to store for a type: "Training" -> "training", a board label -> the group it reads as */
function opportunityTypeFor(raw) {
  const value = String(raw == null ? '' : raw).trim().toLowerCase();
  return OPPORTUNITY_TYPES.indexOf(value) >= 0 ? value : groupOf(value);
}

/**
 * One line for a value the vocabulary did not hold, naming where it came from, the row, the field
 * and the value. `recorded` is what was stored instead; leave it out when the value is dropped.
 */
function typeNotice({ source, row, field, value, recorded }) {
  const label = String(value == null ? '' : value);
  const where = [source, row ? `row ${row}` : ''].filter(Boolean).join(': ');
  const kept = recorded ? `recorded as ${recorded}` : 'dropped';
  return `${where} carries ${field || 'type'} ${JSON.stringify(label)} (${label.length} character${label.length === 1 ? '' : 's'}), ` +
    `which is not one of ${OPPORTUNITY_TYPES.join(', ')}; ${kept}`;
}

module.exports = {
  OPPORTUNITY_TYPES,
  groupOf,
  isOpportunityType,
  opportunityTypeFor,
  typeNotice,
};
