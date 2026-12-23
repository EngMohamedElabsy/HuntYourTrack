/* A field the card reads and the index does not carry is a silent fault, twice over in one day.
 *
 * On 23 December the card's rating went missing because `rating` and `reviewsCount` were not in the
 * index builder's FIELDS list, and then its topics row went missing for the same reason: the card
 * draws from catalogue-index.json, the index is built from a hand-kept field list, and a field
 * missing from that list is undefined on the card with no error anywhere. Both were found by the
 * user looking at a card, not by a test.
 *
 * So this test reads the renderer's own source for the fields it takes off an item, reads the
 * builder's own FIELDS list, and fails when a field the card reads is not in it. The list is
 * derived from the code on both sides; nothing here is a second copy of either.
 *
 * EXEMPT holds the fields the card reads from the full record rather than from the index - the
 * description the page fills after the card is drawn, the addresses it links to, and the aliases a
 * posting uses instead of the course field names. Each is named with why, so the next person can
 * tell an exemption from an oversight.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const RENDERER = path.join(ROOT, 'frontend', 'js', 'catalog-store.js');
const BUILDER = path.join(ROOT, 'scripts', 'build', 'catalogue-index.js');

/* The fields the card reads from the full catalogue row rather than from the index, and why. Kept
 * short on purpose: everything else is derived from the data and the code, not listed here. */
const EXEMPT = new Set([
    // the prose: fillCardRecords fetches it after the card is drawn, on purpose (it is 8.55 MB)
    'description', 'desc', 'descEn', 'descriptionSource',
    // the record's own address: the card links to it, and the details page reads it from the shard
    'enrollmentUrl', 'source_url'
]);

/* The test's question is narrow on purpose: a field the CATALOGUE carries, that the card reads, and
 * that the index drops. A field only a posting row carries is not the index's business - the index
 * summarises courses-catalog.json - so the catalogue's own field names decide what is in scope, and
 * they are read from the data rather than written down here. */
function catalogueFields() {
    const at = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
    const doc = JSON.parse(fs.readFileSync(at, 'utf8'));
    const rows = Array.isArray(doc) ? doc : Object.values(doc);
    const fields = new Set();
    for (const row of rows.slice(0, 400)) {
        if (row && typeof row === 'object' && !Array.isArray(row)) Object.keys(row).forEach((k) => fields.add(k));
    }
    return fields;
}

function readIndexFields() {
    const source = fs.readFileSync(BUILDER, 'utf8');
    const start = source.indexOf('const FIELDS = [');
    assert.ok(start > -1, 'the builder no longer declares FIELDS');
    const end = source.indexOf('];', start);
    const block = source.slice(start, end);
    const fields = new Set();
    const re = /'([a-zA-Z_][\w]*)'/g;
    let m;
    while ((m = re.exec(block))) fields.add(m[1]);
    return fields;
}

function readRendererFields() {
    const source = fs.readFileSync(RENDERER, 'utf8');
    const fields = new Set();
    const dot = /\bitem\.([A-Za-z_$][\w$]*)/g;
    const bracket = /\bitem\[\s*['"]([A-Za-z_$][\w$]*)['"]\s*\]/g;
    let m;
    while ((m = dot.exec(source))) fields.add(m[1]);
    while ((m = bracket.exec(source))) fields.add(m[1]);
    return fields;
}

test('every field the card reads off an item is either in the index or exempted with a reason', () => {
    const indexed = readIndexFields();
    const read = readRendererFields();
    const catalogue = catalogueFields();
    const missing = [...read]
        .filter((f) => catalogue.has(f) && !indexed.has(f) && !EXEMPT.has(f))
        .sort();
    assert.deepStrictEqual(missing, [],
        'the card reads these fields and catalogue-index.json does not carry them, so they are '
        + 'undefined on every card the index draws: ' + missing.join(', ')
        + '\nEither add them to FIELDS in scripts/build/catalogue-index.js and rebuild the index, or '
        + 'add them to EXEMPT above with the reason the card reads them from the shard instead.');
});

test('the fields this morning lost are in the index', () => {
    const indexed = readIndexFields();
    for (const field of ['rating', 'reviewsCount', 'topics']) {
        assert.ok(indexed.has(field), `${field} is missing from FIELDS again`);
    }
});
