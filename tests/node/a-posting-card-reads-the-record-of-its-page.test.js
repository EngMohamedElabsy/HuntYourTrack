'use strict';
/**
 * A posting card is drawn from the record of what its own page published.
 *
 *   node --test tests/a-posting-card-reads-the-record-of-its-page.test.js
 *
 * scripts/ingestion/harvest-posting-images.js reads each posting's page once and writes
 * database/registry/posting-images.json: the picture the page published, its kind and pixels, or a
 * record saying the page publishes none. That registry is the record. The build used to reach a
 * posting's picture only through frontend/data/card-images-og.json, which has three writers and whose
 * posting half was last written by a script that never reads a posting page - measured on 26
 * December 2026: 2,226 postings answered, 44 of them in the map, and 81 banners the page did publish
 * fell to a track plate. A card painting a plate over a picture we already hold is a card that says
 * something untrue about the posting.
 *
 * So this walks the postings rather than naming suspects: for every row that carries no picture of
 * its own, a registry entry whose url belongs to the page must reach the card as that url. An entry
 * with no url is a page that was read and publishes none, and the plate is then the true thing to
 * draw - that half is asserted too, so the test cannot be satisfied by painting every card.
 *
 * The gates are not copied here: belongsToPage and isBoardFurniture are the build's own modules, so a
 * change to either rule changes this test with it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { loadCdnRegistry, imageBelongsToPage } = require('../../scripts/ingestion/lib/image-source');
const { isBoardFurniture } = require('../../scripts/ingestion/lib/posting-image');

const ROOT = path.resolve(__dirname, '..', '..');
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')); } catch (err) { return d; } };

const rows = readJson('frontend/data/jobs-live.json', { jobs: [] }).jobs || [];
const registry = readJson('database/registry/posting-images.json', { entries: {} }).entries || {};
const map = readJson('frontend/data/card-images.json', {});
const cdns = loadCdnRegistry();

/* the same id rule the build and the client use, so the test asks the map the way the card does */
const jobId = (job) => {
    const url = String((job && job.apply_url) || '').trim().split('#')[0];
    if (url) return url.slice(0, 140);
    return (String(job.title || '').trim().toLowerCase() + '|' + String(job.company || '').trim().toLowerCase()).slice(0, 140);
};
const keyOf = (job) => `job:${jobId(job)}`;
const ownPicture = (job) => String((job.image && job.image.url) || job.thumbnail || '').trim();

test('a picture the page published reaches the card even when the row does not carry it', () => {
    const missed = [];
    let checked = 0;
    for (const job of rows) {
        if (ownPicture(job)) continue;                       // the row already carries one
        const entry = registry[keyOf(job)];
        if (!entry || !entry.url) continue;                  // not read, or read and answered none
        if (isBoardFurniture(entry.url)) continue;           // the board's own file is refused by design
        const belongs = imageBelongsToPage(entry.url, String(job.apply_url || ''), { registry: cdns });
        if (!belongs.ok) continue;                           // a picture from somewhere else is not this posting's
        checked += 1;
        const card = map[keyOf(job)] || {};
        if (card.tier !== 1 || String(card.url || '') !== String(entry.url)) {
            missed.push(`${keyOf(job)}: the page published ${entry.url}, the card has tier ${card.tier || 'none'} ${card.url || ''}`);
        }
    }
    /* an empty walk cannot pass. The floor is on the registry's coverage of the file, not on this
       branch of the walk, because most rows carry their picture already and skipping them is right:
       if the registry stops answering, the coverage assertion says so. */
    const answered = rows.filter((job) => registry[keyOf(job)]).length;
    assert.ok(answered > 1000, `the registry answers only ${answered} of ${rows.length} posting(s)`);
    assert.ok(checked > 0, 'no posting in the file relies on the registry for its picture, so this test proves nothing today');
    assert.deepStrictEqual(missed, [], `${missed.length} posting(s) publish a picture their card does not draw:\n${missed.slice(0, 5).join('\n')}`);
});

test('a page that was read and publishes no picture is drawn as its plate, not left blank', () => {
    const unread = [];
    let checked = 0;
    for (const job of rows) {
        if (ownPicture(job)) continue;
        const entry = registry[keyOf(job)];
        if (!entry || entry.url || !entry.none) continue;    // only the settled "publishes none" answers
        checked += 1;
        const card = map[keyOf(job)] || {};
        if (card.tier !== 2) unread.push(`${keyOf(job)}: the page publishes no picture and the card has tier ${card.tier || 'none'}`);
    }
    assert.ok(checked > 100, `the walk found only ${checked} settled no-picture posting(s)`);
    assert.deepStrictEqual(unread, [], `${unread.length} posting(s) fall outside a plate:\n${unread.slice(0, 5).join('\n')}`);
});

test('every posting in the file has a card, so no posting is missing from the map', () => {
    const missing = rows.filter((job) => !map[keyOf(job)]).map(keyOf);
    assert.deepStrictEqual(missing, [], `${missing.length} posting(s) have no card entry`);
});
