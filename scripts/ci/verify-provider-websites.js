/*
 * Fail the build when a provider row's website status stops matching the record that explains it,
 * or when a status is carried without the date it was checked.
 *
 * database/registry/provider-website-status.json is the record of the 2026-12-11 link check: every
 * provider row whose website was changed or decided by it, what the finding was, and the evidence.
 * A status is a claim about the outside world, and it ages: "verified" written in December is a lie
 * in March unless it carries the day it was verified. So the date is part of the shape, not a note.
 *
 * This fails on:
 *
 *   - a row carrying a status the record does not explain            -> red, a claim with no evidence
 *   - a record entry whose row carries a different status or date    -> red, one of the two is stale
 *   - "unsourced" on a row that still carries a website              -> red, it points at nothing
 *   - "verified" / "successor" / "unreachable" with no website       -> red, the status describes a URL
 *   - a status or a record entry with no checked date                -> red, a claim with no vintage
 *   - the record's count disagreeing with its rows                   -> red, a silent edit
 *
 *   node scripts/ci/verify-provider-websites.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const RECORD = path.join(ROOT, 'database', 'registry', 'provider-website-status.json');
const COPIES = [
    path.join(ROOT, 'database', 'registry', 'providers.json'),
    path.join(ROOT, 'frontend', 'data', 'providers.json'),
];
const STATUSES = new Set(['verified', 'successor', 'unreachable', 'unsourced']);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const rowId = (row) => String((row && (row.id || row.slug)) || '');
const loadRows = (file) => {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : parsed.providers || [];
};

/**
 * @param {{count?: number, checked?: string, rows?: object[]}} doc the status record
 * @param {object[][]} copies directory rows, one array per copy, in COPIES order
 * @returns {string[]} problems; empty means every status is explained, dated, and matches its row
 */
function verify(doc, copies) {
    const problems = [];
    const entries = Array.isArray(doc && doc.rows) ? doc.rows.slice() : [];
    if (!entries.length) {
        problems.push('the status record lists no rows, so it can no longer prove anything; delete it rather than shipping an empty record');
    }
    if (doc && Number(doc.count) !== entries.length) {
        problems.push(`the record says ${doc && doc.count} row(s) and lists ${entries.length}`);
    }
    if (doc && doc.checked && !ISO.test(String(doc.checked))) {
        problems.push(`the record's own checked date is "${doc.checked}", which is not a day`);
    }

    const byId = new Map();
    for (const entry of entries) {
        const id = String((entry && entry.id) || '');
        if (!id) {
            problems.push('a record row has no id, so it cannot name the provider it explains');
            continue;
        }
        if (byId.has(id)) problems.push(`${id}: explained twice in one record`);
        byId.set(id, entry);
        const status = String((entry && entry.status) || '');
        if (!STATUSES.has(status)) problems.push(`${id}: "${status}" is not one of ${[...STATUSES].join(', ')}`);
        if (!ISO.test(String((entry && entry.checked) || ''))) problems.push(`${id}: no checked day, so the claim has no vintage`);
        if (!String((entry && entry.reason) || '').trim()) problems.push(`${id}: a status needs a reason a person can read`);
    }

    const maps = copies.map((rows) => new Map((Array.isArray(rows) ? rows : []).map((row) => [rowId(row), row])));

    for (const [id, entry] of byId) {
        const present = maps.map((map) => map.get(id));
        if (present.every((row) => !row)) {
            problems.push(`${id}: the record explains a provider the directory no longer holds; delete the entry`);
            continue;
        }
        present.forEach((row, index) => {
            if (!row) {
                problems.push(`${id}: missing from ${path.relative(ROOT, COPIES[index])}, so the two copies no longer say the same thing about it`);
                return;
            }
            const where = path.relative(ROOT, COPIES[index]);
            const status = String(row.website_status || '');
            const website = String(row.website || '');
            if (!status) {
                problems.push(`${id}: ${where} carries no website_status but the record explains one`);
                return;
            }
            if (status !== String(entry.status)) problems.push(`${id}: ${where} says "${status}" and the record says "${entry.status}"`);
            if (String(row.website_checked || '') !== String(entry.checked)) {
                problems.push(`${id}: ${where} says it was checked ${row.website_checked || '(never)'} and the record says ${entry.checked}`);
            }
            if (status === 'unsourced' && website) {
                problems.push(`${id}: ${where} is unsourced and still carries ${website}; an unsourced row points at nothing`);
            }
            if (status !== 'unsourced' && !website) {
                problems.push(`${id}: ${where} is "${status}" and carries no website; the status describes a URL`);
            }
            if (!String(row.website_note || '').trim()) {
                problems.push(`${id}: ${where} carries a status with no note saying why`);
            }
        });
    }

    for (const [index, map] of maps.entries()) {
        for (const [id, row] of map) {
            if (row && row.website_status && !byId.has(id)) {
                problems.push(`${id}: ${path.relative(ROOT, COPIES[index])} carries website_status "${row.website_status}" that no record explains`);
            }
        }
    }
    return problems;
}

function summary(doc, copies) {
    const entries = (doc && doc.rows) || [];
    const counts = {};
    for (const entry of entries) counts[entry.status] = (counts[entry.status] || 0) + 1;
    const maps = copies.map((rows) => new Map((Array.isArray(rows) ? rows : []).map((row) => [rowId(row), row])));
    return { entries: entries.length, counts, rows: maps.map((map) => map.size), checked: doc && doc.checked };
}

function loadInputs() {
    const doc = JSON.parse(fs.readFileSync(RECORD, 'utf8'));
    return { doc, copies: COPIES.map(loadRows) };
}

function main() {
    const { doc, copies } = loadInputs();
    const problems = verify(doc, copies);
    const seen = summary(doc, copies);
    const report = () => console.log(`   ${seen.entries} row(s) with a status, checked ${seen.checked}: ${Object.entries(seen.counts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    if (problems.length) {
        for (const problem of problems) console.error(`PROVIDER-WEBSITE ${problem}`);
        console.error(`PROVIDER-WEBSITE ${problems.length} problem(s): a status nobody can date is a claim that rots, and one the record does not explain cannot be checked`);
        report();
        process.exit(1);
    }
    console.log(`ok provider websites: ${seen.entries} status row(s), every one dated and matching the directory`);
    report();
}

if (require.main === module) main();

module.exports = { verify, summary, loadInputs, main, RECORD, COPIES, rowId, STATUSES };
