'use strict';
/**
 * The skills a provider published on its own course page, keyed by the id the catalogue publishes.
 *
 * WHERE THE FACT LIVES. scripts/enrichment/read-course-pages.js reads a provider's course page and
 * writes what it found into database/registry/page-reads/courses.json: the fields it took, each with
 * the quote it took them from, and the day it read the page. That document is the durable record,
 * and it is the only source of this field - the database has no column for it, because the list is
 * not something a feed or an API says, it is something the page says.
 *
 * WHY THIS IS HERE AND NOT ONLY IN THE WRITER. The catalogue is written by the export
 * (backend/lib/dataset-files.js buildCourses) from the database's columns, so a field with no column
 * is dropped by the next `npm run data:export` - and the daily sync runs one. A field that lives
 * only in a script somebody remembers to run is the fault this repository keeps paying for: a file
 * nothing regenerates is how one mark ends up with three names. So the merge lives in the row
 * builder, and scripts/enrichment/apply-provider-skills.js uses the same function for the tree with
 * no database behind it. One rule, two callers.
 *
 * WHAT MAY BE PUBLISHED. The reader accepts six headings because all six carry a list the page
 * states; only some of them name skills. "What you'll learn", "Learning outcomes" and "Topics
 * covered" introduce outcomes, and an outcome is not a skill, so a list under one of those headings
 * is read and not published. The test is headingNamesSkills() in scripts/enrichment/lib/extract.js -
 * the reader's own vocabulary, not a second copy of it.
 */
const fs = require('fs');
const path = require('path');
const { headingNamesSkills } = require('../../scripts/enrichment/lib/extract.js');

const PAGES = path.join(__dirname, '..', '..', 'database', 'registry', 'page-reads', 'courses.json');

/** The heading a read list sat under, taken from the quote the reader wrote: "<heading>: a; b; c". */
function headingOf(quote) {
    const text = String(quote || '');
    const at = text.indexOf(': ');
    return at > 0 ? text.slice(0, at).trim() : '';
}

/**
 * Decide, for one page-read record, whether its list may be published.
 *
 * @returns {{entry: object}|{refused: string}|null} null when the record carries no list at all
 */
function decide(record) {
    const list = record && record.fields && record.fields.skills;
    const items = list && Array.isArray(list.value) ? list.value.filter((v) => typeof v === 'string' && v.trim()) : [];
    if (!items.length) return null;
    const heading = headingOf(list.quote);
    if (record.status !== 'ok') return { refused: `the page was not read (status ${record.status})` };
    if (record.identity && record.identity.ok === false) return { refused: 'the page is not about this course' };
    if (!headingNamesSkills(heading)) return { refused: `the heading names outcomes, not skills: "${heading}"` };
    const url = String(record.finalUrl || record.url || '').trim();
    if (!/^https?:\/\//i.test(url)) return { refused: 'no page url on the record' };
    const readAt = String(record.fetchedAt || '').trim();
    if (!readAt) return { refused: 'no day recorded for the read' };
    return { entry: { skills: items.map((v) => v.trim()), url, readAt, heading } };
}

/**
 * Every publishable list in the page-reads document, keyed by the record's own id.
 *
 * A missing or unreadable document yields an empty map rather than throwing: the export runs on
 * machines where the enrichment has never run, and "no page was read" is the honest answer there.
 *
 * @returns {Map<string, {skills: string[], url: string, readAt: string, heading: string}>}
 */
function providerSkillsByCourse(file = PAGES) {
    const out = new Map();
    let doc;
    try {
        doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
        return out;
    }
    for (const record of Object.values(doc.records || {})) {
        const answer = decide(record);
        if (answer && answer.entry) out.set(String(record.id), answer.entry);
    }
    return out;
}

module.exports = { providerSkillsByCourse, decide, headingOf };
