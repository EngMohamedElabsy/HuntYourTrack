'use strict';
/**
 * Which description a row keeps when a curated summary and a sourced text meet.
 *
 * The rule is the one backend/lib/course-enrichment.js already states for its own entries, applied
 * here because the catalogue merge is a second place a hand-written text can overwrite a sourced one:
 * a correction a person recorded outranks everything, the text the course's own page publishes
 * outranks a summary written by hand, and a summary is still the only text a row has when the source
 * gave none.
 *
 * Measured on 28 December: the curated entry for course-eng-civil-01 carried "Foundational civil and
 * structural engineering mechanics covering stress, strain, trusses, and material behavior." and it
 * was merged before the provider's own row for the same course, so the provider's row was dropped as
 * a duplicate and its text - the MIT OpenCourseWare summary - never reached the record. The export
 * then refused to write the catalogue because the database and the registry copy disagreed, which is
 * the refusal this function exists to stop at its cause.
 */
function descriptionFor(kept, incoming, options = {}) {
    const current = String((kept && kept.description) || '').trim();
    const sourced = String((incoming && incoming.description) || '').trim();
    /* a row the curated table does not own: whatever the merge decided stands */
    if (!options.curated) return current;
    /* a correction is a decision a person made, and it outranks both texts */
    if (options.decided) return current;
    /* the source said nothing: the hand-written summary is the only text the row has */
    if (!sourced) return current;
    /* the page wins */
    return sourced;
}

module.exports = { descriptionFor };
