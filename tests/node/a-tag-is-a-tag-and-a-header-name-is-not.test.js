'use strict';
/*
 * A tag is a tag and a header name is not, and the writer takes the first out before any copy is
 * written.
 *
 * On 25 December the run reached step 39 for the first time and scripts/ci/verify-data-counts.js
 * refused it: 58 fields carried "an HTML tag in a field a visitor reads". Half of that was true. Ten
 * catalogue rows had arrived with the Coursera feed's own markup in their description - <A HREF=
 * "https://youtu.be/...">, <table> <col> <thead>, <div> <span> - and a page that escapes what it
 * prints shows the visitor the tag. The other half was the detector measuring the wrong thing:
 * <stdint.h> in a C course's description is a header name, <https://www.coursera.org/...> is a url a
 * feed wrapped in brackets, and <Can I include an external link here for downloading materials> is a
 * learner's question that had been stored as a description.
 *
 * So there are two repairs and this file holds both. The detector in backend/lib/display-text.js now
 * counts a sequence as markup when it is a comment or a doctype, when its element name is one the
 * language defines, or when it carries a name="value" attribute. The writer in
 * backend/lib/catalogue-copies.js strips what the detector finds, once, in the one place every copy
 * of the catalogue goes through.
 *
 * The narrowing has a condition, and these tests are it: the shapes the guard exists to catch stay
 * in - a table, a div and a span, an anchor, a self-closing tag - so narrowing it to tonight's
 * finding cannot quietly become an exemption.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { findMarkup, stripMarkup } = require('../../backend/lib/display-text');
const { writeCatalogueCopies } = require('../../backend/lib/catalogue-copies');

/* Every one of these was in the 25 lines the guard printed on 25 December, or is the same shape. */
const NOT_MARKUP = [
  '<stdint.h>',
  '<https://www.coursera.org/learn/hipython/home/welcome>',
  '<http://www.sdginitiative.org/>',
  '<Can I include an external link here for downloading materials>',
  'a < b',
  'revenue < 5m',
  '<vector>',
];

/* The shapes the guard is for, including the ones tonight did not happen to find. */
const MARKUP = [
  '<table>',
  '<col>',
  '<thead>',
  '</table>',
  '<div>',
  '<span>',
  '<A HREF="https://youtu.be/69MdTXgA6Ws"/>',
  '</A>',
  '<br/>',
  '<p class="lead">',
  '<!-- a note -->',
  '<!DOCTYPE html>',
  '<my-widget data-x="1">',
];

test('a header name in angle brackets is text, not markup', () => {
  for (const value of NOT_MARKUP) {
    assert.deepStrictEqual(findMarkup(value), [], `${JSON.stringify(value)} must not be read as markup`);
  }
});

test('a table, a div, a span, an anchor and a self-closing tag are all still markup', () => {
  for (const value of MARKUP) {
    assert.ok(findMarkup(value).length > 0, `${JSON.stringify(value)} must still be read as markup`);
  }
});

test('stripping takes the tag out and leaves the header name in', () => {
  const stripped = stripMarkup('Watch <A HREF="https://youtu.be/x">this</A> now; <stdint.h> is a header');
  assert.ok(!/<A HREF|<\/A>/.test(stripped), 'the anchor is gone');
  assert.match(stripped, /Watch\s+this\s+now/, 'the words the anchor wrapped are kept');
  assert.match(stripped, /<stdint\.h>/, 'the header name survives, because stripping it would delete a word');
});

test('the writer strips feed markup before any copy is written, and names the row it changed', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-markup-'));
  const dir = path.join(root, 'database', 'registry');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'course-corrections.json'), JSON.stringify({ removed: [] }));
  const copy = path.join(root, 'frontend', 'data', 'courses-catalog.json');
  fs.mkdirSync(path.dirname(copy), { recursive: true });

  const row = {
    id: 'coursera-markup-1',
    title: 'A course whose description arrived as markup',
    provider: 'Coursera',
    enrollmentUrl: 'https://www.coursera.org/learn/markup-1',
    description: 'Watch <A HREF="https://youtu.be/69MdTXgA6Ws">the intro</A> before you start, and keep <stdint.h> in mind.',
  };
  const written = writeCatalogueCopies([row], { copies: [{ path: copy }], root, today: '2026-12-25' });
  assert.strictEqual(written.rows, 1);

  const saved = JSON.parse(fs.readFileSync(copy, 'utf-8'));
  const description = saved[0].description;
  assert.ok(!/<A HREF|<\/A>/.test(description), 'no tag reaches the copy');
  assert.match(description, /the intro/, 'the words the tag wrapped are kept');
  assert.match(description, /<stdint\.h>/, 'and the header name is still there');
  assert.ok(Array.isArray(written.marked) && written.marked.includes(row.id), 'the writer names the row it changed');
});
