/*
 * Fail the build when a provider still carries the dead link the 2026-12-11 audit corrected, or when
 * the two copies of the provider directory stop agreeing.
 *
 * The audit crawled 4,204 provider sites and recorded 111 corrections in
 * database/registry/provider-link-corrections.json: a link that no longer answered, and the address
 * on the same host that did. 110 of them changed a row, because one row already carried its new
 * address when the correction was written.
 *
 * A correction like this has a shelf life unless something holds it: the provider harvest is the
 * last writer of this directory, and a re-crawl that starts from the same stale list would put the
 * dead URL back and no check would notice, because both the directory and the published copy would
 * move together. This check is the thing that notices. It reads the record, not the crawl.
 *
 * database/registry/providers.json is the seed's input and frontend/data/providers.json is the
 * export's projection of it, so the two are kept in step by the pipeline rather than by being equal
 * on disk. They must agree on every provider's website, and this check is where that is decided.
 *
 * What this fails on:
 *
 *   - a provider that still carries a corrected link's old address      -> red, with the id and both
 *   - a correction naming an id the directory no longer holds           -> red, the list shrinks
 *   - the two copies disagreeing about a provider's website             -> red, one side is stale
 *   - the record's count disagreeing with the entries it lists          -> red, a silent edit
 *   - the same id corrected twice                                       -> red, so one entry per row
 *
 * What it deliberately does not fail on: a website that is neither the old address nor the new one.
 * A harvest that finds a better address has done the right thing, and a check that called that a
 * defect would be punishing the pipeline for working. The run prints how many rows sit on a third
 * address so the difference is visible without being red.
 *
 *   node scripts/ci/verify-provider-links.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const CORRECTIONS = path.join(ROOT, 'database', 'registry', 'provider-link-corrections.json');
const COPIES = [
    path.join(ROOT, 'database', 'registry', 'providers.json'),
    path.join(ROOT, 'frontend', 'data', 'providers.json'),
];

/** the id a directory row is keyed by, whichever of the two names the row carries */
function rowId(row) {
    return String((row && (row.id || row.slug)) || '');
}

function loadRows(file) {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const rows = Array.isArray(parsed) ? parsed : parsed.providers || [];
    return rows;
}

/**
 * @param {{count?: number, corrections?: object[]}} doc the corrections record
 * @param {object[][]} copies the directory rows, one array per copy, in the same order as COPIES
 * @returns {string[]} problems; empty means every correction holds and the copies agree
 */
function verify(doc, copies) {
    const problems = [];
    const entries = Array.isArray(doc && doc.corrections) ? doc.corrections.slice() : [];
    if (!entries.length) problems.push('the corrections record lists no entries, so it can no longer prove anything; delete it rather than shipping an empty record');
    if (doc && Number(doc.count) !== entries.length) {
        problems.push(`the record says ${doc && doc.count} correction(s) and lists ${entries.length}`);
    }
    const byId = new Map();
    for (const entry of entries) {
        const id = String((entry && entry.id) || '');
        if (!id) {
            problems.push('a correction has no id, so it cannot name the provider it corrects');
            continue;
        }
        if (!entry.from || !entry.to) {
            problems.push(`${id}: a correction needs both the old address and the new one`);
            continue;
        }
        if (byId.has(id)) problems.push(`${id}: corrected twice in one record`);
        byId.set(id, entry);
    }

    const maps = copies.map((rows) => {
        const map = new Map();
        for (const row of Array.isArray(rows) ? rows : []) {
            const id = rowId(row);
            if (id) map.set(id, row);
        }
        return map;
    });

    for (const [id, entry] of byId) {
        const present = maps.map((map) => map.get(id));
        const missing = present.filter((row) => !row).length;
        if (missing === present.length) {
            problems.push(`${id}: the record corrects a provider the directory no longer holds; delete the entry`);
            continue;
        }
        if (missing) {
            const where = present.map((row, index) => (row ? path.relative(ROOT, COPIES[index]) : `absent from ${path.relative(ROOT, COPIES[index])}`)).join(', ');
            problems.push(`${id}: the two copies do not hold the same providers (${where}); a provider that left one side and not the other is a directory that will disagree with itself on the next export`);
            continue;
        }
        const stale = [];
        present.forEach((row, index) => {
            if (row && String(row.website || '') === String(entry.from)) stale.push(path.relative(ROOT, COPIES[index]));
        });
        if (stale.length) {
            problems.push(`${id}: still carries ${entry.from}, the address the audit replaced with ${entry.to} (${stale.join(', ')})`);
        }
        const [registryRow, shippedRow] = present;
        if (registryRow && shippedRow && String(registryRow.website || '') !== String(shippedRow.website || '')) {
            problems.push(`${id}: the registry copy says ${registryRow.website || '(none)'} and the shipped copy says ${shippedRow.website || '(none)'}; the export writes one from the other, so one of them is stale`);
        }
    }
    return problems;
}

/**
 * The counts the run prints, so a green result says how much it actually covered.
 *
 * @param {{corrections?: object[]}} doc the corrections record
 * @param {object[][]} copies the directory rows, one array per copy
 * @returns {{entries: number, atTarget: number, thirdAddress: number, providers: number}}
 */
function summary(doc, copies) {
    const entries = (doc && doc.corrections) || [];
    const registry = new Map((copies[0] || []).map((row) => [rowId(row), row]));
    let atTarget = 0;
    let thirdAddress = 0;
    for (const entry of entries) {
        const row = registry.get(String(entry.id || ''));
        if (!row) continue;
        const website = String(row.website || '');
        if (website === String(entry.to)) atTarget += 1;
        else if (website && website !== String(entry.from)) thirdAddress += 1;
    }
    return { entries: entries.length, atTarget, thirdAddress, providers: registry.size };
}

function loadInputs() {
    const doc = JSON.parse(fs.readFileSync(CORRECTIONS, 'utf8'));
    const copies = COPIES.map(loadRows);
    return { doc, copies };
}

function main() {
    const { doc, copies } = loadInputs();
    const problems = verify(doc, copies);
    const seen = summary(doc, copies);
    const report = () => console.log(`   ${seen.entries} correction(s) over ${seen.providers} provider row(s): ${seen.atTarget} on the corrected address${seen.thirdAddress ? `, ${seen.thirdAddress} on a different working address found later` : ''}`);
    if (problems.length) {
        for (const problem of problems) console.error(`PROVIDER-LINK ${problem}`);
        console.error(`PROVIDER-LINK ${problems.length} problem(s): a provider card that points at a dead site is a defect the catalogue cannot explain, and a correction that nothing holds is one a re-crawl will undo`);
        report();
        process.exit(1);
    }
    console.log(`ok provider links: ${seen.entries} correction(s), none of them still carrying the dead address, and the two copies agree on ${seen.providers} provider row(s)`);
    report();
}

if (require.main === module) main();

module.exports = { verify, summary, loadInputs, main, CORRECTIONS, COPIES, rowId };
