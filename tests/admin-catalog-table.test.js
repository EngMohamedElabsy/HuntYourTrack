/* The catalog table is 12,573 rows on the shipped build, and it used to page them fifteen at a
 * time: 839 pages of Previous/Next, so a record on page 300 was 299 presses away and the table
 * printed nothing above it to narrow the list with. The console now scrolls the whole list and
 * filters it, and this file holds the parts of that a reader would only notice after they broke:
 *
 *   - every column the table prints has a control in the filter bar above it;
 *   - the bar above the table is a filter bar, and the pager it replaced is gone rather than hidden;
 *   - the row height is a number the script and the stylesheet agree on, because the window maths
 *     puts a spacer row of that height above the rows that are off screen, and a disagreement
 *     would make the scrollbar lie about where the end of the list is;
 *   - the density control names all three settings and the default is the one the stylesheet
 *     draws first.
 *
 * These are read from the files, because the table is drawn by a script inside the page and there
 * is no DOM in the unit suite. The browser half is measured in the PR: rows on screen, and how many
 * interactions it takes to reach row 4,500.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'frontend', 'pages', 'admin.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'frontend', 'css', 'admin.css'), 'utf8');

/* The filter bar and the table are one block in the markup; these helpers keep every assertion
 * reading the same slice of the page. */
const filtersStart = page.indexOf('class="hyt-cat-filters"');
const filtersEnd = page.indexOf('id="admin-catalog-scroll"');
const filterBar = filtersStart >= 0 && filtersEnd > filtersStart ? page.slice(filtersStart, filtersEnd) : '';

test('the catalog table has a filter bar above it', () => {
  assert.ok(filterBar.length > 0, 'the catalog table has no filter bar');
  assert.match(filterBar, /role="search"/, 'the filter bar is not announced as a search region');
});

test('every column the table prints has a control in the filter bar', () => {
  const columns = ['Title', 'Provider / Org', 'Type', 'Track / Region', 'Status'];
  for (const column of columns) {
    const label = column.replace(/[/&]/g, (m) => m);
    assert.ok(
      filterBar.includes('>' + label + '<'),
      'no filter is labelled "' + label + '", so that column cannot be narrowed'
    );
  }
  /* and the controls themselves exist, one id each */
  for (const id of ['admin-catalog-search', 'admin-catalog-org', 'admin-catalog-kind', 'admin-catalog-track', 'admin-catalog-status']) {
    assert.ok(filterBar.includes('id="' + id + '"'), 'the filter bar has no #' + id);
  }
});

test('the pager is gone, not hidden', () => {
  assert.ok(!page.includes('setCatalogPage'), 'the catalog table still has a page setter');
  assert.ok(!page.includes("renderPaginationBar('admin-catalog-pagination'"), 'the catalog table still draws the paged bar');
  assert.ok(page.includes('function paintCatalogWindow'), 'the catalog table has no scrolling window');
  assert.ok(page.includes('id="admin-catalog-jump"'), 'the bar has no go-to-row control');
});

test('the row height the script uses is the one the stylesheet draws', () => {
  const block = /const CAT_DENSITY = \{([^}]*)\};/.exec(page);
  assert.ok(block, 'the density heights are not declared in the page');
  const heights = {};
  for (const m of block[1].matchAll(/(\w+):\s*(\d+)/g)) heights[m[1]] = Number(m[2]);
  for (const [name, px] of Object.entries(heights)) {
    const rule = new RegExp('\\.hyt-cat-table-wrap\\[data-density="' + name + '"\\]\\s*\\{[^}]*--hyt-cat-row-h:\\s*' + px + 'px');
    assert.ok(rule.test(css), 'density "' + name + '" is ' + px + 'px in the page and something else in admin.css');
  }
  assert.deepStrictEqual(Object.keys(heights).sort(), ['comfortable', 'compact', 'large']);
});

test('the density control offers all three settings and starts at the default', () => {
  for (const name of ['compact', 'comfortable', 'large']) {
    assert.ok(page.includes('data-density="' + name + '"'), 'the density control has no ' + name + ' button');
  }
  assert.match(
    page,
    /id="admin-catalog-scroll" data-density="comfortable"/,
    'the table does not start at the default density'
  );
  assert.match(page, /let _catDensity = 'comfortable';/, 'the script does not start at the default density');
});

test('the row the table draws is one line, so the spacer height holds', () => {
  assert.match(
    css,
    /\.hyt-cat-table tbody td \{[^}]*white-space: nowrap/,
    'the catalog cells wrap, so a row is taller than the height the window maths assumes'
  );
  assert.match(
    css,
    /\.hyt-cat-table tbody tr\.hyt-cat-spacer td \{[^}]*padding: 0/,
    'the spacer rows keep their cell padding, which draws an empty band above the first row'
  );
});

/* The row's two decisions used to be a list in this browser: Restore wrote
 * hyt_admin_hidden_items_v1 and Remove was turned off, under a note that said the platform did not
 * store those decisions. The platform does store them - PATCH /admin/courses/:id/visibility is the
 * route the course records table and the reports panel already call - so the table sends that
 * route, reads its marks back from GET /admin/courses?visibility=hidden, and keeps no list of its
 * own. A row taken out here is the row the catalogue reports as out; a list in localStorage was a
 * second answer to the same question, and the two could disagree. */
test('the catalogue row actions go through the course route, not a list in this browser', () => {
  assert.ok(!/localStorage\.(get|set)Item\('hyt_admin_hidden_items_v1'/.test(page), 'the table still keeps its own hidden list in localStorage');
  assert.ok(/function setCatalogRowVisibility\(/.test(page), 'there is no handler that sends the decision');
  assert.ok(/'\/admin\/courses\/' \+ encodeURIComponent\(id\) \+ '\/visibility'/.test(page), 'the decision does not go to the course visibility route');
  assert.ok(/visibility=hidden/.test(page), 'the table does not read its marks from the catalogue');
});

test('a course row offers the decision and an internship row says why it has none', () => {
  const row = page.slice(page.indexOf('const catalogRowHtml'), page.indexOf('_catRowHtml = catalogRowHtml'));
  assert.match(row, /item\.kind === 'course'/, 'the row does not tell a course from an internship');
  assert.match(row, /setCatalogRowVisibility\(\$\{titleKey\}, 'hidden'\)/, 'a course row has no Remove that sends the decision');
  assert.match(row, /setCatalogRowVisibility\(\$\{titleKey\}, 'visible'\)/, 'a removed course has no Restore that sends the decision');
  assert.match(row, /no route that retires one/, 'an internship row does not say why it has no Remove');
});
