/* The console's catalogue table is drawn by js/admin-catalogue-views.js, and it holds 10,505
 * courses on this build. It used to grow twenty-five rows at a time behind a "Show 25 more"
 * button: a scroll with extra presses, and no way to say which page you were on. It now pages the
 * filtered list, and this file holds the parts a reader would only notice after they broke:
 *
 *   - a page is a slice of the filtered list, and the pager names the range and the page;
 *   - first / previous / next / last each move one page and are disabled when they cannot;
 *   - the page size is the reader's, and a filter change goes back to page one;
 *   - the zoom writes one level onto the wrapper and the stylesheet reads that level for the row
 *     height and the text size together, so the two cannot disagree;
 *   - the address carries the view, the search, the order, the filters, the page, the size and
 *     the zoom.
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

test('a page is a slice of the filtered list, not a longer table', () => {
  assert.match(js, /var PAGE_SIZES = \[25, 50, 100, 200\]/, 'the page sizes are not declared');
  assert.match(js, /var pageRows = list\.slice\(\(page - 1\) \* size, page \* size\)/,
    'the table does not slice the filtered rows');
  assert.ok(!js.includes('data-more'), 'the table still grows by pressing "show more"');
  assert.ok(!js.includes('ROWS_SHOWN'), 'the old show-more row count is still in the script');
});

test('the pager names the range and the page, and moves one page at a time', () => {
  assert.ok(js.includes("id=\"hyt-cat-view-range\""), 'the pager does not print the range');
  assert.ok(js.includes("id=\"hyt-cat-view-page-of\""), 'the pager does not print which page it is on');
  for (const where of ['first', 'prev', 'next', 'last']) {
    assert.ok(js.includes("nav('" + where + "'"), 'the pager has no ' + where + ' control');
  }
  assert.match(js, /disabled aria-disabled="true"/, 'a control that cannot move is not disabled');
  assert.match(js, /function pagerHtml\(v, rows\)/, 'there is no pager');
});

test('the page size is the reader\'s and a filter change goes back to page one', () => {
  assert.ok(js.includes('id="hyt-cat-view-size"'), 'there is no page-size control');
  assert.match(js, /state\.size\[v\.key\] = n;\s*state\.page\[v\.key\] = 1;/,
    'changing the page size does not go back to page one');
  /* every control that narrows the list resets the page: filter, order, search and clear */
  const resets = js.match(/state\.page\[v\.key\] = 1;/g) || [];
  assert.ok(resets.length >= 4, 'a control that narrows the table does not reset the page: ' + resets.length);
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
  assert.match(js, /localStorage\.setItem\(ZOOM_KEY/, 'the zoom is not kept');
  assert.match(js, /localStorage\.getItem\(ZOOM_KEY\)/, 'the stored zoom is never read back');
});

test('the smallest zoom is readable rather than clipped', () => {
  assert.match(css, /\.hyt-cat-view-scroll\[data-zoom="85"\] \.hyt-cat-view-table td \{[^}]*max-width: none/,
    'the smallest zoom still clamps a cell, so a long value is cut off');
});

test('the address carries the view, the filters, the page and the zoom', () => {
  assert.match(js, /function syncViewUrl\(v\)/, 'the table never writes its state to the address');
  for (const key of ["p.set('q'", "p.set('sort'", "p.set('page'", "p.set('size'", "p.set('zoom'", "'f.' + flt.key"]) {
    assert.ok(js.includes(key), 'the address does not carry ' + key);
  }
  assert.match(js, /window\.history\.replaceState\(/, 'the table does not write the address');
  assert.match(js, /function readViewUrlState\(\)/, 'the table never reads its state back');
  assert.ok(
    js.indexOf('readViewUrlState();') < js.indexOf('build();'),
    'the address is read after the first draw, so a linked view flashes page one'
  );
});
