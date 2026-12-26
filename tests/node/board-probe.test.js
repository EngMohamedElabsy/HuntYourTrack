'use strict';
/**
 * What a board's answer means.
 *
 * The cases are the measured ones: SmartRecruiters answered 200 with an empty list for the display
 * name "AECOM" and 200 with 100 postings for the real slug "aecom2" on a running stack
 * 2026-12-08, so a status-only check certifies a board that reads nothing. dopay answers 200 with
 * no postings and that board is genuinely empty. The two must not read the same.
 */
const test = require('node:test');
const assert = require('node:assert');
const { classifyBoard, postingsIn, statusFromError } = require('../../backend/lib/board-probe');

test('a board that offers postings is ok, whatever the family', () => {
    assert.strictEqual(classifyBoard({ status: 200, postings: 305, previousPostings: 0 }).state, 'ok');
    assert.strictEqual(classifyBoard({ status: 200, postings: 1, previousPostings: 0 }).state, 'ok');
});

test('200 with an empty list is empty at a real board, and a ref to check at an unknown one', () => {
    // dopay: a board the ingest reads, holding nothing. Genuinely empty, even though the file
    // carried one of its postings before.
    const dopay = classifyBoard({ status: 200, postings: 0, previousPostings: 1, refKnown: true });
    assert.strictEqual(dopay.state, 'empty');
    assert.match(dopay.reason, /answered 200 with no postings; 1 stored before/);
    assert.strictEqual(classifyBoard({ status: 200, postings: 0, refKnown: true }).state, 'empty');
    // the measured case: a display name answers 200 with an empty list where the real slug answers
    // 100, and the name is not a board the ingest reads
    const wrongRef = classifyBoard({ status: 200, postings: 0, previousPostings: 13, refKnown: false });
    assert.strictEqual(wrongRef.state, 'suspect-ref');
    assert.match(wrongRef.reason, /not a board the ingest reads/);
    assert.match(wrongRef.reason, /13 stored before/);
    assert.notStrictEqual(wrongRef.state, 'ok');
    assert.notStrictEqual(wrongRef.state, 'empty');
    // a caller that has not established the ref gets the cautious answer, not a certification
    assert.strictEqual(classifyBoard({ status: 200, postings: 0 }).state, 'suspect-ref');
});

test('a missing address is gone, and a status the check cannot read is an error', () => {
    assert.strictEqual(classifyBoard({ status: 404, postings: null }).state, 'gone');
    assert.strictEqual(classifyBoard({ status: 410, postings: null }).state, 'gone');
    assert.strictEqual(classifyBoard({ status: 500, postings: 0 }).state, 'error');
    assert.strictEqual(classifyBoard({ status: null, postings: null }).state, 'error');
    // answered, but nothing countable in the body: not an empty board, a broken one
    assert.strictEqual(classifyBoard({ status: 200, postings: null }).state, 'error');
});

test('the error text a feed returns is read back as its status', () => {
    assert.strictEqual(statusFromError(''), 200);
    assert.strictEqual(statusFromError(undefined), 200);
    assert.strictEqual(statusFromError('HTTP 404'), 404);
    assert.strictEqual(statusFromError('HTTP 410'), 410);
    assert.strictEqual(statusFromError('HTTP 429'), 429);
    assert.strictEqual(statusFromError('no postings array'), null);
});

test('a posting count is read from the shape each family actually sends', () => {
    assert.strictEqual(postingsIn('lever', [{}, {}, {}]), 3);
    assert.strictEqual(postingsIn('greenhouse', { jobs: [{}, {}] }), 2);
    assert.strictEqual(postingsIn('ashby', { jobs: [{}] }), 1);
    assert.strictEqual(postingsIn('workable', { jobs: [] }), 0);
    assert.strictEqual(postingsIn('recruitee', { offers: [{}, {}] }), 2);
    // SmartRecruiters caps content at the page size it was asked for; totalFound is the real count
    assert.strictEqual(postingsIn('smartrecruiters', { content: new Array(100).fill({}), totalFound: 812 }), 812);
    assert.strictEqual(postingsIn('smartrecruiters', { content: [] }), 0);
    assert.strictEqual(postingsIn('lever', { not: 'an array' }), null);
    assert.strictEqual(postingsIn('nowhere', []), null);
    assert.strictEqual(postingsIn('lever', null), null);
});
