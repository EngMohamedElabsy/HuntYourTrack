'use strict';
/**
 * The corrections document, applied to a row, in one place.
 *
 * database/registry/course-corrections.json decides what a row says: a description a person read back
 * from the course's own page, a blank where the provider published a form rather than prose, a title
 * that was cut, a language the page proves. Two writers publish catalogue rows - backend/seed/seed.js
 * into the database, and backend/lib/catalogue-copies.js into the two copies on disk - and until 25
 * December each had its own idea of what to do with that document. The seed applied it; the copies
 * writer read the document only for its `removed` list. So the moment a provider's own text differed
 * from a correction, the database held the correction and both copies held the provider's text, and
 * the export refused to write - naming three rows it could not explain to a reader.
 *
 * One rule, one implementation, two call sites. A change to what a correction does to a row is made
 * here or it is not made.
 */

/** The corrections a document states, keyed by id. A document with no corrections is an empty map. */
function correctionsById(doc) {
    const map = new Map();
    for (const fix of (doc && Array.isArray(doc.corrections) ? doc.corrections : [])) {
        if (fix && fix.id) map.set(String(fix.id), fix);
    }
    return map;
}

/**
 * One row with its correction applied.
 *
 * The description test is on the KEY being present, not on the value being truthy: a correction that
 * carries an empty description is a decision - it is how a placeholder the provider never replaced
 * leaves the catalogue - and skipping falsy values made that impossible.
 */
function applyCorrection(row, fix) {
    if (!fix) return row;
    if (fix.title) row.title = fix.title;
    if (fix.description !== undefined) row.description = fix.description;
    if (fix.enrollmentUrl) row.enrollmentUrl = fix.enrollmentUrl;
    if (fix.language) row.language = fix.language;
    return row;
}

/**
 * Every row corrected, and the ids that changed.
 * @param {object[]} rows
 * @param {Map<string, object>} byId
 * @returns {{rows: object[], applied: string[]}}
 */
function applyCorrections(rows, byId) {
    const applied = [];
    const out = (Array.isArray(rows) ? rows : []).map((row) => {
        const fix = byId && byId.get(String((row && row.id) || ''));
        if (!fix) return row;
        applied.push(String(row.id));
        return applyCorrection(row, fix);
    });
    return { rows: out, applied };
}

module.exports = { correctionsById, applyCorrection, applyCorrections };
