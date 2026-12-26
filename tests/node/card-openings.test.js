'use strict';
/**
 * The collection opening a card must not print comes off, and the rule is proved by the condition
 * it exists for rather than by a fixture written to agree with it.
 *
 *   node --test tests/card-openings.test.js
 *
 * The rule is one sentence: an opening shared verbatim by five or more rows under different titles
 * is the provider's paragraph for a collection, and what the row says after it is the row's own.
 * These tests hold the three edges of that sentence - five strips, four does not, an allowlisted
 * collection keeps its paragraph - and the fourth test is the shape the restore actually produced
 * on 23 December: restoring 137 real courses brought 17 fatal groups into the catalogue, and the
 * strip cleared all 17.
 */
const test = require('node:test');
const assert = require('node:assert');

const {
  CARD_WINDOW_CHARS,
  SHARED_OPENING_MIN,
  sharedOpeningGroups,
  stripSharedOpenings,
  cardWindow,
} = require('../../backend/lib/card-openings');

const OPENING = 'The Foundations of Teaching for Learning programme is for anyone who is teaching, or who would like to teach, in any subject. ';
/* Each row's own sentence differs, which is what a real catalogue looks like: the provider's
   paragraph is identical and the course's own line is not. A fixture where the whole description is
   shared would prove the opposite of the rule, because then all of it is the collection's. */
const own = (id) => `This course ${id} introduces the professional knowledge a teacher needs in the classroom.`;

function row(id, description, title) {
  return { id, title: title || `Course ${id}`, description };
}

test('five rows under different titles are one collection paragraph', () => {
  const rows = ['a', 'b', 'c', 'd', 'e'].map((id) => row(id, OPENING + own(id)));
  const groups = sharedOpeningGroups(rows);
  assert.strictEqual(groups.length, 1, 'the five rows are one group');
  assert.strictEqual(groups[0].rows.length, SHARED_OPENING_MIN);
  const { rows: stripped } = stripSharedOpenings(rows);
  for (const one of stripped) {
    assert.ok(one.description.startsWith(`This course ${one.id} introduces`), `${one.id} keeps its own sentence first`);
    assert.ok(!one.description.includes('Foundations of Teaching for Learning'), `${one.id} no longer prints the collection paragraph`);
  }
  assert.strictEqual(sharedOpeningGroups(stripped).length, 0, 'the group is gone after the strip');
});

test('four rows are a series, and a series keeps its shared paragraph', () => {
  const rows = ['a', 'b', 'c', 'd'].map((id) => row(id, OPENING + own(id)));
  assert.strictEqual(sharedOpeningGroups(rows).length, 0, 'four is below the threshold');
  const { stripped } = stripSharedOpenings(rows);
  assert.strictEqual(stripped.length, 0, 'nothing was taken off');
});

test('an allowlisted collection introduction is not stripped', () => {
  const english = 'In this course, you will develop your English conversational skills that you can use to build your personal and professional relationships. ';
  const rows = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => row(id, english + own(id)));
  assert.strictEqual(sharedOpeningGroups(rows).length, 0, 'the provider wrote this for the whole collection and the guard allows it');
  const { stripped } = stripSharedOpenings(rows);
  assert.strictEqual(stripped.length, 0, 'nothing was taken off');
});

test('a second shared paragraph behind the first is taken off in the same pass', () => {
  const second = 'This Professional Certificate consists of a series of courses that offers a good starting point for a career in data. ';
  const rows = ['a', 'b', 'c', 'd', 'e'].map((id) => row(id, OPENING + second + own(id)));
  const { stripped, rows: once } = stripSharedOpenings(rows);
  /* One report, not two: the two paragraphs are adjacent and identical across the group, so the
     shared text is both of them and one cut takes both off. What proves the rule is the text left,
     not the number of reports. */
  assert.ok(stripped.length >= 1, 'the shared text was reported and taken off');
  for (const one of once) {
    assert.ok(!one.description.includes('Foundations of Teaching'), 'the first paragraph is gone');
    assert.ok(!one.description.includes('Professional Certificate consists'), 'and so is the second');
    assert.ok(one.description.startsWith(`This course ${one.id} introduces`), 'what is left is the course own sentence');
  }
  assert.strictEqual(sharedOpeningGroups(once).length, 0, 'no fatal group survives');
});

test('the card window is the one the guard measures', () => {
  assert.strictEqual(CARD_WINDOW_CHARS, 130);
  assert.strictEqual(cardWindow('  a   b  '), 'a b');
  assert.strictEqual(cardWindow('x'.repeat(200)).length, 130);
});
