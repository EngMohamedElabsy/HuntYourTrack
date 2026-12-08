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
        assert.deepStrictEqual(rebuilt[key], meta[key], `meta.${key} does not match the rows`);
    }
});
