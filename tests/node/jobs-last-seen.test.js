const { test } = require('node:test');
const assert = require('node:assert');
const { backfillLastSeen, orderJobRows } = require('../../scripts/ingestion/ats-jobs-ingestion.js');

/* last_seen is the field a row-budget drop rule would act on, so the backfill has to be exact: the
   date from the sentence when the sentence has one and says the row was seen alive, and null when
   it does not. A guessed date would be a row dropped or kept for a reason nobody can check. */

test('the backfill reads the date out of the sentence that carries it', () => {
    const rows = [
        { verification: 'ATS feed returned this posting on 2026-12-09' },
        { verification: 'page loaded HTTP 200 on 2026-12-08' },
        { verification: 'page landed on https://x?error=true on 2026-12-09, off the posting' },
        { verification: 'marked stale on 2026-12-08; reason not recorded' },
        { verification: '' },
    ];
    const filled = backfillLastSeen(rows);
    assert.strictEqual(filled, 2, 'only the two sentences that say the row was seen alive');
    assert.deepStrictEqual(rows[0].last_seen, { date: '2026-12-09', how: 'feed' });
    assert.deepStrictEqual(rows[1].last_seen, { date: '2026-12-08', how: 'page' });
    assert.strictEqual(rows[2].last_seen, null, 'a landing off the posting is not a sighting of it');
    assert.strictEqual(rows[3].last_seen, null, 'a stale mark is not a sighting either');
    assert.strictEqual(rows[4].last_seen, null, 'no sentence, no date');
});

test('a row that already has a date is left alone', () => {
    const rows = [{ verification: 'ATS feed returned this posting on 2026-12-09', last_seen: { date: '2026-12-01', how: 'page' } }];
    const filled = backfillLastSeen(rows);
    assert.strictEqual(filled, 0);
    assert.deepStrictEqual(rows[0].last_seen, { date: '2026-12-01', how: 'page' });
});

test('a file with rows in three different key orders comes out in one, last_seen last', () => {
    const ls = { date: '2026-12-09', how: 'feed' };
    const rows = [
        // a re-fetched row: makeRow puts last_seen right after verification
        { title: 'a', company: 'x', verification: 'v', last_seen: ls, description_shard: 's1', apply_url: 'u1' },
        // a carried-over row: the backfill appended last_seen at the end, after a stale mark
        { title: 'b', company: 'x', apply_url: 'u2', verification: 'v', stale: true, stale_since: '2026-12-08', last_seen: null },
        // a row with no last_seen at all, and a key the order list does not name
        { apply_url: 'u3', title: 'c', extra_flag: 1, company: 'x' },
    ];
    const out = orderJobRows(rows);
    assert.deepStrictEqual(Object.keys(out[0]), ['title', 'company', 'apply_url', 'verification', 'description_shard', 'last_seen']);
    assert.deepStrictEqual(Object.keys(out[1]), ['title', 'company', 'apply_url', 'verification', 'stale', 'stale_since', 'last_seen']);
    assert.deepStrictEqual(Object.keys(out[2]), ['title', 'company', 'apply_url', 'extra_flag']);
    assert.deepStrictEqual(out[0].last_seen, ls);
    assert.strictEqual(out[1].last_seen, null, 'null stays null, it is a recorded absence');
    assert.strictEqual(rows[0].description_shard, 's1', 'the input is not mutated');
    for (const r of out) {
        const k = Object.keys(r);
        if (k.includes('last_seen')) assert.strictEqual(k[k.length - 1], 'last_seen');
    }
});
