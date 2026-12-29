'use strict';
/**
 * The verification pass must not write a record off on one answer.
 *
 * A 404/410 is a claim that the page is gone, and providers return one for a moment's trouble: a
 * Lever posting answered 410 at 08:53 and 200 to the same user agent at 09:30. So the answer is
 * re-asked once before it is recorded, the first answer is kept in the findings, and a retry that
 * fails on the network leaves the first verdict standing rather than inventing a better one.
 */
const test = require('node:test');
const assert = require('node:assert');
const { verdictFor } = require('../../scripts/verify/records');

const RECORD = { recordKind: 'job', id: 1, title: 'Senior Analyst, Credit & Collections', url: 'https://jobs.lever.co/aleph/example' };
const page = (status, title) => ({ status, url: RECORD.url, body: `<html><head><title>${title}</title></head><body>${title}</body></html>` });

test('a 410 that answers 200 on the second ask is not recorded as missing', async () => {
  const answers = [page(410, 'Posting not found'), page(200, RECORD.title)];
  let calls = 0;
  const verdict = await verdictFor(RECORD, async () => answers[calls++]);
  assert.strictEqual(calls, 2, 'a missing verdict must be re-asked once');
  assert.strictEqual(verdict.status, 'ok');
  assert.strictEqual(verdict.findings.reasked, true);
  assert.strictEqual(verdict.findings.firstHttpStatus, 410);
});

test('a 410 that holds on the second ask is recorded as missing, with both answers visible', async () => {
  let calls = 0;
  const verdict = await verdictFor(RECORD, async () => { calls += 1; return page(410, 'Posting not found'); });
  assert.strictEqual(calls, 2);
  assert.strictEqual(verdict.status, 'missing');
  assert.strictEqual(verdict.httpStatus, 410);
  assert.strictEqual(verdict.findings.reasked, true);
  assert.strictEqual(verdict.findings.firstHttpStatus, 410);
});

test('a retry that fails on the network leaves the first verdict standing', async () => {
  let calls = 0;
  const verdict = await verdictFor(RECORD, async () => {
    calls += 1;
    if (calls === 1) return page(404, 'Not found');
    throw new Error('socket hang up');
  });
  assert.strictEqual(verdict.status, 'missing');
  assert.strictEqual(verdict.findings.reasked, true);
  assert.match(verdict.findings.retryError, /socket hang up/);
});

test('a page that answers first time is asked once, never twice', async () => {
  let calls = 0;
  const verdict = await verdictFor(RECORD, async () => { calls += 1; return page(200, RECORD.title); });
  assert.strictEqual(calls, 1);
  assert.strictEqual(verdict.status, 'ok');
  assert.strictEqual(verdict.findings.reasked, undefined);
});
