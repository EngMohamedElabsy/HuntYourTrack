/* A number either says what it counts or it does not go on the page.
 *
 * Three numbers carried a word that covered two facts, and each one is held here to the source it
 * names:
 *
 *   - the search page's Providers tab counts the organisations behind the matching rows, not the
 *     directory: 1,355 there against 5,476 in the directory. The Courses tab already carried a
 *     scope note for the same reason; this one carried none.
 *   - the admin console's Jobs table counted and drew every row of jobs-live.json, so it printed
 *     2,480 beside the KPI's 2,467 for the same word. One rule decides which postings the site
 *     counts, js/catalog-store.js usableJob, and the pipeline panel is where the 13 stale rows are
 *     named.
 *   - the courses page printed "318 internships" from counts.json while the internships board
 *     prints 319 and names its parts, so the catalogue figure now names the catalogue.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..', 'frontend');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf-8');

test('the search page says what its Providers tab counts', () => {
  const page = read('pages/search.html');
  assert.ok(/id="tab-scope-orgs"[^>]*>,\s*in these results</.test(page),
    'the Providers tab carries a scope note naming what it counted');
  /* shown in the same case as the Courses tab's note: the two numbers a reader can see are each
     named, and a note that appears under a different rule would name one and not the other */
  const at = page.indexOf('const courseScope');
  const js = page.slice(at, at + 2000);
  assert.match(js, /orgScope\.hidden = !!cleanQuery/, 'the orgs note follows the same rule as the courses note');
});

test('the admin catalogue counts the postings the site counts', () => {
  const views = read('js/admin-catalogue-views.js');
  const start = views.indexOf("key: 'jobs'");
  assert.ok(start !== -1, 'the jobs view is where this test looks');
  const pick = views.slice(start, start + 900);
  assert.match(pick, /HYT_CATALOG\.usableJob/, 'the jobs table counts and draws the usable rows');
  assert.match(pick, /rows\.filter/, 'and it filters the file through that rule rather than counting every row');
});

test('the courses page names the catalogue in its internship figure', () => {
  const page = read('pages/courses.html');
  assert.ok(/l: 'internships from the catalogue'/.test(page),
    'the figure says it counts the catalogue, not the list the board prints');
  assert.ok(/countOf\(nInternships, 'internship', 'internships'\) \+ ' from the catalogue'/.test(page),
    'and the sentence a screen reader gets says the same thing');
});
