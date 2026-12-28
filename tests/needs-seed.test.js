'use strict';
/**
 * A seed that stopped halfway is not a seeded database.
 *
 * WHY. The entrypoint decides whether to seed by running scripts/docker/needs-seed.js, and that check read
 * one MySQL table. The seed fills MySQL and then the MongoDB mirror behind it, so a run that died
 * between the two left a database that this check called seeded and the site saw as half empty:
 * course pages and Arabic editions 404 while the home page counts look right. Found while auditing
 * the deploy path, not from a failing test.
 *
 * The decision is pure, so it is tested here without a database; the wiring that reads the facts is
 * the same script the entrypoint calls.
 */
const test = require('node:test');
const assert = require('node:assert');
const { decide, MIRROR_COLLECTIONS } = require('../scripts/docker/needs-seed');

test('an empty database needs seeding', () => {
  assert.equal(decide({ courses: 0 }).needsSeed, true);
});

test('a database seeded in both stores is left alone', () => {
  const verdict = decide({ courses: 310, mirrors: { course_details: 310 } });
  assert.equal(verdict.needsSeed, false);
  assert.deepEqual(verdict.reasons, []);
});

test('MySQL full and the mirror empty needs seeding, and says which store was short', () => {
  const verdict = decide({ courses: 310, mirrors: { course_details: 0 } });
  assert.equal(verdict.needsSeed, true);
  assert.match(verdict.reasons.join(' '), /mongo: course_details empty/);
});

test('a store that cannot be read is not evidence that the seed finished', () => {
  assert.equal(decide({ courses: null, unreadable: ['mysql: ECONNREFUSED'] }).needsSeed, true);
  const unreadableMirror = decide({ courses: 310, mirrors: {}, unreadable: ['mongo: ECONNREFUSED'] });
  assert.equal(unreadableMirror.needsSeed, true);
  assert.match(unreadableMirror.reasons.join(' '), /mongo: ECONNREFUSED/);
});

test('the mirror check names course_details, the collection every course page reads', () => {
  assert.deepEqual(MIRROR_COLLECTIONS, ['course_details']);
});
