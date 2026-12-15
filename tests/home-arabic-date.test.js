'use strict';
/**
 * The landing page dates the Arabic figure where it is printed, not only inside the hero card.
 *
 *   node --test tests/home-arabic-date.test.js
 *
 * The courses sentence prints two figures from two lists: the browsable catalogue, dated by the
 * snapshot note under it, and the Arabic catalogue, which is its own list with its own check day.
 * The only date for the Arabic figure sat in the hero card's sources line, and the hero card is
 * display:none below 1024px (frontend/css/landing.css, .hero-preview-col), so on a phone and on a
 * tablet the figure printed with no date anywhere on the page.
 *
 * The day is the newest `verifiedAt` in courses-arabic.json, read in the pass that fills the figure,
 * and never counts.json's `generated`: one file's day standing over a figure counted from another is
 * the defect the rest of this family exists for. The words are the ones the hero's sources line uses,
 * so one fact does not read two ways on one page.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const home = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'index.html'), 'utf8');

test('the courses section carries a node for the Arabic list day', () => {
  assert.match(home, /id="home-arabic-checked"/, 'the courses section has a node of its own');
});

test('a read that does not answer says the day is unrecorded', () => {
  assert.match(
    home,
    />Arabic list last checked on an unrecorded day</,
    'the markup holds the fallback, not a typed date, so a file that never answers leaves a sentence that says so'
  );
});

test("the fill reads the Arabic rows' own day, not the catalogue's", () => {
  const at = home.indexOf("getElementById('home-arabic-checked')");
  assert.ok(at !== -1, 'the counts pass fills the node');
  const around = home.slice(at, at + 420);
  assert.match(
    around,
    /'Arabic list last checked ' \+ arabicTxt/,
    "the day is the Arabic rows' own, in the words the hero's sources line uses"
  );
  assert.ok(!/genTxt/.test(around), "the Arabic figure does not borrow the catalogue's day");
});

test('the node sits in the courses section, not in the card a phone does not draw', () => {
  const hero = home.indexOf('hyt-hero-holds');
  const courses = home.indexOf('id="courses"');
  const node = home.indexOf('id="home-arabic-checked"');
  assert.ok(hero !== -1 && courses !== -1, 'the page still has its hero and its courses section');
  assert.ok(hero < courses, 'the hero is above the courses section');
  assert.ok(node > courses, 'the Arabic day is in the courses section, not inside the hidden hero card');
});
