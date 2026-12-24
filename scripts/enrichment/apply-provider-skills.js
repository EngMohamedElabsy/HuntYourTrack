#!/usr/bin/env node
'use strict';
/**
 * Put the skills a provider published on its own course page onto that course's row.
 *
 *   node scripts/enrichment/apply-provider-skills.js            report what would change
 *   node scripts/enrichment/apply-provider-skills.js --write    write it
 *   node scripts/enrichment/apply-provider-skills.js --check    exit 1 unless the tree already says it
 *
 * WHY THIS FILE EXISTS. frontend/js/course-skills.js reads two fields on a course row that mean two
 * different things: `skills`, this site's own keyword match over the title and description
 * (scripts/ingestion/lib/skill-match.js), and `providerSkills`, the list the provider published on
 * the course's own page. The page reader (scripts/enrichment/read-course-pages.js) has been writing
 * what it finds into database/registry/page-reads/courses.json since 13 December, and the render
 * that draws the list with its citation landed at 673ca92 - but nothing carried the read list onto a
 * shipped row, so the provider branch never drew and every course page showed only our match. This
 * is the missing half: page-reads -> the catalogue the pages read.
 *
 * WHAT MAY BE PUBLISHED, AND WHAT MAY NOT. The reader accepts six headings, because all six carry a
 * list the page states, and it is right to: an outcomes list is what the page says. But three of
 * those headings - "What you'll learn", "Learning outcomes", "Topics covered" - introduce outcomes,
 * and an outcome ("Build effective marketing plans with confidence") is not a skill. Publishing one
 * as the course's skills would put a sentence where a skill belongs and label it the provider's. So
 * a list is published only when its recorded heading names skills, and the test for that is
 * headingNamesSkills() in scripts/enrichment/lib/extract.js - the reader's own vocabulary, not a
 * second copy of it.
 *
 * The other gates are the same shape: the page has to have been read (status ok), the list has to be
 * non-empty, the page has to be about the row when the reader recorded a verdict on that
 * (record.identity), and the row has to exist in the catalogue. Every record is counted under the
 * reason it was refused, so the report says why the shipped number is smaller than the read one.
 *
 * WHAT IT FINDS TODAY, AND WHY THE NUMBER IS ONE. Read this before looking for a bug. 2,541 provider
 * pages have been read; four carried a list the reader recognised, and one of the four is a skills
 * list - the other three sit under a heading that names outcomes ("What you'll learn" twice, and
 * "LEARNING OUTCOMES" once, where the list is a course-features box of hours, projects and
 * assignments). So one row of 34,589 carries providerSkills, and that is the expected state of this
 * document rather than a projection that is not running.
 *
 * The reason is not this rule. coursera.org is in page-reads' own skippedHosts with status "terms"
 * (14 December): the reader does not read it, because its Terms forbid it. Coursera is the provider
 * that publishes a clean skills list, and it publishes it under "Skills you'll gain" - a heading the
 * reader already accepts - next to a "What you'll learn" that on the same page is two outcome
 * sentences ("Build machine learning models in Python using..."). Loosening the heading rule to take
 * that one would publish a sentence in a skills field, which is worse than an empty one. So the rule
 * is doing what the pages ask of it; the number is small because the one provider with a list is the
 * one we do not read. Reading Coursera is the owner's decision, not a lane's fix: until he makes it,
 * this field stays at one course, and one of 34,589 is the answer rather than the symptom.
 *
 * WHAT A ROW GAINS.
 *   providerSkills      the items as published, in the page's order, nothing folded or trimmed
 *   providerSkillsFrom  { url, readAt, heading } - the page read, the day it was read, and the
 *                       heading the list sat under, which is the thing that decided it was a list
 *
 * WHERE IT IS WRITTEN. The two catalogue copies the site and the seed read, home.json when one of
 * its sixty rows gained a list, and the detail page's shards, regenerated from the catalogue that
 * was just written (scripts/build/course-shards.js). The keys go in immediately before
 * descriptionSource, which stays last, because that is the order the exporter writes and what
 * tests/catalogue-key-order asserts on every row.
 *
 * THIS WRITER RUNS LAST. backend/lib/dataset-files.js builds a catalogue row from the database's
 * columns, and there is no column for these two fields, so `npm run data:export` writes rows without
 * them. That is not a fault to paper over: page-reads/courses.json is the durable record of what was
 * read, and re-running this script after any catalogue write restores the field on every row. Run it
 * after data:export and before shards:build, or run it after both - it regenerates the shards
 * itself.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PAGES = path.join(ROOT, 'database', 'registry', 'page-reads', 'courses.json');
const COPIES = [
    path.join(ROOT, 'database', 'registry', 'courses-catalog.json'),
    path.join(ROOT, 'frontend', 'data', 'courses-catalog.json'),
];
const HOME = path.join(ROOT, 'frontend', 'data', 'home.json');

/* The rule that decides what may be published is the export's own: backend/lib/provider-skills.js
   reads page-reads and applies it, and dataset-files.js merges the result into every catalogue row it
   builds. This script runs the same function over the tree, for a checkout with no database behind
   it, and then regenerates the shards. One rule, two callers. */
