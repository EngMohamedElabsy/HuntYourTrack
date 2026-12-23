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

/** True when this row's description is a stub: too short to be a sentence and with no recorded source. */
function isStubDescription(row) {
  const text = String((row && row.description) || '').trim();
  if (!text || text.length >= MIN_DESCRIPTION_CHARS) return false;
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
    stubbed.push({ id: String((row && row.id) || ''), length: String(row.description).trim().length });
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
    return isStubDescription(row) ? '' : String((row && row.description) || '');
}

module.exports = { MIN_DESCRIPTION_CHARS, isStubDescription, withoutStubDescriptions, shippedDescription };
