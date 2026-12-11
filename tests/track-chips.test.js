'use strict';
/**
 * What a course page may say about where a course belongs.
 *
 *   node --test tests/track-chips.test.js
 *
 * The details page used to answer that with a keyword lookup: "python" in the title produced six
 * chips under a "Tracks Unlocked" heading, and 9,344 of 10,270 rows produced two generic chips
 * that were not topics, tracks or career paths. None of the labels was a track, and every chip
 * opened a text search. These hold the narrower rule against the shipped catalogue:
 *
 *   1. a track chip exists only where the row carries a specific track, and it is that track;
 *   2. "general" is a bucket, not a track, so it gets none;
 *   3. the two generic chips are gone from the site, not renamed;
 *   4. related searches are named as searches, and only where a search applies.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const FRONTEND = path.join(__dirname, '..', 'frontend');
const BACKEND = path.join(__dirname, '..', 'backend');

global.HYT_LABELS = require('../frontend/js/labels');
const CHIPS = require('../frontend/js/track-chips');

const file = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'data', 'courses-catalog.json'), 'utf8'));
const ROWS = Array.isArray(file) ? file : (file.courses || []);

test('a track chip is only ever the row\'s own track, and only when the row has one', () => {
  let withChip = 0;
  let specific = 0;
  const wrong = [];
  ROWS.forEach((row) => {
    const chip = CHIPS.trackOf(row);
    const track = String(row.track || '').trim();
    const isSpecific = !!track && track.toLowerCase() !== 'general';
    if (isSpecific) specific++;
    if (!chip) return;
    withChip++;
    if (chip.id !== track) wrong.push({ id: row.id, chip: chip.id, track });
  });
  assert.deepStrictEqual(wrong.slice(0, 5), [], 'a chip claimed a track the catalogue does not give');
  assert.strictEqual(withChip, specific, 'a row with a specific track must get exactly one chip');
  // the number the fix was measured against
  assert.strictEqual(withChip, 5883, 'the count of rows with a track chip changed');
});

test('"general" is a bucket, not a track', () => {
  const general = ROWS.filter((r) => String(r.track || '').toLowerCase() === 'general');
  assert.ok(general.length > 2000, 'the catalogue should still hold a general bucket');
  general.slice(0, 200).forEach((row) => assert.strictEqual(CHIPS.trackOf(row), null));
});

test('every chip that claims a track links to the catalogue filtered by that track', () => {
  ROWS.forEach((row) => {
    const chip = CHIPS.trackOf(row);
    if (!chip) return;
    assert.strictEqual(chip.href, 'courses.html?track=' + encodeURIComponent(row.track));
  });
});

test('related searches are searches, offered only where one applies', () => {
  let rows = 0;
  ROWS.forEach((row) => {
    const searches = CHIPS.relatedSearches(row);
    if (!searches.length) return;
    rows++;
    searches.forEach((s) => {
      assert.ok(s.href.indexOf('courses.html?q=') === 0, 'a related search must open a search');
      assert.ok(s.label && s.label.indexOf('\u2192') < 0, 'no chip may carry an arrow');
    });
  });
  // 178 python-shaped + 82 javascript-shaped + 666 data-shaped rows
  assert.strictEqual(rows, 926, 'the count of rows with related searches changed');
});

test('the two generic chips are gone from the site, not renamed', () => {
  const banned = [/Core Track Foundations/, /Applied Industry Projects/, /Cross-domain career paths/];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(p);
    return /\.(js|html|css)$/.test(e.name) ? [p] : [];
  });
  const files = walk(FRONTEND).concat(walk(BACKEND));
  const hits = [];
  files.forEach((p) => {
    const text = fs.readFileSync(p, 'utf8');
    banned.forEach((re) => { if (re.test(text)) hits.push(path.relative(path.join(__dirname, '..'), p) + ' :: ' + re); });
  });
  assert.deepStrictEqual(hits, [], 'a deleted chip label is still somewhere on the site');
});
