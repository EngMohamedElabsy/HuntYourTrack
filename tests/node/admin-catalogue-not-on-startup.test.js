'use strict';
/**
 * The console must not download the catalogue to count it.
 *
 * US881: a signed-in admin page pulled GET /api/v1/courses?all=1 - 8.73 MB uncompressed -
 * on load, because loadAdminData() carried courses-catalog.json for every section. The
 * overview needs a count, and the count is in counts.json and /api/v1/stats; only the
 * course table and the charts draw the rows.
 *
 * The 8.73 MB was never crossing the wire: compression() is applied app-wide, so the gzip
 * half of that issue was already in place. What cost the page was having the whole
 * catalogue on its startup path at all. This holds the one file that decides it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

/** The body of one function, sliced out so no assertion is handed the whole page. */
function functionBody(name) {
  const source = fs.readFileSync(path.join(ROOT, 'frontend/pages/admin.html'), 'utf8');
  const start = source.indexOf(`function ${name}(`);
  assert.notStrictEqual(start, -1, `${name} exists`);
  let depth = 0;
  let i = source.indexOf('{', start);
  const from = i;
  for (; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  return source.slice(from, i + 1);
}

test('loadAdminData does not carry the catalogue', () => {
  const body = functionBody('loadAdminData');
  /* The prose in that function names the file while explaining the cache; what matters is
     that nothing in it asks for the rows. */
  assert.doesNotMatch(body, /load\('courses-catalog\.json'\)/,
    'the catalogue is not part of the startup export');
  assert.match(body, /catalog: null/, 'the export says plainly that it did not load it');
});

test('the catalogue is read once, by the two places that draw its rows', () => {
  const loader = functionBody('loadCatalogue');
  assert.match(loader, /courses-catalog\.json/, 'the loader is the one place that asks for it');
  assert.match(loader, /ADMIN_CATALOGUE\.cache/, 'and it answers from its own cache after the first call');

  const table = functionBody('renderAdminCourseDirectory');
  assert.match(table, /loadCatalogue\(\)/, 'the course table asks for the rows');

  const numbers = functionBody('renderAdminNumbers');
  assert.match(numbers, /wantsCharts \? loadCatalogue\(\) : Promise\.resolve\(null\)/,
    'the charts ask for the rows, and the overview does not');
  assert.match(numbers, /if \(wantsCharts\) \{[\s\S]*renderAdminCharts/,
    'the charts are drawn only when the charts section is open');
});

test('the overview and the charts section are told apart at the call site', () => {
  /* The two lines that choose, sliced out of the page rather than the page itself. */
  const page = fs.readFileSync(path.join(ROOT, 'frontend/pages/admin.html'), 'utf8');
  const at = page.indexOf("sec === 'overview') renderAdminNumbers(");
  assert.notStrictEqual(at, -1, 'the console chooses between the two');
  const callSite = page.slice(at, at + 400);
  assert.match(callSite, /renderAdminNumbers\(\{ charts: false \}\)/, 'the overview asks for the figures alone');
  assert.match(callSite, /renderAdminNumbers\(\{ charts: true \}\)/, 'the charts section asks for the charts');
});
