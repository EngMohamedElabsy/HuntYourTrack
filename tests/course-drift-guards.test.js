/* Two rules this repo implements twice, and the checks that keep the copies together.
 *
 * 1. The alias map. database/registry/merged-course-ids.json is the record of the MIT term merge,
 *    and frontend/js/course-ids.js is the copy a browser can read. course-ids.js says in its own
 *    header that the merge pass generated it, but no committed script writes either file, so a
 *    merge that edits one and forgets the other leaves two maps that disagree with nothing to
 *    notice. The symptom would be silent: a saved roadmap node or a favourite that stops
 *    resolving, on the pages of the students who saved those courses, while every other page and
 *    every harness stays green.
 *
 * 2. The sorts GET /api/v1/courses accepts. The lite store and the MySQL route each carry their
 *    own vocabulary and each refuses what it does not have, which makes both honest and leaves the
 *    product with two answers to one question: ?sort=popular works on one deployment and is a 400
 *    on the other, and ?sort=reviews is the reverse. That difference is recorded in
 *    backend/lib/sort-param.js and asserted here, so it cannot widen without a test saying so.
 *    Identical vocabularies pass. A difference this file does not name fails.
 *
 * Both guards read the shipped files: no database, no browser, no server.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));

/* ---------------------------------------------------------------- the alias map, shipped twice */

const registry = readJson('database/registry/merged-course-ids.json');
const alias = registry.alias || {};
const registryKeys = Object.keys(alias);

/* Read the browser copy the way a browser does: run the file with a window to hang it on. */
const browser = (() => {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(read('frontend/js/course-ids.js'), context, { filename: 'course-ids.js' });
  return context.window;
})();
const mirror = browser.HYT_COURSE_ALIASES || {};

const catalogueIds = (() => {
  const file = readJson('frontend/data/courses-catalog.json');
  const rows = Array.isArray(file) ? file : (file.courses || []);
  return new Set(rows.map((row) => String(row.id)));
})();

test('the registry count field is the number of aliases it carries', () => {
  assert.strictEqual(typeof registry.count, 'number', 'the registry states how many aliases it holds');
  assert.strictEqual(registry.count, registryKeys.length,
    'a count that disagrees with the map it counts is the first thing a reader believes and the last thing anyone checks');
  assert.ok(registryKeys.length > 0, 'the merge recorded at least one alias');
});

test('the browser copy and the registry carry the same aliases, both ways', () => {
  const mirrorKeys = Object.keys(mirror);

  const missing = registryKeys.filter((k) => !(k in mirror));
  const extra = mirrorKeys.filter((k) => !(k in alias));
  assert.deepStrictEqual(missing, [], 'every alias in the registry is in the browser copy');
  assert.deepStrictEqual(extra, [], 'the browser copy carries no alias the registry does not');

  const wrong = registryKeys.filter((k) => String(mirror[k]) !== String(alias[k]));
  assert.deepStrictEqual(wrong.map((k) => `${k}: registry ${alias[k]} / browser ${mirror[k]}`), [],
    'both copies point the same merged-away id at the same surviving row');
  assert.strictEqual(mirrorKeys.length, registry.count, 'the browser copy holds the count the registry states');
});

test('no alias points at another alias, because one consumer resolves a single hop', () => {
  const chained = registryKeys.filter((k) => Object.prototype.hasOwnProperty.call(alias, String(alias[k])));
  assert.deepStrictEqual(chained, [],
    'frontend/js/roadmap-map.js reads HYT_COURSE_ALIASES[id] once; a chain would resolve in the graph and in student.html and silently not on the map');

  const self = registryKeys.filter((k) => String(alias[k]) === k);
  assert.deepStrictEqual(self, [], 'an id cannot be merged into itself');
});

test('every target is a row the catalogue still ships, and every merged-away id is gone from it', () => {
  const targets = [...new Set(registryKeys.map((k) => String(alias[k])))];
  const absent = targets.filter((id) => !catalogueIds.has(id));
  assert.deepStrictEqual(absent, [], 'an alias pointing at a row nobody ships draws nothing for the student who saved it');

  const stillShipped = registryKeys.filter((id) => catalogueIds.has(id));
  assert.deepStrictEqual(stillShipped, [],
    'an id recorded as merged away that the catalogue still carries means the merge and the map disagree about what happened');
});

test('the resolver answers every alias with the registry target', () => {
  assert.strictEqual(typeof browser.hytResolveCourseId, 'function', 'the page-facing resolver is defined');
  const resolve = browser.hytResolveCourseId;
  const wrong = registryKeys.filter((k) => String(resolve(k)) !== String(alias[k]));
  assert.deepStrictEqual(wrong, [], 'hytResolveCourseId returns the row the registry names');
  assert.strictEqual(resolve('course-nobody-merged-this'), 'course-nobody-merged-this',
    'an id the merge never touched comes back unchanged');
  assert.strictEqual(resolve(null), '', 'a missing id resolves to the empty string rather than throwing');
});

