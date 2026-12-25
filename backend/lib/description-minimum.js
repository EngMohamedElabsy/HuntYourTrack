'use strict';
/**
 * The shortest description that is a sentence rather than a stub, and the rule that keeps a stub
 * from reaching a copy of the catalogue.
 *
 * Two places need this number and they have to agree: scripts/ci/verify-data-counts.js fails the run
 * when a description under it ships without provenance, and the catalogue writer drops one before it
 * is written. A second copy of the number in the writer would drift from the guard, and the drift is
 * silent in both directions - the writer keeping text the guard then rejects, or the writer dropping
 * text the guard would have accepted. So the guard imports it from here instead of defining its own.
 *
 * The rule is provenance, never brevity on its own. A description the provider published, however
 * short, is not a fabrication: "Create user stories in Trello." is the course's own sentence. A row
 * that records where its description came from - descriptionSource, which the enrichment sets when
 * the text was taken from the page - is held to no minimum. A row with no recorded source and a
 * description under the minimum is a stub, and the writer ships no description for it rather than
 * the stub, because a card with no description line says nothing and a card printing "hao" says
 * something the source never meant.
 *
 * scripts/ingestion/ats-jobs-ingestion.js has done exactly this for job postings since it was
 * written - a description under the minimum becomes '' there - and this is the same rule, in the one
 * place both catalogue producers write through.
 */
const MIN_DESCRIPTION_CHARS = 40;

/** How a reader counts the text: code points, not UTF-16 units. A 24-character Japanese sentence is
 *  a sentence, and a rule that reads it as a stub is a rule about the wrong alphabet. */
function textLength(text) {
  return Array.from(String(text || '')).length;
}

/** Two spellings of the same words, for the title test: case, spacing and a trailing stop ignored. */
function sameWords(a, b) {
  const norm = (v) => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.!?:;,]+$/, '');
  return norm(a) !== '' && norm(a) === norm(b);
}

/** A description that is the first words of the title, or the whole of it, is the title again:
 *  "Supply Chain Network Optimization" over "Supply Chain Network Optimization Using MILP on
 *  RStudio" says nothing the card does not already print. */
function repeatsTitle(text, title) {
  if (sameWords(text, title)) return true;
  const norm = (v) => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.!?:;,]+$/, '');
  const t = norm(title);
  const d = norm(text);
  if (!d || !t) return false;
  return t === d || t.startsWith(d + ' ');
}

/**
 * True when this row's description is not a description.
 *
 * Three tests, in this order, because each one decides a different thing:
 *   1. a description that only repeats the title is not a description - the card already prints the
 *      title, and the same words twice is the fault, whatever the source;
 *   2. text the provider published is prose, and a row that records where its description came from
 *      is held to no minimum: "Create user stories in Trello." is the course's own sentence;
 *   3. text with no recorded source and under the minimum is a stub, measured in code points.
 */
function isStubDescription(row) {
  const text = String((row && row.description) || '').trim();
  if (!text) return false;
  if (row && row.title && repeatsTitle(text, row.title)) return true;
  if (textLength(text) >= MIN_DESCRIPTION_CHARS) return false;
  return !String((row && row.descriptionSource) || '').trim();
}

/**
 * The rows with every stub description written as empty, and the rows that were changed.
 * @param {object[]} rows
 * @returns {{rows: object[], stubbed: {id: string, length: number}[]}}
 */
function withoutStubDescriptions(rows) {
  const stubbed = [];
  const out = (rows || []).map((row) => {
    if (!isStubDescription(row)) return row;
    stubbed.push({ id: String((row && row.id) || ''), length: textLength(String(row.description).trim()) });
    return Object.assign({}, row, { description: '' });
  });
  return { rows: out, stubbed };
}

/**
 * The description a shipped row carries: the text, or '' when it is a stub the source never meant.
 *
 * The harvest blanks a stub as it writes the registry copies (withoutStubDescriptions). The export
 * did not, so the same row could leave the harvest empty and arrive in frontend/data carrying "hao":
 * the nightly's own guard then failed on data the pipeline had just produced, and the six rows it
 * named on 22 December were Coursera rows the tree at rest holds empty. One rule, both producers.
 */
function shippedDescription(row) {
    const text = String((row && row.description) || '');
    /* A PROVIDER'S FORM IS NOT A DESCRIPTION, and the rule for that lives in
       backend/lib/placeholder-descriptions.js, which the writer already applies. It is applied here
       too because this function is the other producer's door: the export writes the shipped copy
       through it, and on 25 December it wrote "Lorem Ipsum is simply dummy text..." onto
       course-madura-state-polytechnic-5cec0a after the writer had blanked the same placeholder in the
       registry copy - the card printed the placeholder the rule exists to keep off it. One rule, and
       both producers ask it. */
    if (placeholderReason(text)) return '';
    return isStubDescription(row) ? '' : text;
}

const { placeholderReason } = require('./placeholder-descriptions');

module.exports = { MIN_DESCRIPTION_CHARS, textLength, sameWords, repeatsTitle, isStubDescription, withoutStubDescriptions, shippedDescription };
