const { test } = require('node:test');
const assert = require('node:assert');
const { datasetJob } = require('../../backend/lib/dataset-shapes');

/* The export rebuilds every jobs row from an explicit column list, so a field with no column
   behind it leaves the file without a word: a refresh run claimed 1,798 rows seen and the rows
   carried nothing. These pin both ends of last_seen - the value, its position in the row (the
   ingest writes it directly after verification, and the file is compared byte for byte), and the
   null case, which has to stay a null and not become a missing key or an empty object. */

const row = (over) => ({
    title: 'Forward Deployed Engineer',
    company: 'Palantir',
    verification: 'ATS feed returned this posting on 2026-12-09',
    last_seen_date: '2026-12-09',
    last_seen_how: 'feed',
    ...over,
});

test('the exported row carries last_seen as the date and the kind of sighting', () => {
    const out = datasetJob(row());
    assert.deepStrictEqual(out.last_seen, { date: '2026-12-09', how: 'feed' });
    // the position matters: the shipped file is compared with the export byte for byte, and the
    // ingest appends the key when it backfills a row carried over from the previous file
    const keys = Object.keys(out);
    assert.strictEqual(keys[keys.length - 1], 'last_seen', 'last_seen is published last in the row');
});

test('a row with no sighting publishes null, and the key is still there', () => {
    const out = datasetJob(row({ last_seen_date: null, last_seen_how: null }));
    assert.ok('last_seen' in out, 'the key must be published even when there is no sighting');
    assert.strictEqual(out.last_seen, null, 'a null sighting is not an empty object');
});

test('a page sighting keeps its kind', () => {
    const out = datasetJob(row({ last_seen_how: 'page', verification: 'page loaded HTTP 200 on 2026-12-08' }));
    assert.deepStrictEqual(out.last_seen, { date: '2026-12-09', how: 'page' });
});
