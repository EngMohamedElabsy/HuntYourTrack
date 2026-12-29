'use strict';
/*
 * The guard that refuses a course title ending in a bracket it never closes.
 *
 * It reported a complete title as cut on 17 December's scheduled run: "市场营销概论 (中文版）" opens with
 * ASCII "(" and closes with full-width "）", and the guard counted ASCII only. A provider's own title
 * must never be edited so that a regex agrees with it, so the alphabet grew instead - and a title
 * that really is cut is still caught, in either width.
 */
const test = require('node:test');
const assert = require('node:assert');
const { isUnclosedTitle } = require('../../scripts/ci/title-brackets');

test('a title whose brackets are balanced in any width is not reported', () => {
  assert.strictEqual(isUnclosedTitle('Introduction to Data Science (Coursera)'), false);
  assert.strictEqual(isUnclosedTitle('市场营销概论 (中文版）'), false, 'the run of 17 December reported this one');
  assert.strictEqual(isUnclosedTitle('市场营销概论（中文版）'), false);
  assert.strictEqual(isUnclosedTitle('Advanced Topics [Part 1]'), false);
  assert.strictEqual(isUnclosedTitle('No brackets at all'), false);
});

test('a title that really is cut is still caught', () => {
  assert.strictEqual(isUnclosedTitle('Full-Time Programs (A'), true);
  assert.strictEqual(isUnclosedTitle('Master Télécommunications et Multimédia (M'), true);
  assert.strictEqual(isUnclosedTitle('市场营销概论（中文版'), true, 'a full-width open with no close is still cut');
});

test('a title with more closing than opening brackets is not called cut', () => {
  /* the guard exists for a removed tail, which leaves an opening bracket behind; a stray closing
   * bracket is a different fault and editing a title for this one would be the wrong repair */
  assert.strictEqual(isUnclosedTitle('Data Science )'), false);
});

test('an empty or missing title is not a cut title', () => {
  assert.strictEqual(isUnclosedTitle(''), false);
  assert.strictEqual(isUnclosedTitle(null), false);
  assert.strictEqual(isUnclosedTitle(undefined), false);
});
