/* A source that goes quiet is the failure nobody sees.
 *
 * When a connector answers 200 with an empty list, the merge keeps every row the catalogue already
 * holds, the floor sees no loss, and the run printed "ok". A harvest that stopped listing anything
 * was indistinguishable from a harvest that had nothing new: the site would stop moving and the only
 * line saying so said ok. It is a warning rather than a failure - a provider that empties itself can
 * be a decision - but it may not be silent, in the run report or on the run's own line.
 */
const test = require('node:test');
const assert = require('node:assert');
const { runProvider, reportLine } = require('../../scripts/ingestion/run-providers.js');

function quietProvider() {
  return {
    name: 'quiet-source',
    platform: 'Quiet Platform',
    provider: 'Quiet Provider',
    terms: { reuse: 'permitted' },
    spec: () => ({ produces: ['title'] }),
    discover: async () => [],
    read: async () => [],
    transform: () => null,
  };
}

test('a connector that lists nothing says so, and names the rows the catalogue kept', async () => {
  const report = await runProvider(quietProvider(), { existingRows: 42, useState: false, persist: false });
  assert.strictEqual(report.status, 'ok', 'it is still a run, not a failure');
  assert.ok(report.warning && report.warning.kind === 'quiet-source', 'the report carries the warning');
  assert.strictEqual(report.warning.existing, 42, 'and the number of rows it did not touch');
  const line = reportLine(report);
  assert.match(line, /WARNING — answered with no records/, 'the run line says what happened');
  assert.match(line, /kept its 42 row/, 'and what the catalogue did about it');
});

test('a source with nothing to lose is not warned about', async () => {
  const report = await runProvider(quietProvider(), { existingRows: 0, useState: false, persist: false });
  assert.strictEqual(report.status, 'ok');
  assert.ok(!report.warning, 'no rows yesterday means nothing went quiet');
  assert.ok(!/WARNING/.test(reportLine(report)), 'and the line stays a plain ok');
});

test('a source that answers with rows is never warned about', () => {
  const line = reportLine({ provider: 'p', status: 'ok', fetched: 3, accepted: 3, rejected: 0, notModified: 0, errors: 0, retries: 0, durationMs: 5, reasons: {} });
  assert.ok(!/WARNING/.test(line), 'a healthy run prints what it always printed');
});
