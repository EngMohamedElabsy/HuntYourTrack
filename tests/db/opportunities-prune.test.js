'use strict';
/**
 * A blank deadline is not an expired deadline.
 *
 *   MONGO_URI=mongodb://127.0.0.1:27018 node --test tests/opportunities-prune.test.js
 *
 * On 10 Dec 2026 the ingestion prune removed 287 opportunities from Mongo and logged 0. The
 * predicate was `deadline < today`, and an empty string sorts before every date string, so every
 * row whose source published no deadline was deleted as expired; the number that was logged came
 * from the seed-source list, not from the delete, which is why a delete of 287 printed 0.
 *
 * The three cases below are the whole bug: a blank deadline, a null one, and a real date that has
 * passed. Only the third is expired. The test also pins the count to the delete's own result, so a
 * caller cannot report a number the database did not produce.
 */
const test = require('node:test');
const assert = require('node:assert');
const { MongoClient } = require('mongodb');
const { pruneExpiredOpportunities } = require('../../scripts/ingestion/reverse-api-ingestion');

const URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27018';
const DB = 'huntyourtrack_prune_test';
const TODAY = '2026-12-11';

const CASES = [
    { id: 'blank-deadline', deadline: '', why: 'the source published no deadline' },
    { id: 'null-deadline', deadline: null, why: 'the source published no deadline, as null' },
    { id: 'passed-deadline', deadline: '2020-01-01', why: 'a real date that has passed' },
    { id: 'future-deadline', deadline: '2999-01-01', why: 'a real date that has not passed' },
];

test('the prune removes only a real deadline that has passed, and reports what it removed', async (t) => {
    let client;
    try {
        client = new MongoClient(URI, { serverSelectionTimeoutMS: 1500 });
        await client.connect();
        await client.db(DB).command({ ping: 1 });
    } catch (err) {
        t.skip(`no MongoDB at ${URI}: ${err.message}`);
        return;
    }
    const col = client.db(DB).collection('opportunities');
    try {
        await col.deleteMany({});
        await col.insertMany(CASES.map(({ id, deadline }) => ({ id, deadline })));
        const before = await col.countDocuments();

        const reported = await pruneExpiredOpportunities(client.db(DB), TODAY);

        const left = (await col.find({}, { projection: { id: 1, _id: 0 } }).toArray()).map((row) => row.id).sort();
        const removed = before - left.length;

        assert.deepStrictEqual(
            left,
            ['blank-deadline', 'future-deadline', 'null-deadline'],
            'a blank or null deadline is "no deadline published", not "expired": only passed-deadline may go'
        );
        assert.strictEqual(removed, 1, `exactly one row is expired, and ${removed} were removed`);
        assert.strictEqual(
            reported,
            removed,
            `the prune reported ${reported} and the database removed ${removed}: the count must come from the delete`
        );
    } finally {
        await col.deleteMany({}).catch(() => {});
        await client.close();
    }
});
