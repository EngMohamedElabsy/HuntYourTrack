'use strict';
/**
 * The internships file: one row per posting, and a region read from the place the row states.
 *
 * On 24 December the file held 307 rows for 301 postings and 253 rows printed "Region not recorded".
 * These tests hold the two rules that fix that, and hold the committed file to them, so the next
 * hand edit or a writer that drifts fails here rather than on the page.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { regionFromLocation, deriveRegions } = require('../../backend/lib/internship-region');
const { dedupePostings, duplicateGroups, preferRicher } = require('../../backend/lib/posting-identity');

const ROOT = require('../paths').ROOT;

test('a place the row states gives its country', () => {
    assert.strictEqual(regionFromLocation('Bangkok, Thailand'), 'Thailand');
    assert.strictEqual(regionFromLocation('New York, NY'), 'United States');
    assert.strictEqual(regionFromLocation('Hoofddorp, nl'), 'Netherlands');
    assert.strictEqual(regionFromLocation('London'), 'United Kingdom');
    assert.strictEqual(regionFromLocation('Bangkok based'), 'Thailand');
    assert.strictEqual(regionFromLocation('Köln'), 'Germany');
    assert.strictEqual(regionFromLocation('Zagreb, hr'), 'Croatia');
    assert.strictEqual(regionFromLocation('San Jose, CA, USA'), 'United States');
});

test('a row that states no country gets no region, and one that states two gets none either', () => {
    assert.strictEqual(regionFromLocation(''), '');
    assert.strictEqual(regionFromLocation('Europe / Asia'), '');
    assert.strictEqual(regionFromLocation('Costa Mesa, California, United States; Riyadh, Saudi Arabia'), '');
});

test('a stated region is never overwritten', () => {
    const rows = [{ id: 'a', region: 'Egypt', location: 'Bangkok, Thailand' }];
    const out = deriveRegions(rows);
    assert.strictEqual(out.rows[0].region, 'Egypt');
    assert.deepStrictEqual(out.changed, []);
});

test('prefer keeps the row that says more, and the fold names only the rows it drops', () => {
    const rows = [
        { id: 'thin', title: 'T', orgName: 'O', desc: '', applyUrl: 'https://x/1' },
        { id: 'rich', title: 'T', orgName: 'O', desc: 'a real description', applyUrl: 'https://x/2' }
    ];
    const out = dedupePostings(rows, { prefer: preferRicher });
    assert.deepStrictEqual(out.rows.map((row) => row.id), ['rich']);
    assert.deepStrictEqual(out.dropped, ['thin'], 'the folded row is the one named, not the survivor');
    assert.strictEqual(out.rows.length + out.dropped.length, rows.length);
});

test('the committed file holds one row per posting', () => {
    const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/opportunities.json'), 'utf-8'));
    assert.deepStrictEqual(duplicateGroups(rows), [], 'no posting appears twice in the shipped file');
    const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'database/registry/opportunities.json'), 'utf-8'));
    assert.deepStrictEqual(duplicateGroups(registry), [], 'and not in the copy the seed reads');
});

test('the committed file is what its writer would write, and the CI check agrees', () => {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts/ci/repair-internships.js'), '--check'], { cwd: ROOT });
    execFileSync(process.execPath, [path.join(ROOT, 'scripts/ci/duplicate-keys.js')], { cwd: ROOT });
});