test('a page that resolves ids loads the map before the code that reads it', () => {
  const pages = ['frontend/pages/roadmap.html', 'frontend/pages/student.html', 'frontend/pages/details.html'];
  for (const page of pages) {
    const html = read(page);
    const at = html.indexOf('course-ids.js');
    assert.ok(at > -1, `${page} loads course-ids.js`);
    /* roadmap-graph.js reads the map at load time to index the catalogue; the other two read it
       inside a function, so for them the tag only has to exist. */
    const graph = html.indexOf('roadmap-graph.js');
    if (graph > -1) {
      assert.ok(at < graph, `${page} loads course-ids.js before roadmap-graph.js, or the canvas indexes an empty map`);
    }
  }
});

test('the pages that use the resolver are the pages that load the map', () => {
  const users = ['frontend/js/roadmap-graph.js', 'frontend/js/roadmap-map.js', 'frontend/pages/student.html', 'frontend/pages/details.html'];
  const pages = ['frontend/pages/roadmap.html', 'frontend/pages/student.html', 'frontend/pages/details.html'];
  const loaders = pages.filter((p) => read(p).includes('course-ids.js'));
  for (const user of users) {
    assert.ok(read(user).match(/HYT_COURSE_ALIASES|hytResolveCourseId/), `${user} still resolves ids`);
  }
  for (const page of pages) {
    assert.ok(loaders.includes(page), `${page} resolves ids, so it must load the map that answers for them`);
  }
});

/* ------------------------------------------------------------ the sorts GET /courses accepts */

const sortParam = require(path.join(ROOT, 'backend', 'lib', 'sort-param.js'));
const recorded = sortParam.COURSE_SORTS_BY_MODE;
const recordedOnly = sortParam.COURSE_SORTS_ONLY_IN;

/* What each route really carries, read from the route rather than trusted from the record. */
const liteSorts = (() => {
  const src = read('backend/lite/routes.js');
  const declared = /const COURSE_SORT_KEYS = \[([^\]]*)\]/.exec(src);
  assert.ok(declared, 'the lite route still declares which sorts a course has');
  return declared[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
})();

const fullSorts = (() => {
  const src = read('backend/routes/catalog.api.routes.js');
  const map = /const COURSE_SORTS = \{([\s\S]*?)\n\};/.exec(src);
  assert.ok(map, 'the MySQL route still declares its sorts in COURSE_SORTS');
  return [...map[1].matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]);
})();

test('the recorded vocabulary is the vocabulary each route carries', () => {
  assert.deepStrictEqual(recorded.lite, liteSorts,
    'backend/lib/sort-param.js and the lite route must say the same thing about what lite accepts');
  assert.deepStrictEqual(recorded.full, fullSorts,
    'backend/lib/sort-param.js and the MySQL route must say the same thing about what the full API accepts');
});

test('the two backends accept the same sorts, or differ exactly as the record names', () => {
  const liteOnly = recorded.lite.filter((s) => !recorded.full.includes(s));
  const fullOnly = recorded.full.filter((s) => !recorded.lite.includes(s));

  /* Unification is the outcome this guard wants: if the two vocabularies ever match, there is
     nothing to name and the record's difference becomes dead weight that the next reader deletes. */
  if (!liteOnly.length && !fullOnly.length) return;

  assert.deepStrictEqual(liteOnly, recordedOnly.lite,
    'a sort only the lite backend has must be written into COURSE_SORTS_ONLY_IN in backend/lib/sort-param.js, with its reason');
  assert.deepStrictEqual(fullOnly, recordedOnly.full,
    'a sort only the full API has must be written into COURSE_SORTS_ONLY_IN in backend/lib/sort-param.js, with its reason');
});

test('a difference that exists is a difference the record explains', () => {
  const liteOnly = recorded.lite.filter((s) => !recorded.full.includes(s));
  const fullOnly = recorded.full.filter((s) => !recorded.lite.includes(s));
  if (!liteOnly.length && !fullOnly.length) return;

  const src = read('backend/lib/sort-param.js');
  const at = src.indexOf('const COURSE_SORTS_BY_MODE');
  assert.ok(at > -1, 'the record is still in backend/lib/sort-param.js');
  const above = src.slice(Math.max(0, at - 1600), at);
  assert.match(above, /product wart|not a design/, 'the comment says the difference is a known defect rather than a choice');
  assert.match(above, /tests\/course-drift-guards\.test\.js/, 'the comment points at the guard that enforces it');
});
