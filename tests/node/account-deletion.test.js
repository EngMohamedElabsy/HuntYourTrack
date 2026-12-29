'use strict';
/**
 * The sentence an administrator reads at the moment they are about to delete somebody's postings.
 *
 * WHY THIS FILE EXISTS. backend/lib/account-deletion.js decides two things that a person acts on:
 * whether the console's delete stops and asks, and what it says when it does. Both are words, and
 * words drift: a count that stops being printed, a plural that turns into "1 live postings", a
 * refusal that fires on an account holding nothing, or - the expensive one - a refusal that does
 * NOT fire on an account holding a waiting application. None of that needs a database to hold, so
 * this file holds it: the module is pure, and every case below is a state the console can meet.
 *
 * The last test is the one that matters most: every count that is present appears in the sentence.
 * A sentence that quietly dropped the applications would read as consent to delete them.
 */
const test = require('node:test');
const assert = require('node:assert');

const deletion = require('../../backend/lib/account-deletion');

const NOTHING = { postings: 0, waiting: 0, seats: 0, decisions: 0 };

test('an account holding nothing needs no confirmation and no sentence', () => {
  assert.strictEqual(deletion.impactSentence(NOTHING), '');
  assert.strictEqual(deletion.deleteRefusal({ impact: NOTHING, revokePostings: false }), null);
});

test('an account holding work is refused, with the counts it holds', () => {
  const refusal = deletion.deleteRefusal({
    impact: { postings: 2, waiting: 5, seats: 1, decisions: 0 },
    revokePostings: false,
  });
  assert.ok(refusal, 'a delete with work behind it must stop and ask');
  assert.strictEqual(refusal.status, 409);
  assert.strictEqual(refusal.code, 'DELETE_WOULD_ORPHAN');
  /* The choice is named in the answer, because the console has to send it back with the delete. */
  assert.strictEqual(refusal.choice, 'revokePostings');
  assert.deepStrictEqual(refusal.impact, { postings: 2, waiting: 5, seats: 1, decisions: 0 });
  /* The counts, in the administrator's words, and the choice in the same sentence. */
  assert.match(refusal.message, /2 live postings/);
  assert.match(refusal.message, /5 applications waiting/);
  assert.match(refusal.message, /1 other seat/);
  assert.match(refusal.message, /revokePostings: true/);
});

test('the same delete goes ahead once the caller says it means to', () => {
  const impact = { postings: 2, waiting: 5, seats: 0, decisions: 0 };
  assert.strictEqual(deletion.deleteRefusal({ impact, revokePostings: true }), null);
});

test('one of anything is singular, and nothing else is printed', () => {
  assert.strictEqual(
    deletion.impactSentence({ postings: 1, waiting: 0, seats: 0 }),
    '1 live posting'
  );
  assert.strictEqual(
    deletion.impactSentence({ postings: 0, waiting: 1, seats: 0 }),
    '1 application waiting'
  );
  assert.strictEqual(
    deletion.impactSentence({ postings: 0, waiting: 0, seats: 1 }),
    '1 other seat'
  );
  /* A decision recorded on somebody else's posting is not deleted, so it is counted and never
     named as something that would go: the refusal must not threaten it. */
  const withDecisions = deletion.impactSentence({ postings: 1, waiting: 0, seats: 0, decisions: 3 });
  assert.strictEqual(withDecisions, '1 live posting');
});

test('waiting applications are named as the reason, when there are any', () => {
  const without = deletion.deleteRefusal({ impact: { postings: 1, waiting: 0 }, revokePostings: false });
  const with_ = deletion.deleteRefusal({ impact: { postings: 1, waiting: 4 }, revokePostings: false });
  assert.ok(without && with_);
  assert.doesNotMatch(without.message, /nobody would be left able to answer them/);
  assert.match(with_.message, /nobody would be left able to answer them/);
});

test('every count present reaches the sentence', () => {
  const impact = { postings: 3, waiting: 7, seats: 2, decisions: 0 };
  const sentence = deletion.impactSentence(impact);
  for (const n of ['3', '7', '2']) {
    assert.ok(sentence.includes(n), `the sentence must print the count ${n}: ${sentence}`);
  }
});

test('what the answer says after the delete is what actually happened', () => {
  assert.strictEqual(
    deletion.revokedNote({ postings: 1, waiting: 1 }),
    '1 posting went with the account, and 1 waiting application was closed.'
  );
  assert.strictEqual(
    deletion.revokedNote({ postings: 2, waiting: 0 }),
    '2 postings went with the account.'
  );
  assert.strictEqual(
    deletion.revokedNote({ postings: 0, waiting: 3 }),
    '3 waiting applications were closed.'
  );
  /* A delete that took nothing says so, rather than printing a sentence about nothing. */
  assert.strictEqual(
    deletion.revokedNote({ postings: 0, waiting: 0 }),
    'Nothing was left behind: the account held no postings and no waiting applications.'
  );
});

test('missing counts are treated as none, not as NaN in a sentence', () => {
  assert.strictEqual(deletion.impactSentence(undefined), '');
  assert.strictEqual(deletion.impactSentence({}), '');
  assert.strictEqual(deletion.deleteRefusal({ impact: {}, revokePostings: false }), null);
  assert.strictEqual(
    deletion.revokedNote(undefined),
    'Nothing was left behind: the account held no postings and no waiting applications.'
  );
});
