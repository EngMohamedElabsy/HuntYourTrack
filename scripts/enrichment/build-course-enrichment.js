#!/usr/bin/env node
'use strict';
/**
 * Turn the pages that were read into the document the seed applies.
 *
 *   node scripts/enrichment/build-course-enrichment.js
 *   node scripts/enrichment/build-course-enrichment.js --json
 *
 * In: database/registry/page-reads/courses.json (what each page said, with the words it said it in)
 * Out: database/registry/course-enrichment.json (what the catalogue may take from them)
 *
 * The policy is the strict half of the reader. A fact is written only when the row has nothing
 * there, only when the value is the shape the field is meant to hold, and never for a host the
 * provider has forbidden in database/registry/enrichment-terms.json. Every fact carries the page
 * URL, the day it was fetched and the quote it came from, so a reviewer can open the page and check
 * the sentence instead of trusting this file.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const REGISTRY = path.join(ROOT, 'database', 'registry');
const STATE = path.join(REGISTRY, 'page-reads', 'courses.json');
const TERMS = path.join(REGISTRY, 'enrichment-terms.json');
const CATALOGUE = path.join(REGISTRY, 'courses-catalog.json');
const CORRECTIONS = path.join(REGISTRY, 'course-corrections.json');
const OUT = path.join(REGISTRY, 'course-enrichment.json');
/* The pages that were read for a row and were not about it. One file, written by this step, so the
 * refusal is a record with the row id and the URL in it rather than a line in a log nobody keeps. */
const REFUSALS = path.join(REGISTRY, 'page-identity-refusals.json');

const { isEmpty } = require(path.join(ROOT, 'backend', 'lib', 'course-enrichment.js'));
const { judgePageRecord } = require(path.join(ROOT, 'scripts', 'ingestion', 'lib', 'page-identity.js'));
/* A page that sells something is not a page about the course. The signal, its threshold and the
 * measurement that says it costs nothing are in scripts/ingestion/lib/description-pitch.js. */
const { judgePitch, pitchReason } = require(path.join(ROOT, 'scripts', 'ingestion', 'lib', 'description-pitch.js'));
/* A description made of placeholder words describes nothing. Same shape, same place: the fixed
 * vocabulary and its measurement are in scripts/ingestion/lib/description-placeholder.js. */
const { judgePlaceholder, placeholderReason } = require(path.join(ROOT, 'scripts', 'ingestion', 'lib', 'description-placeholder.js'));
const { decodeEntitiesOnce } = require(path.join(ROOT, 'backend', 'lib', 'display-text.js'));
// the catalogue's own text contract: tags stripped, entities decoded, the emphasis markers a
// markdown description carries removed, whitespace collapsed. A fact is a value the catalogue may
// take, so it is written in the shape the catalogue will hold it in; the page's own words stay in
// `quote`, which is what a reviewer reads to check the sentence. Without this, a page whose meta
// description carries **bold** was recorded verbatim and every copy that applied it wrote plain
// text, so the document and the catalogue disagreed about one row (course-cunef-universidad-02ab3f
// on 15 December, caught by tests/course-enrichment.test.js).
const { plainText } = require(path.join(ROOT, 'scripts', 'ingestion', 'providers', 'lib', 'text.js'));

