'use strict';
/**
 * The landing page dates the Arabic figure where it is printed, and prints it once.
 *
 *   node --test tests/home-arabic-date.test.js
 *
 * The Arabic catalogue is its own list with its own check day, and the courses sentence used to
 * print a date for it in the courses section, where a phone reads it. That sentence was cut on 23
 * December with the rest of the paragraphs about the figures, and the figure it dated is printed in
 * one place only: the hero card's foot, beside the courses figure. So the day went onto that figure's
 * own title - the accessible label of the thing it qualifies - and there is no second copy of it to
 * keep in step.
 *
 * The day is the newest `verifiedAt` in courses-arabic.json, read in the pass that fills the figure,
 * and never counts.json's `generated`: one file's day standing over a figure counted from another is
 * the defect the rest of this family exists for. A read that does not answer appends no day at all,
 * rather than dating the figure from a neighbour's stamp.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const home = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'index.html'), 'utf8');

test('the Arabic figure is printed once, in the hero card', () => {
  const nodes = home.match(/<b data-count="arabic"[^>]*>/g) || [];
  assert.strictEqual(nodes.length, 1, 'one node carries the Arabic figure');
  const hero = home.indexOf('id="hyt-hero-holds"');
  const node = home.indexOf('data-count="arabic"');
  assert.ok(hero !== -1 && hero < node, 'the node is inside the hero card');
  assert.ok(!/id="home-arabic-figure"/.test(home), 'the figure keeps the markup it had: the link is found by the class the strip already carries');
  assert.ok(!/id="home-arabic-checked"/.test(home), 'the copy the courses section kept is off the page');
});

test("the day is the Arabic rows' own, appended to the figure it dates", () => {
  const at = home.indexOf("querySelector('.hyt-holds-records a')");
  assert.ok(at !== -1, 'the counts pass finds the link the figure is printed in');
  const around = home.slice(at, at + 900);
  assert.match(around, /anchor\.title = \(anchor\.getAttribute\('title'\) \|\| ''\) \+ ', last checked ' \+ arabicTxt/,
    "the day is appended to the label the link already carries");
  assert.ok(!/genTxt/.test(around), "the Arabic figure does not borrow the catalogue's day");
});

test('a read that does not answer leaves the label as it was', () => {
  const at = home.indexOf("querySelector('.hyt-holds-records a')");
  const around = home.slice(at, at + 900);
  assert.match(around, /if \(!anchor \|\| !arabicTxt\) return;/, 'no day, no claim: an unread file appends nothing');
});

test('a strip drawn without its link fails loudly instead of dating nothing', () => {
  const at = home.indexOf("querySelector('.hyt-holds-records a')");
  const around = home.slice(at, at + 900);
  assert.match(around, /if \(!anchor && document\.querySelector\('\.hyt-holds-records'\)\) \{/,
    'the link is gone while the strip is on the page: that is an error, not a quiet return');
  assert.match(around, /throw new Error\('[^']*hyt-holds-records a matched nothing'\)/,
    'and the throw names the selector that matched nothing');
});

test('the day is read from the newest verifiedAt the Arabic rows carry', () => {
  const at = home.indexOf('var arabicChecked =');
  assert.ok(at !== -1, 'the pass reads the Arabic rows');
  const around = home.slice(at, at + 700);
  assert.match(around, /row\.verifiedAt/, 'the field is the rows\' own check day');
  /* .test() rather than assert.match on the page string: tests/page-assert-hang.test.js refuses a
     whole page handed to an assertion, because a failing one prints the page and hangs the job. */
  assert.ok(/json\('data\/courses-arabic\.json'\)/.test(home), 'the rows are the Arabic list\'s own file, not the catalogue\'s');
});
