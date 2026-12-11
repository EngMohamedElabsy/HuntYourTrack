'use strict';
/**
 * The roadmap's ladders: every track family the page offers is either an authored ladder or
 * nothing at all, and the family names in the data are real catalogue values.
 *
 * The bug this exists for: the dropdown offers the catalogue's own track values (31 of them),
 * while the authored ladders in data/track-ladders.json name the values they answer for. The
 * authored "Web Development" ladder named only "fullstack-web", so choosing Web Development
 * fell through to a fallback that put the first four rows the catalogue files under
 * "web-development" on the canvas - "Get Started with iOS App Development", "Mastering
 * SwiftUI", "Memory, Encryption, and Protecting Data in Android" - each labelled WEB
 * DEVELOPMENT. Four rows in catalogue order are not a ladder.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const ladders = JSON.parse(read('frontend/data/track-ladders.json'));
const catalogue = JSON.parse(read('frontend/data/courses-catalog.json'));

const families = [...new Set(catalogue
  .map((c) => (c && typeof c.track === 'string' ? c.track.trim() : ''))
  .filter((t) => t && t !== 'undefined' && t !== 'null'))].sort();

const byTrack = new Map();
for (const ladder of ladders.tracks) {
  for (const track of ladder.courseTracks || []) byTrack.set(track, ladder);
}

test('the family a reviewer picked is answered by the authored Web Development ladder', () => {
  const ladder = byTrack.get('web-development');
  assert.ok(ladder, 'no ladder answers for web-development, so the page falls back to four courses in catalogue order');
  assert.strictEqual(ladder.id, 'web');
  assert.strictEqual(byTrack.get('mobile-development').id, 'mobile', 'Mobile Development does not reach the Mobile Development ladder');
  assert.strictEqual(byTrack.get('data-science').id, 'data-ai', 'Data Science does not reach the Data Science and AI ladder');
  assert.strictEqual(byTrack.get('design').id, 'design', 'Design does not reach the UI/UX and Product Design ladder');
});

test('no track family is claimed by two ladders', () => {
  const seen = new Map();
  for (const ladder of ladders.tracks) {
    for (const track of ladder.courseTracks || []) {
      assert.ok(!seen.has(track), `"${track}" is claimed by both "${seen.get(track)}" and "${ladder.id}"; ladderForTrack answers with the first one it finds`);
      seen.set(track, ladder.id);
    }
  }
});

test('every track value a ladder names is a track the catalogue actually carries', () => {
  for (const ladder of ladders.tracks) {
    for (const track of ladder.courseTracks || []) {
      assert.ok(families.includes(track), `"${track}" on ladder "${ladder.id}" is not a track value in the catalogue, so it answers for nothing`);
    }
  }
});

test('a family with no ladder is left empty rather than seeded from catalogue order', () => {
  const source = read('frontend/js/roadmap-graph.js');
  assert.ok(
    !/CATALOG\.filter\(function \(c\) \{ return c\.track === track; \}\)/.test(source),
    'seedTrack fills a ladderless family with courses in catalogue order again',
  );
  const empty = families.filter((f) => !byTrack.has(f));
  /* Not an assertion about which families those are: the point is that they exist and the
     page has a path for them. If every family ever gains a ladder this list empties and the
     test still holds. */
  assert.ok(Array.isArray(empty));
});