const ACCESS_CLAIM = /free audit|verified option|financial aid|free certificate/i;
// a value that carries markup, a template's own missing value, or the ISO-8601 machine form of a
// duration ("P4Y") is not text a page states to a reader. The reader rejects these too; this is the
// second gate, because a record written by an older reader is still in the state file.
const NOT_A_VALUE = /\uFFFD|&(?:#\d+|#x[0-9a-f]+|[a-z]+);|<[a-z/!]|\bnull\b|\bundefined\b|\[object Object\]|^P(?:\d+(?:\.\d+)?[YMWD])+(?:T.*)?$/i;
// the widths of the columns these values are stored in (database/mysql/core/001_schema.sql):
// level VARCHAR(60), duration VARCHAR(120), certificate VARCHAR(160). A value longer than its
// column is not a fact the catalogue can hold, and the seed fails on it rather than truncating.
const LIMITS = { description: [60, 4000], level: [2, 60], duration: [2, 120], certificate: [2, 160] };
/**
 * Skills are read but not written.
 *
 * Every list this reader found under a skills or outcomes heading was the provider naming its own
 * tracks or its marketing bullets ("Python Developer", "Web Development", "Over 37 lectures and
 * 55.5 hours of content!"), and the one catalogue source that publishes real skill lists, Coursera's
 * "Skills you'll gain", is a host its terms forbid reading. A wrong skill on a card is worse than no
 * skill, so the field stays empty and the coverage number says so. The extraction stays here, and
 * this is the one line to remove when a source that states skills is allowed.
 */
const SKILLS_ARE_WRITTEN = false;

let courseTitles = new Set();

const bare = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** a value this field may hold, or null */
function accept(field, fact, row) {
    if (!fact || isEmpty(fact.value)) return null;
    if (field === 'skills') {
        if (!SKILLS_ARE_WRITTEN) return null;
        // a skill is a short name, not a sentence: the first run took "Over 37 lectures and 55.5
        // hours of content!" and "Practical assignments at the end of every session." off a
        // training provider's "What you'll learn" bullets, which are marketing, not skills
        const items = (Array.isArray(fact.value) ? fact.value : [])
            .map((item) => decodeEntitiesOnce(String(item).replace(/\s+/g, ' ').trim()))
            .filter((item) => item.length >= 2 && item.length <= 45 && !NOT_A_VALUE.test(item))
            .filter((item) => !/[.!?;:]$/.test(item) && !/[!?]/.test(item))
            .filter((item) => item.split(' ').length <= 6);
        const unique = [...new Set(items)].filter((item) => !courseTitles.has(bare(item)));
        if (unique.length < 2 || unique.length > 12) return null;
        return unique;
    }
    const [min, max] = LIMITS[field];
    const text = plainText(decodeEntitiesOnce(String(fact.value)));
    if (text.length < min || text.length > max) return null;
    if (NOT_A_VALUE.test(text)) return null;
    if (field === 'certificate' && ACCESS_CLAIM.test(text)) return null;
    // a description that only repeats the row's own title is the page's heading, not its detail
    if (field === 'description' && row && row.title && bare(text).startsWith(bare(row.title))) return null;
    return text;
}

function main() {
    const state = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    const terms = JSON.parse(fs.readFileSync(TERMS, 'utf8'));
    const denied = new Set((terms.hosts || []).filter((h) => h.readable === false).map((h) => String(h.host).replace(/^www\./, '')));
    const rows = new Map(JSON.parse(fs.readFileSync(CATALOGUE, 'utf8')).map((row) => [String(row.id), row]));
    // the seed applies the corrections document before it stores anything, so a field a correction
    // fills is not empty by the time this fact would be applied, and the correction's provenance wins
    const corrections = new Map((JSON.parse(fs.readFileSync(CORRECTIONS, 'utf8')).corrections || []).map((c) => [String(c.id), c]));

    // every description the catalogue already ships, so a page whose meta description is the
    // university's own blurb cannot be written onto a course it does not describe
    // every course title in the catalogue: a "skill" that is one of these is a course name, which
    // is what sololearn's "What you'll learn" list turned out to be ("Python Developer",
    // "Web Development"). A student reading that chip would be told a course is a skill.
    courseTitles = new Set([...rows.values()].map((row) => bare(row.title)).filter(Boolean));

    const takenDescriptions = new Map();
    for (const row of rows.values()) {
        const text = bare(row.description);
        if (!text) continue;
        if (!takenDescriptions.has(text)) takenDescriptions.set(text, new Set());
        takenDescriptions.get(text).add(String(row.id));
    }
    const claimedDescriptions = new Set();

    const courses = [];
    const counts = { description: 0, skills: 0, level: 0, duration: 0, certificate: 0 };
    const refused = { terms: 0, missingRow: 0, notOk: 0, sharedDescription: 0, notThisCourse: 0, pitch: 0, placeholder: 0 };
    const refusals = [];

    for (const record of Object.values(state.records || {})) {
        const row = rows.get(String(record.id));
        if (!row) { refused.missingRow += 1; continue; }
        if (denied.has(record.host)) { refused.terms += 1; continue; }
        if (record.status !== 'ok' || !record.fields) { refused.notOk += 1; continue; }
        /* THE SAME QUESTION THE READER ASKS, ASKED AGAIN. A record written before this gate existed
         * carries no verdict, and the file is the run's whole state - so an old record would be
         * applied without ever being judged. Judging here means the rule holds for every record in
         * the file, however it got there, and the reader's own verdict is not trusted to be the
         * only one. A page that is not about its row contributes nothing: the row keeps what it
         * had or stays empty, and the refusal is written down with the id and the URL. */
        const identity = record.identity && record.identity.ok === false
            ? { verdict: record.identity.verdict, ok: false, reason: record.identity.reason }
            : judgePageRecord(record, row);
        if (!identity.ok) {
            refused.notThisCourse += 1;
            refusals.push({
                id: String(row.id),
                title: row.title || '',
                url: record.finalUrl || record.url || '',
                verdict: identity.verdict,
                reason: identity.reason,
                pageTitle: record.pageTitle || '',
                fetchedAt: record.fetchedAt || '',
            });
            continue;
        }
        /* THE SECOND QUESTION, ASKED BEFORE A FIELD IS KEPT. Is this description about the course,
         * or is it selling something? A page that answers with "earn 500 dollars a day, click the
         * link" is not about the row either, and it passes the identity check because it answered
         * at the row's address. The row keeps what it had, and the refusal is written down with
         * the phrases that fired. */
        /* THE THIRD QUESTION. Is this description words at all? A page that answers with lorem
         * ipsum answered, and it is the row's own page, and nothing in it is about anything. The
         * row keeps what it had and the refusal names the words that made it fire. */
        const placeholder = record.fields.description ? judgePlaceholder(record.fields.description.value) : { placeholder: false };
        if (placeholder.placeholder) {
            refused.placeholder += 1;
            refusals.push({
                id: String(row.id),
                title: row.title || '',
                url: record.finalUrl || record.url || '',
                verdict: 'placeholder',
                reason: placeholderReason(placeholder),
                pageTitle: record.pageTitle || '',
                fetchedAt: record.fetchedAt || '',
            });
            continue;
        }
        const pitch = record.fields.description ? judgePitch(record.fields.description.value) : { pitch: false };
        if (pitch.pitch) {
            refused.pitch += 1;
            refusals.push({
                id: String(row.id),
                title: row.title || '',
                url: record.finalUrl || record.url || '',
                verdict: 'pitch',
                reason: pitchReason(pitch),
                pageTitle: record.pageTitle || '',
                fetchedAt: record.fetchedAt || '',
            });
            continue;
        }
        const fields = {};
        const fix = corrections.get(String(row.id)) || {};
        for (const [field, fact] of Object.entries(record.fields)) {
            if (fix[field]) continue;
            // the value is normalised into the catalogue's own text contract before it is compared,
            // because the row stores what the catalogue would hold, not the page's raw markup: a
            // comparison against the raw fact dropped the one description whose page carries
            // **bold**, which is how course-cunef-universidad-02ab3f left the document entirely
            const value = accept(field, fact, row);
            if (value === null) continue;
            if (!isEmpty(row[field])) {
                // the row already says something. Keep the fact only when it is this same fact,
                // already applied by an earlier run, so the document stays the whole record of
                // what was read rather than only the last run's additions
                const current = Array.isArray(row[field]) ? row[field] : String(row[field]);
                if (JSON.stringify(current) !== JSON.stringify(value)) continue;
            }
            if (field === 'description' || field === 'skills') {
                const key = bare(Array.isArray(value) ? value.join(' ') : value);
                // a sentence that already sits on another row, or on a row this run would also
                // fill, is a site-wide blurb: it describes the institution, not this course
                const holders = takenDescriptions.get(key);
                const heldByAnother = holders && [...holders].some((id) => id !== String(row.id));
                if (heldByAnother || claimedDescriptions.has(key)) { refused.sharedDescription += 1; continue; }
                claimedDescriptions.add(key);
            }
            fields[field] = {
                value,
                source: fact.source,
                url: record.finalUrl || record.url,
                fetchedAt: record.fetchedAt,
                quote: decodeEntitiesOnce(String(fact.quote || '')).slice(0, 240),
            };
            counts[field] += 1;
        }
        if (!Object.keys(fields).length) continue;
        courses.push({ id: String(row.id), title: row.title, provider: row.provider, enrollmentUrl: row.enrollmentUrl, fields });
    }
    courses.sort((a, b) => a.id.localeCompare(b.id));

    const doc = {
        generated: new Date().toISOString().slice(0, 10),
        source: 'scripts/enrichment/read-course-pages.js -> scripts/enrichment/build-course-enrichment.js',
        note: 'What each course page states about its own course, for the fields the catalogue leaves empty. Every fact names the page it was read from, the day and the words; nothing here is inferred, summarised or translated. The seed applies it (backend/lib/course-enrichment.js) and scripts/enrichment/apply-course-enrichment.js projects it into the shipped files, so a re-seed reproduces them. Hosts whose provider forbids the read are listed in database/registry/enrichment-terms.json and are not read at all.',
        pagesRead: Object.keys(state.records || {}).length,
        courses: courses.length,
        counts,
        coursesWithFacts: courses,
    };
    fs.writeFileSync(OUT, JSON.stringify(doc, null, 1) + '\n', 'utf8');
    refusals.sort((a, b) => a.id.localeCompare(b.id));
    fs.writeFileSync(REFUSALS, JSON.stringify({
        generated: new Date().toISOString().slice(0, 10),
        source: 'scripts/enrichment/build-course-enrichment.js',
        note: 'Every page that was read for a row and contributed nothing, with the row id, the URL, the page\'s own title and the sentence saying why. Two kinds: verdict fail or hold, a page that is not about its row (scripts/ingestion/lib/page-identity.js), and verdict pitch, a page whose description sells rather than describes (scripts/ingestion/lib/description-pitch.js), and verdict placeholder, a page whose description is placeholder text (scripts/ingestion/lib/description-placeholder.js). The row keeps what it had; nothing from these pages is applied to the catalogue.',
        refused: refusals.length,
        pages: refusals,
    }, null, 1) + '\n', 'utf8');

    if (process.argv.includes('--json')) {
        console.log(JSON.stringify({ out: path.relative(ROOT, OUT), courses: courses.length, counts, refused }, null, 1));
        return;
    }
    console.log(`[enrich] ${Object.keys(state.records || {}).length} page record(s) -> ${courses.length} course(s) with facts`);
    console.log(`[enrich] description ${counts.description}, skills ${counts.skills}, level ${counts.level}, duration ${counts.duration}, certificate ${counts.certificate}`);
    console.log(`[enrich] refused: ${refused.terms} record(s) on a forbidden host, ${refused.notOk} unreadable, ${refused.missingRow} not in the catalogue, ${refused.sharedDescription} description(s) another row already carries, ${refused.notThisCourse} page(s) not about their row, ${refused.pitch} description(s) that sell rather than describe, ${refused.placeholder} placeholder description(s) (written to database/registry/page-identity-refusals.json)`);
}

if (require.main === module) {
    try {
        main();
    } catch (err) {
        console.error('[enrich] failed:', err.message);
        process.exit(1);
    }
}
