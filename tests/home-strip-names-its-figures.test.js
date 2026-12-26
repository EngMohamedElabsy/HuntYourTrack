/* Two numbers, one word, one screen.
 *
 * The home page prints internships twice: the hero band prints the list the site actually holds -
 * 318 rows from the catalogue plus a posting an employer submitted - and names those parts, while
 * the map's strip printed its own count of the catalogue file under the bare word "internships".
 * A reader met 319 above and 318 below and had to work out which one the site meant.
 *
 * The strip counts opportunities.json, so it says so, the way its neighbouring figure says "catalog
 * courses". This file holds the words to the source: the strip's internships figure names the file
 * it counted, and the band keeps naming its two parts. A future edit that drops either name puts
 * the reader back in front of two numbers with nothing to tell them apart.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const galaxy = fs.readFileSync(path.join(ROOT, 'frontend/js/galaxy.js'), 'utf8');
const home = fs.readFileSync(path.join(ROOT, 'frontend/index.html'), 'utf8');

test('the map strip names the file its internships figure counts', () => {
  const start = galaxy.indexOf("' disciplines in this map</span>'");
  const strip = galaxy.slice(start, galaxy.indexOf("' jobs</a></span>'", start));
  assert.ok(strip.length > 100, 'the strip is where this test looks');
  /* The label changed on 26 December, at the owner's decision: the list this strip counts is the one
     the band above describes - the catalogue's rows plus any posting an employer has had approved -
     so "from the catalogue" was false in exactly the state that band exists to describe. The words
     are now the internships page's own, and they are true whether or not an employer has posted. */
  assert.match(strip, /' internships and programs<\/a><\/span>'/, 'the figure names the list it counts, in the internships page\'s own words');
  assert.match(strip, /' catalog courses<\/a><\/span>'/, 'and its neighbour still names the catalogue it counts');
});

test('the hero band keeps naming the two parts of its internship total', () => {
  /* .test() rather than assert.match on the page string, per tests/page-assert-hang.test.js */
  assert.ok(/' from the catalogue \+ '/.test(home), 'the band names the catalogue part');
  assert.ok(/' posted by '/.test(home), 'and the part an employer submitted');
  assert.ok(/setCount\('internships', opps\.length\)/.test(home), 'the band counts the list it read');
});
