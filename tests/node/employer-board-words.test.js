'use strict';
/**
 * The employer's overview says and counts its own postings in every state one can be in.
 *
 * THE FAULTS THIS HOLDS, all measured on the running build against the database:
 *
 *   1. The ring said "4 postings" and its segments read "1 live, 1 waiting on admin review, 1
 *      revoked". The stopped posting was inside the total and in no segment, so the parts did not
 *      add up to the centre - the "one set" rule broken inside a single card.
 *   2. "What closes in the next 14 days" counted a posting the employer had stopped: moving a
 *      stopped posting's deadline onto the day the card named turned "1 deadline on 2 Jan 2027"
 *      into "2 deadlines on 2 Jan 2027", with one live deadline in that day.
 *   3. A seat holding one posting in review read "0 of your 1 posting are live" - one state's word
 *      for a five-state board, and a verb that disagreed with its subject - and the empty applicant
 *      queue read "No posting of yours is published yet", which is the sentence a person reads
 *      immediately after pressing Publish.
 *
 * WHAT IS ASSERTED: the states as data, the segments adding up to the centre, the open set
 * excluding the stopped and the revoked, the sentences as sentences, and that the page asks the
 * module rather than keeping a copy of its own.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const words = require('../../frontend/js/employer-board-words');

const posting = (status, extra) => Object.assign({ status }, extra || {});
const page = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'pages', 'employer.html'), 'utf8');

test('one posting says the state it is actually in, not "not live"', () => {
  assert.equal(words.postingsLine([posting('Pending review')]), 'Your posting is awaiting review');
  assert.equal(words.postingsLine([posting('Active')]), 'Your posting is live');
  assert.equal(words.postingsLine([posting('Stopped')]), 'Your posting is stopped');
  assert.equal(words.postingsLine([posting('Revoked')]), 'Your posting is revoked by the platform');
  assert.equal(words.postingsLine([posting('Active', { expired: true })]), 'Your posting is past its deadline');
});

test('nothing published is said plainly, without implying a posting exists', () => {
  assert.equal(words.postingsLine([]), 'No posting yet');
  assert.equal(words.postingsLine(undefined), 'No posting yet');
});

test('several postings are counted per state, and a state with none is not printed', () => {
  const line = words.postingsLine([
    posting('Active'), posting('Pending review'), posting('Pending review'), posting('Stopped'),
  ]);
  assert.equal(line, 'Your 4 postings: 1 live, 2 awaiting review and 1 stopped');
  assert.ok(!/0 /.test(line), 'a state with no posting in it is left out rather than printed as 0');
});

test('the ring has a segment for every state that holds a posting, and they add up to the centre', () => {
  const rows = [posting('Active'), posting('Pending review'), posting('Stopped'), posting('Revoked')];
  const segments = words.segments(rows);
  assert.deepEqual(segments, [
    { label: 'Live on the board', value: 1 },
    { label: 'Waiting on admin review', value: 1 },
    { label: 'Stopped by you', value: 1 },
    { label: 'Revoked by an admin', value: 1 },
  ]);
  const sum = segments.reduce((n, s) => n + s.value, 0);
  assert.equal(sum, rows.length, 'the parts are a share of the centre, so they must add up to it');
});

test('a state with nothing in it is left out of the ring rather than drawn as a hairline', () => {
  const segments = words.segments([posting('Active'), posting('Active')]);
  assert.deepEqual(segments, [{ label: 'Live on the board', value: 2 }]);
});

test('what can still close excludes the stopped and the revoked', () => {
  const rows = [posting('Active'), posting('Pending review'), posting('Stopped'), posting('Revoked')];
  const open = words.openPostings(rows);
  assert.deepEqual(open.map((p) => p.status), ['Active', 'Pending review']);
  assert.equal(words.openPostings([]).length, 0);
  assert.equal(words.openPostings(undefined).length, 0);
});

test('an empty applicant queue names why it is empty', () => {
  assert.equal(words.emptyQueueLine([posting('Active')]), 'No applications yet.');
  assert.match(words.emptyQueueLine([posting('Pending review')]), /awaiting review, so students cannot see it yet/);
  assert.match(words.emptyQueueLine([posting('Stopped')]), /stopped, so nobody can apply/);
  assert.match(words.emptyQueueLine([posting('Revoked')]), /revoked your posting, so nobody can apply/);
  assert.match(words.emptyQueueLine([]), /Nothing is published/);
  assert.match(words.emptyQueueLine([posting('Pending review'), posting('Stopped')]), /none of your 2 postings is live/);
});

test('the state a sentence counts is the state the row prints', () => {
  const at = page.indexOf('function postingState(p)');
  assert.ok(at !== -1, 'the page still classifies a posting in postingState()');
  const body = page.slice(at, at + 400);
  assert.ok(/p\.status === 'Revoked'/.test(body), 'revoked first, as here');
  assert.ok(/p\.status === 'Stopped'/.test(body), 'stopped second, as here');
  assert.ok(/p\.expired/.test(body), 'an expired posting is its own state, as here');
  assert.ok(/p\.status === 'Active'/.test(body), 'live fourth, as here');
  assert.ok(/return 'awaiting'/.test(body), 'everything else is awaiting review, as here');
});

test('the fortnight headline is the window, and names the first day in it', () => {
  assert.equal(words.closingLabel(0, ''), 'deadlines in the next fourteen days');
  assert.equal(words.closingLabel(1, '2 Jan 2027'), 'deadline, on 2 Jan 2027');
  assert.equal(words.closingLabel(2, '2 Jan 2027'), 'deadlines, the first on 2 Jan 2027');
  assert.equal(words.closingLabel(3, ''), 'deadlines');
  assert.equal(words.closingLabel(undefined, ''), 'deadlines in the next fourteen days');
});

test('the page asks the module for the ring, the fortnight and the two sentences', () => {
  assert.ok(/js\/employer-board-words\.js/.test(page), 'the page loads the module');
  assert.ok(/words\.segments\(list\)/.test(page), 'the ring is drawn from the module');
  assert.ok(/words\.openPostings\(list\)/.test(page), 'the open set the fortnight counts comes from the module');
  assert.ok(/closingLabel\(soonRows\.length/.test(page), 'the fortnight headline comes from the module');
  assert.ok(/const closing = openRows\.filter/.test(page), 'the bars count the open set, not the whole list');
  assert.ok(/const soonRows = openRows\.filter/.test(page), 'the deadline rows count the open set too');
  assert.ok(/\.postingsLine\(postings\)/.test(page), 'Recent Activity asks it for the line');
  assert.ok(/\.emptyQueueLine\(postings\)/.test(page), 'the empty queue asks it for its reason');
  assert.ok(!/of your ' \+ postings\.length \+ ' posting/.test(page), 'the old "0 of your 1 posting are live" line is gone');
  assert.ok(!/No posting of yours is published yet/.test(page), 'and so is the sentence that told a new employer their publish failed');
});
