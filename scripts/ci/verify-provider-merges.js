/*
 * Fail the build when a merged-away provider row comes back, or when the record stops describing
 * the directory the site ships.
 *
 * database/registry/provider-merges.json is the record of ten duplicate rows removed on 2026-12-11,
 * each because two rows described one institution and the removed row's own address answered with
 * the kept row's site. A merge like this has a shelf life unless something holds it: the provider
 * harvest is the last writer of this directory, and a harvest seeded from an older list would write
 * the duplicate back, no page would look wrong, and the count would quietly rise by one.
 *
 * This check reads the record, not a crawl. It fails on:
 *
 *   - a removed id still present in either copy of the directory     -> red, the merge did not hold
 *   - a kept id absent from either copy                              -> red, merged into nothing
 *   - the two copies holding different sets of provider ids          -> red, one side is stale
 *   - a course row naming a provider that was merged away            -> red, a course lost its card
 *   - the record's count disagreeing with the entries it lists       -> red, a silent edit
 *   - the same id removed twice, or kept and removed in one record   -> red, one decision per row
 *
 *   node scripts/ci/verify-provider-merges.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const MERGES = path.join(ROOT, 'database', 'registry', 'provider-merges.json');
const COURSES = path.join(ROOT, 'database', 'registry', 'courses-catalog.json');
const COPIES = [
    path.join(ROOT, 'database', 'registry', 'providers.json'),
    path.join(ROOT, 'frontend', 'data', 'providers.json'),
];

function rowId(row) {
    return String((row && (row.id || row.slug)) || '');
}

function loadRows(file) {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : parsed.providers || [];
}

/**
 * @param {{count?: number, merges?: object[]}} doc the merge record
 * @param {object[][]} copies directory rows, one array per copy, in COPIES order
 * @param {object[]} [courses] catalogue rows, for the provider names a merge must not orphan
 * @returns {string[]} problems; empty means every merge holds and the copies agree
 */
function verify(doc, copies, courses) {
    const problems = [];
    const entries = Array.isArray(doc && doc.merges) ? doc.merges.slice() : [];
    if (!entries.length) {
        problems.push('the merge record lists no entries, so it can no longer prove anything; delete it rather than shipping an empty record');
    }
    if (doc && Number(doc.count) !== entries.length) {
        problems.push(`the record says ${doc && doc.count} merge(s) and lists ${entries.length}`);
    }

    const removed = new Map();
    const kept = new Set();
    for (const entry of entries) {
        const gone = String((entry && entry.removed) || '');
        const stays = String((entry && entry.kept) || '');
        if (!gone || !stays) {
            problems.push('a merge needs both the id it removed and the id it kept');
            continue;
        }
        if (gone === stays) {
            problems.push(`${gone}: a row cannot be merged into itself`);
            continue;
        }
        if (removed.has(gone)) problems.push(`${gone}: removed twice in one record`);
        if (kept.has(gone)) problems.push(`${gone}: kept by one entry and removed by another`);
        removed.set(gone, entry);
        kept.add(stays);
    }
    for (const id of kept) {
        if (removed.has(id)) problems.push(`${id}: kept by one entry and removed by another`);
    }

    const maps = copies.map((rows) => new Map((Array.isArray(rows) ? rows : []).map((row) => [rowId(row), row])));

    for (const [id, entry] of removed) {
        const present = maps.map((map) => map.get(id));
        present.forEach((row, index) => {
            if (row) {
                problems.push(`${id}: merged into ${entry.kept} but still present in ${path.relative(ROOT, COPIES[index])}; the next export will ship the duplicate again`);
            }
        });
        maps.forEach((map, index) => {
            if (!map.get(String(entry.kept || ''))) {
                problems.push(`${id}: merged into ${entry.kept}, which ${path.relative(ROOT, COPIES[index])} does not hold`);
            }
        });
    }

    if (maps.length === 2) {
        const [a, b] = maps;
        const onlyA = [...a.keys()].filter((id) => !b.has(id));
        const onlyB = [...b.keys()].filter((id) => !a.has(id));
        if (onlyA.length || onlyB.length) {
            const show = (ids) => ids.slice(0, 3).join(', ') + (ids.length > 3 ? ` and ${ids.length - 3} more` : '');
            problems.push(`the two copies hold different providers (${path.relative(ROOT, COPIES[0])} only: ${onlyA.length ? show(onlyA) : 'none'}; ${path.relative(ROOT, COPIES[1])} only: ${onlyB.length ? show(onlyB) : 'none'}); a provider that left one side and not the other is a directory that will disagree with itself on the next export`);
        }
    }

    if (Array.isArray(courses)) {
        const names = new Map();
        for (const [id, entry] of removed) {
            const name = String((entry && entry.removed_name) || '').trim();
            if (name) names.set(name.toLowerCase(), id);
        }
        const orphaned = new Map();
        for (const course of courses) {
            const provider = String((course && course.provider) || '').trim().toLowerCase();
            if (names.has(provider)) orphaned.set(provider, (orphaned.get(provider) || 0) + 1);
        }
        for (const [provider, count] of orphaned) {
            problems.push(`${names.get(provider)}: ${count} course row(s) name "${provider}" and the provider row was merged away; a course that keeps a name no provider holds loses its card`);
        }
    }
    return problems;
}

/**
 * @param {{merges?: object[]}} doc the merge record
 * @param {object[][]} copies the directory rows, one array per copy
 * @returns {{entries: number, keptPresent: number, rows: number[]}}
 */
function summary(doc, copies) {
    const entries = (doc && doc.merges) || [];
    const maps = copies.map((rows) => new Map((Array.isArray(rows) ? rows : []).map((row) => [rowId(row), row])));
    const keptPresent = entries.filter((entry) => maps.every((map) => map.get(String(entry.kept || '')))).length;
    return { entries: entries.length, keptPresent, rows: maps.map((map) => map.size) };
}

function loadInputs() {
    const doc = JSON.parse(fs.readFileSync(MERGES, 'utf8'));
    const copies = COPIES.map(loadRows);
    const courses = JSON.parse(fs.readFileSync(COURSES, 'utf8'));
    return { doc, copies, courses };
}

function main() {
    const { doc, copies, courses } = loadInputs();
    const problems = verify(doc, copies, courses);
    const seen = summary(doc, copies);
    const report = () => console.log(`   ${seen.entries} merge(s): ${seen.keptPresent} kept row(s) present in both copies, which hold ${seen.rows[0]} and ${seen.rows[1]} provider row(s)`);
    if (problems.length) {
        for (const problem of problems) console.error(`PROVIDER-MERGE ${problem}`);
        console.error(`PROVIDER-MERGE ${problems.length} problem(s): a duplicate that comes back is a provider count that drifts, and a merge that names a row the directory no longer holds proves nothing`);
        report();
        process.exit(1);
    }
    console.log(`ok provider merges: ${seen.entries} duplicate row(s) merged away, none of them back, and the two copies hold the same ${seen.rows[0]} provider row(s)`);
    report();
}

if (require.main === module) main();

module.exports = { verify, summary, loadInputs, main, MERGES, COPIES, rowId };
