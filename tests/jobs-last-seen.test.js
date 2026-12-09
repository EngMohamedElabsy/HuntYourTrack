const { test } = require('node:test');
const assert = require('node:assert');
const { backfillLastSeen } = require('../scripts/ingestion/ats-jobs-ingestion.js');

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
