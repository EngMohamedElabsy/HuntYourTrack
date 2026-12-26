'use strict';
/**
 * Facts read off a course's own page, applied to the catalogue row.
 *
 * The document this reads (database/registry/course-enrichment.json) is written by
 * scripts/enrichment/build-course-enrichment.js from pages scripts/enrichment/read-course-pages.js
 * actually fetched, and every fact in it carries the page it came from, the day it was read and the
 * words it was read from. This module is the only place that decides what those facts do to a row,
 * so the seed and the applier cannot disagree:
 *
 *   - a fact fills a field that is EMPTY. A row that already states a duration keeps it: the
 *     catalogue's own value came from the source and this is a second opinion, not a repair.
 *   - a fact with no value, an empty array, or a field the entry does not carry changes nothing.
 *   - nothing is derived. There is no default, no mapping from a topic to a skill, no level
 *     guessed from a title. Absence stays absence.
 */

const { placeholderReason } = require('./placeholder-descriptions');

const FIELDS = ['description', 'skills', 'level', 'duration', 'certificate'];

function isEmpty(value) {
    if (value === null || value === undefined) return true;
    if (Array.isArray(value)) return value.length === 0;
    return String(value).trim() === '';
}

/**
 * Fields the build guard holds to a page: scripts/ci/verify-data-counts.js fails on a row that
 * carries one with no source_url, because a level printed on a card is a claim about the course.
 * A fact read from a page satisfies that rule by naming the page, which is what source_url is for.
 */
const SOURCED_FIELDS = new Set(['level']);

/**
 * One row with this entry's facts on the fields that are empty; never invents.
 *
 * THE ONE FIELD THAT MAY BE OVERWRITTEN IS THE DESCRIPTION, AND ONLY BY A PAGE READ. A description
 * written by hand for a curated row - "Foundational civil and structural engineering mechanics
 * covering stress, strain, trusses, and material behavior." - is a summary, and a description read off
 * the course's own page is the text the course itself publishes. The decision is that the page wins,
 * unless a correction exists: a correction is a decision a person made, and it outranks both. So the
 * caller says which ids a correction has already decided (options.decided), and those are left alone.
 *
 * Measured on the committed tree when this was added: 1,459 entries carry a description fact, 1,458
 * rows already hold that text and are labelled 'page', 1 row is empty and none differs - so the rule
 * changes nothing here. It bites when a fetch writes a curated summary over a row a page has read,
 * which is what happened on 25 December to course-eng-civil-01: the merge kept the curated record and
 * the applier, which never overwrote, left the summary in place while the enrichment document still
 * recorded the page's paragraph.
 *
 * @param {object} row
 * @param {object} entry
 * @param {{decided?: Set<string>}} [options]
 */
function applyEnrichment(row, entry, options = {}) {
    const out = Object.assign({}, row);
    const applied = [];
    if (!entry || !entry.fields) return { row: out, applied };
    let pageUrl = '';
    for (const field of FIELDS) {
        const fact = entry.fields[field];
        if (!fact || isEmpty(fact.value)) continue;
        /* A DESCRIPTION THE RULE NAMES AS A PROVIDER'S FORM IS NOT A FACT ABOUT THE COURSE, and this
           is where it was getting back in. course-madura-state-polytechnic-5cec0a's page states the
           Lorem Ipsum specimen, so scripts/enrichment/build-course-enrichment.js recorded it as a
           description fact, honestly, with the page and the quote; the writer blanked the registry
           copy and named the row in database/registry/blanked-descriptions.json; and then the seed
           applied this document to the row it had just blanked - the field was empty, the fact filled
           it, descriptionSourceFor labelled it 'page' - so the column the export reads held all 2,287
           characters again. A blanking the next step undoes is not a blanking. The rule lives in
           backend/lib/placeholder-descriptions.js, which the writer already asks. */
        if (field === 'description' && placeholderReason(fact.value)) continue;
        if (field === 'description') {
            const decided = options.decided && options.decided.has(String(row.id || ''));
            const already = !isEmpty(row[field]) && String(row[field]) === String(fact.value);
            if (!decided && !already) {
                /* the page's own text wins over a summary; a correction has already decided and is
                   in options.decided, and a row already carrying this text changes nothing */
                out[field] = String(fact.value);
                applied.push(field);
                continue;
            }
        }
        if (!isEmpty(row[field])) continue;
        out[field] = Array.isArray(fact.value) ? fact.value.slice() : String(fact.value);
        applied.push(field);
        if (SOURCED_FIELDS.has(field) && fact.url) pageUrl = String(fact.url);
    }
    // the page the sourced value was read from, when the row publishes none of its own
    if (pageUrl && isEmpty(row.source_url)) out.source_url = pageUrl;
    return { row: out, applied };
}

/** the entries of a document, keyed by course id, for a run that applies the whole thing */
/** the entries of a document, whichever of the two names it carries (courses is the count) */
function entriesOf(doc) {
    if (!doc) return [];
    if (Array.isArray(doc.coursesWithFacts)) return doc.coursesWithFacts;
    if (Array.isArray(doc.courses)) return doc.courses;
    return [];
}

function indexById(doc) {
    const map = new Map();
    for (const entry of entriesOf(doc)) {
        if (entry && entry.id) map.set(String(entry.id), entry);
    }
    return map;
}

/**
 * Apply a whole document to a list of rows, in place, the way the seed does.
 * @returns {{applied: Map<string, string[]>, entries: number}}
 */
function applyToRows(rows, doc, options = {}) {
    const byId = indexById(doc);
    const applied = new Map();
    for (const row of rows) {
        const entry = byId.get(String(row.id));
        if (!entry) continue;
        const result = applyEnrichment(row, entry, options);
        if (!result.applied.length) continue;
        for (const field of result.applied) row[field] = result.row[field];
        applied.set(String(row.id), result.applied);
    }
    return { applied, entries: byId.size };
}

/** the provenance a row's description carries: a page read, or a cut excerpt, or nothing */
function descriptionSourceFor(entry, excerpt) {
    const fact = entry && entry.fields && entry.fields.description;
    if (fact && !isEmpty(fact.value)) return 'page';
    return excerpt && String(excerpt).endsWith('\u2026') ? 'excerpt' : null;
}

module.exports = { FIELDS, isEmpty, applyEnrichment, applyToRows, indexById, entriesOf, descriptionSourceFor };
