#!/usr/bin/env node
'use strict';
/*
 * Who made each Coursera course, from Coursera's own public API.
 *
 * The catalogue records the partner (`provider`) and the platform (`platform`). For a Coursera
 * row the partner is the organisation whose product the course teaches, not the author: a Guided
 * Project listed under "Google Cloud" is taught by an instructor, and Coursera says who. The
 * courses.v1 endpoint answers that with `includes=instructorIds` and `instructors.v1.fullName`;
 * both are public, no key, and the connector that fills the catalogue reads the same host.
 *
 *   node scripts/ingestion/coursera-instructors.js            # writes frontend/data/course-instructors.json
 *   node scripts/ingestion/coursera-instructors.js --check    # compares, writes nothing
 *
 * Two id shapes reach the same course. 2,112 catalogue rows carry Coursera's own course id
 * (`coursera-<apiId>`), and 2,095 hand-added rows carry `course-<org>-<hash>` with only the
 * /learn/<slug> URL. So the run reads the API's own index once (27 pages of 1,000) and matches
 * each row by api id first, then by slug, which covers both shapes with one pass.
 *
 * The output is keyed by our course id so the card can look a row up without re-reading the
 * catalogue: {"generated":"...","source":"...","courses":{"<id>":["Name"]}}. A row the API
 * returns no instructor for is absent, not empty: an empty array would claim the question was
 * asked and answered "nobody", and the card must print nothing in that case.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const CATALOGUE = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const OUT = path.join(ROOT, 'frontend', 'data', 'course-instructors.json');
const API = 'https://api.coursera.org/api/courses.v1';
const PAGE = 1000;
const PAUSE_MS = 300;

const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();

/*
 * A CATEGORY IS NOT A PERSON. Coursera's instructor field answers "who teaches this", and on 154 of
 * its own courses the answer is a group rather than a name: "Professionals in the Industry" (95
 * rows), "Subject Matter Expert" (39) and "Professionals from the Industry" (20). Copied through,
 * those print where the card names the person who teaches the course, and the card says a category
 * out loud. The list is written out rather than matched on a word: "expert" and "professional" are
 * words a real instructor's title also holds, and a rule that guessed at them would drop a person.
 *
 * A row whose only names are categories is absent, like a row the API named nobody for: the card
 * then prints the provider alone, which is what the credit line is for when there is no person. The
 * dropped answer is kept in `notAPerson` so the record still says what Coursera said and a later
 * reader can tell "nobody named" from "a category was named".
 */
const NOT_A_PERSON = new Set([
    'professionals in the industry',
    'professionals from the industry',
    'subject matter expert',
]);

const isPerson = (name) => !NOT_A_PERSON.has(clean(name).toLowerCase());

function slugOf(url) {
    const match = /coursera\.org\/learn\/([^/?#]+)/i.exec(String(url || ''));
    return match ? match[1].toLowerCase() : '';
}

function apiIdOf(row) {
    const id = String((row && row.id) || '');
    return id.startsWith('coursera-') ? id.slice('coursera-'.length) : '';
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchPage(start, attempt = 1) {
    const url = `${API}?start=${start}&limit=${PAGE}&fields=id,slug,instructorIds&includes=instructorIds`;
    let res;
    try {
        res = await fetch(url, { headers: { 'user-agent': 'hunt-your-track catalogue (+instructor attribution)' } });
    } catch (error) {
        if (attempt < 4) { await sleep(1000 * attempt); return fetchPage(start, attempt + 1); }
        throw new Error(`coursera instructors: network failed at start=${start}: ${error.message}`);
    }
    if (!res.ok && attempt < 4) { await sleep(2000 * attempt); return fetchPage(start, attempt + 1); }
    if (!res.ok) throw new Error(`coursera instructors: HTTP ${res.status} at start=${start}`);
    return res.json();
}

async function main() {
    const check = process.argv.includes('--check');
    const catalogue = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
    const rows = catalogue.filter((row) => slugOf(row.enrollmentUrl) || apiIdOf(row));
    if (!rows.length) throw new Error('coursera instructors: no Coursera rows in the catalogue');

    const namesById = new Map();
    const namesBySlug = new Map();
    let read = 0;
    let total = Infinity;

    for (let start = 0; start < total; start += PAGE) {
        const body = await fetchPage(start);
        total = (body.paging && body.paging.total) || 0;
        const people = new Map();
        for (const person of (body.linked && body.linked['instructors.v1']) || []) {
            const name = clean(person.fullName);
            if (name) people.set(String(person.id), name);
        }
        for (const element of body.elements || []) {
            const names = [];
            for (const id of element.instructorIds || []) {
                const name = people.get(String(id));
                if (name && !names.includes(name)) names.push(name);
            }
            if (!names.length) continue;
            namesById.set(String(element.id), names);
            const slug = String(element.slug || '').toLowerCase();
            if (slug && !namesBySlug.has(slug)) namesBySlug.set(slug, names);
        }
        read += (body.elements || []).length;
        process.stdout.write(`  read ${read}/${total} Coursera courses\r`);
        if (start + PAGE < total) await sleep(PAUSE_MS);
    }
    process.stdout.write('\n');

    const courses = {};
    const notAPerson = {};
    let matched = 0;
    for (const row of rows) {
        const answered = namesById.get(apiIdOf(row)) || namesBySlug.get(slugOf(row.enrollmentUrl)) || [];
        if (!answered.length) continue;
        const names = answered.filter(isPerson);
        if (names.length !== answered.length) notAPerson[row.id] = answered.filter((name) => !isPerson(name));
        if (!names.length) continue;
        courses[row.id] = names;
        matched += 1;
    }

    const document = {
        generated: new Date().toISOString().slice(0, 10),
        source: 'https://api.coursera.org/api/courses.v1?includes=instructorIds (instructors.v1 fullName), public endpoint, no key',
        note: 'Who Coursera says teaches the course. A row with no instructor is absent, not empty. The partner the catalogue files a Coursera row under is not its author unless Coursera names it as the instructor. A name that is a category rather than a person is not written here: those answers are kept in notAPerson, keyed by course id, so the row prints the provider alone and the file still records what the API said.',
        courses: Object.fromEntries(Object.entries(courses).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
        notAPerson: Object.fromEntries(Object.entries(notAPerson).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
    };
    const text = `${JSON.stringify(document, null, 1)}\n`;
    const before = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';

    console.log(`Coursera rows in the catalogue: ${rows.length}`);
    console.log(`named a person by the API: ${matched}`);
    console.log(`answered with a category instead of a person: ${Object.keys(notAPerson).length}`);
    if (check) {
        if (before !== text) {
            console.error(`DRIFT ${path.relative(ROOT, OUT)}: the API answers differently from the file on disk`);
            process.exit(1);
        }
        console.log('ok course-instructors.json matches the API');
        return;
    }
    fs.writeFileSync(OUT, text);
    console.log(`wrote ${path.relative(ROOT, OUT)} (${Buffer.byteLength(text)} bytes, ${matched} courses)`);
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
