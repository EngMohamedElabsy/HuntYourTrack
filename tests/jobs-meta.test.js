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
        if (key === 'generated' || key === 'board_allocation' || key === 'stale_check') continue;
        const stripDates = (value) => (typeof value === 'string'
            ? value.replace(/\b\d{4}-\d{2}-\d{2}\b/g, '<date>')
            : value);
        assert.deepStrictEqual(stripDates(rebuilt[key]), stripDates(meta[key]), `meta.${key} does not match the rows`);
    }
});
