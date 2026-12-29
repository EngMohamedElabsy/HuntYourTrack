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
 *   4. the related-searches block is gone too. It was three canned sets of chips picked by a
 *      keyword in the title: 178 rows got the python set, 666 the data set, 82 the javascript set,
 *      and nothing else ever matched, so it named a template rather than a place in the catalogue.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const FRONTEND = path.join(__dirname, '..', '..', 'frontend');
const BACKEND = path.join(__dirname, '..', '..', 'backend');

global.HYT_LABELS = require('../../frontend/js/labels');
const CHIPS = require('../../frontend/js/track-chips');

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
  /* No literal count here on purpose. This number moves whenever the catalogue merges rows, and a
     count typed into an assertion goes stale exactly like a count typed into a page: the merge of
     201 MIT term variants took it from 5883 to 5831 while the invariant above held throughout. The
     size of the catalogue is counts.json's job; what this file owns is that every specific track
     gets exactly one chip and every chip is the row's own track. */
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

test('the related-searches block is gone, not renamed', () => {
  /* measured before the delete: 926 of 10,270 rows rendered a block, in exactly three shapes
     (178 python, 666 data, 82 javascript), so no row ever got a set of its own */
  assert.strictEqual(CHIPS.relatedSearches, undefined, 'the related-searches helper came back');
  assert.deepStrictEqual(Object.keys(CHIPS).sort(), ['trackOf']);
});

test('no page still renders or names a related-searches block', () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(p);
    return /\.(js|html|css)$/.test(e.name) ? [p] : [];
  });
  /* the markers a live block needs: the helper, the element id, and the selector. Prose that
     explains the deletion is fine and is the house norm; a way to render the block is not. */
  const markers = ['relatedSearches', 'id="related-searches"', "#related-searches"];
  const files = walk(FRONTEND).concat(walk(BACKEND));
  const hits = [];
  files.forEach((p) => {
    const text = fs.readFileSync(p, 'utf8');
    markers.forEach((needle) => {
      if (text.indexOf(needle) >= 0) hits.push(path.relative(path.join(__dirname, '..', '..'), p) + ' :: ' + needle);
    });
  });
  assert.deepStrictEqual(hits, [], 'the deleted block is still renderable somewhere');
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
    banned.forEach((re) => { if (re.test(text)) hits.push(path.relative(path.join(__dirname, '..', '..'), p) + ' :: ' + re); });
  });
  assert.deepStrictEqual(hits, [], 'a deleted chip label is still somewhere on the site');
});
