'use strict';
/* Arabic typed the ordinary way finds the catalogue - on the lite server, which folds through
 * arabicMatches, and through the Mongo filter, which folds through arabicPattern. The full app's
 * in-memory fallback (filterCoursesInMemory) matched the query with a plain lowercase includes, so
 * it was the one matcher of the three that did not fold: أ did not find ا there and did there.
 *
 * This drives the function itself rather than the route, because the route needs a database and the
 * rule does not. The numbers are the rows of the shipped catalogue each query returns on either
 * side of the change - measured on the tree, not typed from a description.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ctl = require(path.join(ROOT, 'backend/controllers/courses.controller.js'));
const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/courses-catalog.json'), 'utf8'));

const count = (q) => ctl.filterCoursesInMemory(rows, { q }).length;

test('the in-memory course search is exported, so the rule can be measured without a database', () => {
  assert.strictEqual(typeof ctl.filterCoursesInMemory, 'function');
});

test('a word typed without its hamza finds the same courses as the word with it', () => {
  /* Before the fold these two were 0 and 6: the catalogue holds إدارة and the reader typed ادارة. */
  assert.strictEqual(count('ادارة'), count('إدارة'), 'ادارة and إدارة are one word');
  assert.ok(count('ادارة') > 0, 'the fold finds the row rather than nothing');
  assert.ok(count('اساسيات') > 0, 'a second word, same shape: اساسيات finds أساسيات');
});

test('a word that already matches keeps its count', () => {
  assert.strictEqual(count('ريادة'), 2);
  assert.strictEqual(count('إدارة'), 6);
});

test('a Latin query is untouched by the fold', () => {
  /* The fold is a widening inside the Arabic fold table; a query with no Arabic in it takes the
     path it always did, and the count and the rows have to be identical. */
  const before = ctl.filterCoursesInMemory(rows, { q: 'data' });
  /* The count is measured from the same rows rather than typed in: a constant here goes stale the
     moment the catalogue changes shape - it read 6,208 until the fold and the excerpt cut it to
     5,951 - and a test whose number moves with the tree is testing the tree. What it holds is that a
     Latin query returns exactly the rows that contain the word, with nothing folded in or out. */
  const expected = rows.filter((c) => /data/i.test([c.title, c.provider, c.institution, c.description, c.track, (c.skills || []).join(' ')].filter(Boolean).join(' '))).length;
  assert.ok(expected > 0, 'the word is in the catalogue, so the query has something to find');
  assert.strictEqual(before.length, expected);
  assert.ok(before.every((c) => /data/i.test([c.title, c.provider, c.institution, c.description, c.track, (c.skills || []).join(' ')].filter(Boolean).join(' '))),
    'every row returned for a Latin query contains it');
});

test('an empty query returns the list it was given, not a pattern that matches everything', () => {
  assert.strictEqual(ctl.filterCoursesInMemory(rows, { q: '' }).length, rows.length);
  assert.strictEqual(ctl.filterCoursesInMemory(rows, {}).length, rows.length);
});
