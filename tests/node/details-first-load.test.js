'use strict';
/* The details page said "not in the catalogue" about records it never read.
 *
 * Measured on the deployed build on 2026-12-12, fresh session, cold cache, a details URL for an
 * internship the catalogue holds:
 *   - both of the page's reads held 12s (data/opportunities.json, then data/manual-postings.json,
 *     which it reads in sequence): "This record could not be loaded. Reload the page to try again."
 *     at 1440 and at 375.
 *   - the first two reads of opportunities.json aborted with no delay: "That record is not in the
 *     catalogue. Nothing matches id opp-nvidia-2027. It may have been removed, or the link may be
 *     mistyped." That is a verdict about a record the page never got to read, on the screen a
 *     visitor reaches by pressing any card.
 *
 * This is a source test, because the page runs in a browser and its read wrapper is not a module.
 * It holds the shape that keeps the two answers apart; the walk in the report holds the behaviour,
 * at both widths, with the read held, dropped and dead.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'pages', 'details.html'), 'utf8');
const VERDICT = 'That record is not in the catalogue';
const TRANSPORT = 'This record could not be loaded';

function between(start, end) {
  const a = PAGE.indexOf(start);
  const b = PAGE.indexOf(end, a);
  assert.ok(a > -1 && b > a, `could not find the block from ${JSON.stringify(start)} to ${JSON.stringify(end)}`);
  return PAGE.slice(a, b);
}

test('every read the page waits on goes through the retry wrapper', () => {
  assert.ok(PAGE.includes('readWithRetry(function () { return store.syncCatalog(); }'),
    'the catalogue is read without a deadline or a retry');
  assert.ok(PAGE.includes('readWithRetry(function () { return window.hytOpportunities.syncFromBackend(); }'),
    'opportunities.json is read without a deadline or a retry');
  assert.ok(/readWithRetry\(function \(\) \{\s*return fetch\('\.\.\/data\/jobs-live\.json'\)/.test(PAGE),
    'jobs-live.json is read without a deadline or a retry');
  assert.match(PAGE, /async function readWithRetry\(read, options\)/, 'the wrapper still exists');
});

test('a resolved promise is not taken as proof the file arrived', () => {
  /* opportunities.js resolves with {ok:false} when its fetch was aborted: it swallows the error
     rather than throwing. A wrapper that treats resolution as success reports one dropped read as
     "could not be loaded" instead of retrying it, which is the same mistake in the other direction. */
  assert.match(PAGE, /okWhen/, 'the wrapper takes a predicate for what counts as an answer');
  assert.match(PAGE, /okWhen: function \(v\) \{ return !\(v && v\.ok === false\); \}/,
    'the opportunities read rejects {ok:false} as an answer');
  assert.match(PAGE, /okWhen: function \(v\) \{ return Array\.isArray\(v\) && v\.length > 0; \}/,
    'the catalogue read rejects an empty list as an answer');
  const body = between('async function readWithRetry', 'async function renderDetailsPage');
  assert.match(body, /if \(acceptable\(value\)\) return \{ ok: true, value: value \};/,
    'an unacceptable value is not returned as success');
  assert.match(body, /pending = null;/, 'and the next attempt is a fresh request');
  assert.match(body, /if \(!pending \|\| pendingFailed\) start\(\);/, 'a deadline waits on the read already in flight');
});

test('the verdict is only available to a page that actually read something', () => {
  const missed = between('const missedRead', 'const head = askedId');
  assert.match(missed, /opportunityAnswered/, 'the internship path checks the opportunities read');
  assert.match(missed, /catalogueAnswered/, 'the course path checks the catalogue read');
  assert.match(missed, /jobsAnswered/, 'the job path checks the postings file');
  assert.match(missed, new RegExp(TRANSPORT), 'a missed read says the record could not be loaded');
  const missedAt = PAGE.indexOf('const missedRead');
  const verdictAt = PAGE.indexOf(VERDICT);
  assert.ok(missedAt > -1 && verdictAt > missedAt,
    'the missed-read answer comes before the verdict, so the verdict cannot be reached without a read');
});

test('a read that was not needed is not a read that failed', () => {
  /* A course id the shard already answered never reads the catalogue. Treating that as a missed
     read reported a record that is genuinely absent as "could not be loaded", which tells a reader
     to reload for something that will never appear; tests/details-empty-state.spec.ts caught it. */
  const block = between('const catalogueAnswered', 'let jobsAnswered');
  assert.match(block, /!catalogueRead\.attempted/, 'a catalogue the shard already answered counts as answered');
  assert.match(PAGE, /attempted: false \}/, 'the reads start out un-attempted rather than failed');
  assert.match(PAGE, /catalogueRead\.attempted = true/, 'and the attempt is recorded when the read runs');
});

test('what the page says about a record it did read is unchanged', () => {
  assert.ok(PAGE.includes(VERDICT), 'the verdict sentence still exists for a record that is genuinely absent');
  assert.ok(PAGE.includes('No course or internship is open'), 'and so does the no-id answer');
  assert.ok(PAGE.includes('This posting has closed'), 'and the closed-posting answer');
});

test('the deadline over the whole render is a net, not the only guard', () => {
  assert.match(PAGE, /withDeadline\(renderDetailsPage\(\), 45000/, 'the outer net is longer than the reads inside it');
  assert.ok(!/withDeadline\(renderDetailsPage\(\), 12000/.test(PAGE), 'the 12s single deadline is gone');
});
