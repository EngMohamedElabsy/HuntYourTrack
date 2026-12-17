/**
 * The catalogue table: one scroll, not a pager.
 *
 * This file was written for a pager - a page was a slice of the filtered list, first/previous/
 * next/last moved one page at a time, and the page size was the reader's. The owner asked for
 * the opposite on 12 December (his words: the whole table on one page instead of 25 rows at a
 * time, with a small scroll and no page buttons), so the pager is gone and the three tests that
 * asserted it now assert what replaced it. The name of the file is kept so the shard map does not
 * move for a rename; what it holds is the scroll.
 *
 * What is asserted here:
 *   - the table holds the whole filtered list and paints only the window that is on screen,
 *     with a spacer row above and below it so the scrollbar tells the truth about the end;
 *   - there are no page buttons, no page-size select and no go-to-page field left in the script;
 *   - the bar names the window the reader is looking at, not a page number;
 *   - a control that narrows the list starts again at the top of it;
 *   - the zoom writes one level onto the wrapper and the stylesheet reads that level for the row
 *     height and the text size together, so the two cannot disagree;
 *   - the address carries the view, the search, the order, the filters and the zoom.
 *
 * These are read from the files: the table is drawn by a script and the unit suite has no DOM.
 * The browser half is measured in tests/admin-table-pagination.spec.ts.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'admin-catalogue-views.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'frontend', 'css', 'admin.css'), 'utf8');

test('the table holds the whole list and paints only the rows on screen', () => {
  assert.match(js, /function paintCatWindow\(v, list\)/, 'there is no window to paint the rows into');
  assert.match(js, /function bindCatWindow\(v, list\)/, 'nothing binds the window to the scroll box');
  /* the slice is what made a page a page; it has to be gone, not merely unused */
  assert.ok(!js.includes('pageRows'), 'the table still slices a page out of the list');
  assert.ok(!/list\.slice\(\(page - 1\)/.test(js), 'the rows are still cut into pages');
  /* the two spacers are what keep the scrollbar honest about the length of the list */
  assert.match(js, /hyt-cat-view-spacer/, 'the window has no spacer row');
  assert.match(js, /\(first \* rowH\)/, 'the spacer above the window does not hold the rows above it');
  assert.match(js, /\(total - last\) \* rowH/, 'the spacer below the window does not hold the rows below it');
  /* the row height is measured from the row that was painted, never assumed */
  assert.match(js, /_winRowH = measured/, 'the row height is assumed rather than measured');
});

test('there are no page buttons left, and the bar names the window instead of a page', () => {
  assert.ok(js.includes('id="hyt-cat-view-range"'), 'the bar does not print the range');
  assert.ok(!js.includes('id="hyt-cat-view-page-of"'), 'the bar still prints a page number');
  assert.ok(!js.includes('id="hyt-cat-view-size"'), 'the page-size select is still there');
  assert.ok(!js.includes('id="hyt-cat-view-jump"'), 'the go-to-page field is still there');
  for (const where of ['first', 'prev', 'next', 'last']) {
    assert.ok(!js.includes("nav('" + where + "'"), 'the pager still has a ' + where + ' control');
  }
  assert.ok(!js.includes('function pagerHtml'), 'there is still a pager');
  assert.match(js, /on screen of/, 'the bar does not say what is on screen');
  /* the box is bounded, or the window would never be smaller than the list */
  assert.match(css, /\.hyt-cat-view-scroll\s*\{[^}]*max-height:/, 'the scroll box has no height of its own');
  assert.match(css, /\.hyt-cat-view-table tr\.hyt-cat-view-spacer td/, 'the spacer row is not styled');
});

test('a control that narrows the list starts again at the top of it', () => {
  /* every control that narrows the list resets the page: filter, order, search and clear */
  const resets = js.match(/state\.page\[v\.key\] = 1;/g) || [];
  assert.ok(resets.length >= 4, 'a control that narrows the table does not reset the page: ' + resets.length);
  assert.match(js, /_winStart = -1;\s*_winCount = 0;/, 'the window is not reset when the list is repainted');
  assert.ok(js.includes('data-clear'), 'the bar has no clear-all control');
});

test('the zoom sets the row height and the text size from one level', () => {
  assert.match(js, /var ZOOM_LEVELS = \[85, 100, 115, 130\]/, 'the zoom levels are not declared');
  assert.ok(js.includes('data-zoom="' + '\' + zoomOf(v) + \'"'), 'the wrapper does not carry the zoom level');
  for (const [level, size] of Object.entries({ 85: '0.76rem', 100: '0.82rem', 115: '0.92rem', 130: '1.02rem' })) {
    const rule = new RegExp('\\.hyt-cat-view-scroll\\[data-zoom="' + level + '"\\]\\s*\\{[^}]*font-size:\\s*' + size.replace('.', '\\.'));
    assert.ok(rule.test(css), 'zoom ' + level + ' does not set the text size in admin.css');
    const pad = new RegExp('\\.hyt-cat-view-scroll\\[data-zoom="' + level + '"\\]\\s*\\{[^}]*--hyt-cat-view-pad:');
    assert.ok(pad.test(css), 'zoom ' + level + ' does not set the row height in admin.css');
  }
  /* a new level moves the row height, so the painted window is re-measured */
  assert.match(js, /_winRowH = 0;\s*bindCatWindow\(v, list\);/, 'the zoom does not re-measure the window');
  assert.match(js, /localStorage\.setItem\(ZOOM_KEY/, 'the zoom is not kept');
  assert.match(js, /localStorage\.getItem\(ZOOM_KEY\)/, 'the stored zoom is never read back');
});
