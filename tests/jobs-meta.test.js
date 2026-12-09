const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { recompute } = require('../scripts/ci/recompute-jobs-meta.js');

/* The file's meta block quotes counts over the rows beside it, so the two can drift: the skills
   changed on 512 rows and with_skills still claimed 304. This holds the block to what the
   ingestion's own buildMeta produces for the rows in the file, which is the only definition. */
test('the shipped jobs meta block is what buildMeta produces for the rows it ships with', () => {
    const file = path.join(__dirname, '..', 'frontend', 'data', 'jobs-live.json');
    const { rebuilt, meta } = recompute(file);
    for (const key of Object.keys(rebuilt)) {
        // `generated` and the date inside `notes` are the day the ingest ran, not counts over the
        // rows, so they cannot be recomputed from them: buildMeta stamps today's date and the file
        // carries the day it was written, which makes this comparison fail from midnight UTC after
        // any refresh, on a file whose counts are all correct. The dates are blanked out of both
        // sides here; every count in the block is still held to buildMeta.
        // Facts about the run, not counts over the rows: buildMeta only fills these when a run
        // passes them in, so a recomputation from the file cannot produce them.
        if (key === 'generated' || key === 'board_allocation' || key === 'stale_check' || key === 'row_budget') continue;
        const stripDates = (value) => (typeof value === 'string'
            ? value.replace(/\b\d{4}-\d{2}-\d{2}\b/g, '<date>')
            : value);
        assert.deepStrictEqual(stripDates(rebuilt[key]), stripDates(meta[key]), `meta.${key} does not match the rows`);
    }
});

/* included is what the file holds for a board, so it has to equal the rows of that board in the
   file. It used to be the rows this run fetched, a constant (the cap) for every capped board, and
   37 of 57 boards disagreed with their own rows on the deployed file. The amazon board is a search
   feed whose rows carry the employer's name, so it is matched by source. */
test('every board\'s included count is the number of its rows in the file, and no board is labelled by a url segment', () => {
    const { boardKey } = require('../scripts/ingestion/ats-jobs-ingestion.js');
    const doc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'data', 'jobs-live.json'), 'utf-8'));
    const held = new Map();
    for (const row of doc.jobs) {
        const k = boardKey(row.source, row.company);
        held.set(k, (held.get(k) || 0) + 1);
    }
    const wrong = doc.meta.boards
        .filter((b) => (held.get(boardKey(b.source, b.company)) || 0) !== b.included)
        .map((b) => `${b.source}|${b.company}: included ${b.included}, rows ${held.get(boardKey(b.source, b.company)) || 0}`);
    assert.deepStrictEqual(wrong, [], 'included must equal the rows the file holds for the board');
    assert.ok(!doc.meta.boards.some((b) => b.company === 'search'), 'the amazon board is labelled Amazon, not by its url path');
});
