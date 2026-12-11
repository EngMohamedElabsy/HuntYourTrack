'use strict';
/**
 * A free claim is a claim about the source, so the source has to be one that says it.
 *
 *   node --test tests/free-claims.test.js
 *
 * Three fields have now outlived the code that produced them: "Free Audit / Verified Option" was a
 * label no source states and the feed had stopped returning; 25 Coursera rows kept a free claim
 * after the certificates field they were derived from began returning only a verified certificate;
 * and 936 OpenLearn rows shipped with no claim at all because the connector's field list said the
 * records state no price, which was true of the records and false of the platform. Each one was
 * found by reading the data against the source, which is the check this file makes mechanical.
 *
 * The rule is two-sided on purpose. A row may not be marked free unless its platform is on the list
 * in database/registry/free-platforms.json, and a platform on that list may not ship a row without
 * the claim: over-claiming shows a learner a price they will not pay, and under-claiming hides a
 * free course from a catalogue whose whole promise is free. The list names the page that says it, so
 * a platform is added by reading a page, not by adding a name that sounds plausible.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const LIST_FILE = path.join(ROOT, 'database', 'registry', 'free-platforms.json');
const COPIES = [
    ['frontend/data/courses-catalog.json', path.join(ROOT, 'frontend', 'data', 'courses-catalog.json')],
    ['database/registry/courses-catalog.json', path.join(ROOT, 'database', 'registry', 'courses-catalog.json')],
    ['database/nosql/courses-catalog.json', path.join(ROOT, 'database', 'nosql', 'courses-catalog.json')]
];

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

const list = readJson(LIST_FILE);
const allowed = new Map((list.platforms || []).map((entry) => [entry.platform, entry]));
const copies = COPIES.map(([label, file]) => [label, readJson(file)]);

const platformOf = (row) => (row && typeof row.platform === 'string' ? row.platform : '');

test('every platform on the list names the page that says its courses are free', () => {
    assert.ok(list.platforms && list.platforms.length > 0, 'the list is empty, so no row could be marked free');
    for (const entry of list.platforms) {
        assert.ok(entry.platform, 'an entry has no platform name');
        assert.match(String(entry.basis || ''), /^https:\/\//, `${entry.platform}: basis must be the page a person can read`);
        assert.ok(String(entry.statement || '').length > 20, `${entry.platform}: the entry does not say what the page states`);
        assert.match(String(entry.read || ''), /^\d{4}-\d{2}-\d{2}$/, `${entry.platform}: the entry does not say when the page was read`);
    }
});

test('no row is marked free on a platform the list does not name', () => {
    for (const [label, rows] of copies) {
        const offenders = rows.filter((row) => row.isFree === true && !allowed.has(platformOf(row)));
        const names = offenders.slice(0, 10).map((row) => `${row.id} (${platformOf(row) || 'no platform'})`);
        assert.deepStrictEqual(
            offenders.map((row) => row.id),
            [],
            `${label}: ${offenders.length} row(s) claim free on a platform whose own pages are not on the list: ${names.join(', ')}`
        );
    }
});

test('every row of a platform that states free carries the claim', () => {
    for (const [label, rows] of copies) {
        for (const [platform, entry] of allowed) {
            const onPlatform = rows.filter((row) => platformOf(row) === platform);
            const missing = onPlatform.filter((row) => row.isFree !== true);
            assert.deepStrictEqual(
                missing.map((row) => row.id),
                [],
                `${label}: ${platform} states its courses are free (${entry.basis}) but ${missing.length} of its ${onPlatform.length} row(s) do not say so`
            );
        }
    }
});

test('the list has no entry the catalogue never uses', () => {
    const shipped = copies[0][1];
    const used = new Set(shipped.map(platformOf));
    const unused = [...allowed.keys()].filter((platform) => !used.has(platform));
    assert.deepStrictEqual(unused, [], `the list names platform(s) with no row in the catalogue: ${unused.join(', ')}`);
});

test('every copy of the catalogue makes the same free claim', () => {
    const shipped = new Map(copies[0][1].map((row) => [row.id, row]));
    for (const [label, rows] of copies.slice(1)) {
        const disagreements = [];
        for (const row of rows) {
            const other = shipped.get(row.id);
            if (!other) continue;
            const a = row.isFree === undefined ? null : row.isFree;
            const b = other.isFree === undefined ? null : other.isFree;
            if (a !== b) disagreements.push(`${row.id} (${a} here, ${b} shipped)`);
        }
        assert.deepStrictEqual(disagreements, [], `${label} disagrees with frontend/data on ${disagreements.length} row(s): ${disagreements.slice(0, 5).join(', ')}`);
    }
});

test('the words a page prints come from the same list this file holds the catalogue to', () => {
    /* frontend/js/labels.js carries the platform names so a page can say "Free" instead of "Free to
       audit" without fetching anything. That copy is only honest while it matches this list, so the
       two are compared here: a platform added to one and not the other fails, instead of quietly
       changing what a page says about a price. */
    const labels = require('../frontend/js/labels');
    assert.deepStrictEqual(
        labels.FREE_PLATFORMS.slice().sort(),
        [...allowed.keys()].sort(),
        'frontend/js/labels.js and database/registry/free-platforms.json name different platforms'
    );
});