const { providerSkillsByCourse, decide } = require(path.join(ROOT, 'backend', 'lib', 'provider-skills.js'));
const shards = require(path.join(ROOT, 'scripts', 'build', 'course-shards.js'));

const write = process.argv.includes('--write');
const check = process.argv.includes('--check');

/** The row with its provider facts, in the exporter's key order: descriptionSource stays last. */
function withProviderFacts(row, entry) {
    const out = {};
    for (const key of Object.keys(row)) {
        if (key === 'providerSkills' || key === 'providerSkillsFrom' || key === 'descriptionSource') continue;
        out[key] = row[key];
    }
    out.providerSkills = entry.skills.slice();
    out.providerSkillsFrom = { url: entry.url, readAt: entry.readAt, heading: entry.heading };
    if (Object.prototype.hasOwnProperty.call(row, 'descriptionSource')) out.descriptionSource = row.descriptionSource;
    return out;
}

function sameFacts(row, entry) {
    if (!row || !Array.isArray(row.providerSkills) || !row.providerSkillsFrom) return false;
    if (row.providerSkills.join('\u0000') !== entry.skills.join('\u0000')) return false;
    const from = row.providerSkillsFrom;
    return from.url === entry.url && from.readAt === entry.readAt && from.heading === entry.heading;
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');

function main() {
    const doc = readJson(PAGES);
    const records = Object.values(doc.records || {});

    const published = providerSkillsByCourse(PAGES);
    const refused = new Map();
    let listsRead = 0;
    for (const record of records) {
        const answer = decide(record);
        if (!answer) continue;
        listsRead += 1;
        if (answer.refused) refused.set(answer.refused, (refused.get(answer.refused) || 0) + 1);
    }

    const copies = COPIES.map((file) => ({ file, rows: readJson(file) }));
    const known = new Set(copies[1].rows.map((row) => String(row.id)));
    const orphans = [];
    for (const id of [...published.keys()]) {
        if (!known.has(id)) {
            orphans.push(id);
            published.delete(id);
            refused.set('the course is not in the catalogue', (refused.get('the course is not in the catalogue') || 0) + 1);
        }
    }

    const changed = [];
    for (const copy of copies) {
        copy.next = copy.rows.map((row) => {
            const entry = published.get(String(row.id));
            if (!entry) return row;
            if (sameFacts(row, entry)) return row;
            if (copy.file === COPIES[1]) changed.push(row.id);
            return withProviderFacts(row, entry);
        });
    }

    const home = readJson(HOME);
    const homeBefore = JSON.stringify(home.courses);
    home.courses = (home.courses || []).map((row) => {
        const entry = published.get(String(row.id));
        return entry && !sameFacts(row, entry) ? withProviderFacts(row, entry) : row;
    });
    const homeChanged = JSON.stringify(home.courses) !== homeBefore;

    const summary = {
        records: records.length,
        listsRead,
        published: published.size,
        refusedByReason: Object.fromEntries([...refused.entries()].sort()),
        rowsChanged: changed.length,
        homeRowsChanged: homeChanged ? home.courses.filter((row) => published.has(String(row.id))).length : 0,
        written: published.size
            ? [...published.entries()].map(([id, entry]) => ({
                id,
                heading: entry.heading,
                skills: entry.skills.length,
                url: entry.url,
                readAt: entry.readAt,
            }))
            : [],
    };

    if (check) {
        const missing = [];
        for (const copy of copies) {
            for (const row of copy.rows) {
                const entry = published.get(String(row.id));
                if (entry && !sameFacts(row, entry)) missing.push(`${path.relative(ROOT, copy.file)} ${row.id}`);
            }
        }
        if (homeChanged) missing.push('frontend/data/home.json');
        if (missing.length) {
            console.error(`[provider-skills] ${missing.length} place(s) do not carry what page-reads says; run with --write`);
            missing.slice(0, 5).forEach((line) => console.error(`  ${line}`));
            process.exit(1);
        }
        console.log(JSON.stringify({ check: 'ok', ...summary }, null, 1));
        return;
    }

    if (!write) {
        console.log(JSON.stringify({ dryRun: true, ...summary }, null, 1));
        return;
    }

    if (!changed.length && !homeChanged) {
        console.log(JSON.stringify({ written: false, unchanged: true, ...summary }, null, 1));
        return;
    }

    for (const copy of copies) writeJson(copy.file, copy.next);
    if (homeChanged) writeJson(HOME, home);
    // the detail page's fast path, regenerated from the catalogue that was just written
    shards.main();
    console.log(JSON.stringify({ written: true, ...summary }, null, 1));
}

if (require.main === module) {
    try {
        main();
    } catch (err) {
        console.error('[provider-skills] failed:', err.message);
        process.exit(1);
    }
}

module.exports = { withProviderFacts };
