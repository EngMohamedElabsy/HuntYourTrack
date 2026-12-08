'use strict';
/**
 * Display text: one decode pass, never until stable.
 *
 *   node --test tests/display-text.test.js
 *
 * The fixture holds a value encoded once, twice and three times. Twice is the shape that reached
 * the pages: "Research &amp;amp; Development" printed as "Research &amp; Development" to a student.
 * Once is what the repair does to it, and three times is what it must NOT keep doing, because the
 * third layer may be text the source meant to show.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  decodeEntitiesOnce,
  toPlainText,
  findEntities,
  hasEntity,
  findMarkup,
  hasMarkup,
  isDataField,
} = require('../backend/lib/display-text');

const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'display-text', 'entities.json'), 'utf8'));

test('the fixture decodes exactly one layer per call', () => {
  for (const item of fixture.cases) {
    assert.strictEqual(decodeEntitiesOnce(item.input), item.decodedOnce, item.name);
  }
});

test('the fixture converts to the plain text a page prints', () => {
  for (const item of fixture.cases) {
    assert.strictEqual(toPlainText(item.input), item.plain, item.name);
  }
});

test('a doubly-encoded value is decoded, and a triply-encoded one is left visible', () => {
  assert.strictEqual(decodeEntitiesOnce('&amp;amp;amp;'), '&amp;amp;');
  assert.strictEqual(decodeEntitiesOnce('&amp;amp;'), '&amp;');
  assert.strictEqual(toPlainText('Research &amp;amp; Development'), 'Research & Development');
  // three layers: the pipeline stops at the second and the guard fails the build on what is left,
  // so a person decides whether the third layer was text or encoding
  assert.strictEqual(toPlainText('Research &amp;amp;amp; Development'), 'Research &amp; Development');
  assert.ok(hasEntity(toPlainText('Research &amp;amp;amp; Development')), 'the leftover entity is what the guard sees');
});

test('the repair does not move a value that is already plain text', () => {
  for (const item of fixture.cases) {
    const once = toPlainText(item.input);
    if (hasEntity(once)) continue; // the triply-encoded case is deliberately left for a person
    assert.strictEqual(toPlainText(once), once, item.name);
  }
});

test('every entity shape in the shipped data is recognised', () => {
  for (const value of ['&lt;', '&gt;', '&quot;', '&#39;', '&amp;', '&nbsp;', '&rarr;', '&#8212;', '&#x2014;']) {
    assert.deepStrictEqual(findEntities(`a ${value} b`), [value]);
    assert.ok(hasEntity(`a ${value} b`));
  }
  assert.deepStrictEqual(findEntities('Senior Analyst, Credit & Collections'), []);
  assert.deepStrictEqual(findEntities('a < b and c > d'), []);
});

test('tag-shaped markup is found, and a bare less-than is not', () => {
  assert.deepStrictEqual(findMarkup('Job Summary <br/>Amazon Operations'), ['<br/>']);
  assert.deepStrictEqual(findMarkup('<p>x</p>'), ['<p>', '</p>']);
  assert.deepStrictEqual(findMarkup('<div class="a">x</div>'), ['<div class="a">', '</div>']);
  // text, not a tag: this is the case a guard must not fail on
  assert.deepStrictEqual(findMarkup('revenue < 5m'), []);
  assert.deepStrictEqual(findMarkup('costs a < b to run'), []);
  assert.ok(hasMarkup('x <strong>y</strong>'));
  assert.ok(!hasMarkup('Senior Analyst, Credit & Collections'));
});

test('a url or an id is data, not display text', () => {
  for (const field of ['thumbnail', 'src', 'apply_url', 'landed_url', 'enrollmentUrl', 'source_url', 'id']) {
    assert.ok(isDataField(field), field);
  }
  for (const field of ['title', 'company', 'location', 'description', 'desc', 'skills', 'tags']) {
    assert.ok(!isDataField(field), field);
  }
});
