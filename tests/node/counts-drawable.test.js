'use strict';
/*
 * The ledger and the drawn list are two numbers over one file, and counts.json now publishes both.
 *
 * manual-postings.json is the administrator's record of what was added by hand: every row, dead
 * links included. The pages draw a subset - a row whose link the health pass recorded as dead is
 * not offered - so a figure that printed the ledger under a drawn label printed a number the list
 * beneath it could not reach. On 26 December that was 33,102 over a list of 33,087, and the fifteen
 * rows between them were invisible in counts.json: the only way to find them was to read the module
 * that filters them.
 *
 * So the drawn figures are their own keys, named so nobody can read one as the other, and the
 * relationship between them is written here rather than in a comment beside the producer: the
 * difference is the dead rows, counted from manual-postings.json itself.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { countsFromFiles } = require('../../backend/lib/counts-from-files');
const { isDrawable } = require('../../frontend/js/manual-row-visible.js');

const ROOT = path.join(__dirname, '..', '..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf-8'));
const manualRows = () => {
  const doc = readJson('frontend/data/manual-postings.json');
  return Array.isArray(doc) ? doc : (Array.isArray(doc && doc.rows) ? doc.rows : []);
};
const isDead = (row) => String((row && row.verification && row.verification.verdict) || '') === 'dead';
const ofKind = (row, kinds) => kinds.indexOf(String((row && (row.kind || row.type)) || '').toLowerCase()) !== -1;

/* the producer over the shipped files, so the assertions are about the arithmetic and not about the
   copy on disk - the copy is checked separately below */
function produced() {
  return countsFromFiles({
    courses: readJson('frontend/data/courses-catalog.json'),
    providers: readJson('frontend/data/providers.json'),
    listings: readJson('frontend/data/provider-courses.json'),
    opportunities: readJson('frontend/data/opportunities.json'),
    arabic: readJson('frontend/data/courses-arabic.json'),
    logos: readJson('frontend/data/provider-logos.json'),
    jobsFile: readJson('frontend/data/jobs-live.json'),
    manual: readJson('frontend/data/manual-postings.json'),
  });
}

test('the drawn course figure is the catalogue plus the hand-added rows the pages draw', () => {
  const c = produced();
  assert.strictEqual(c.drawableCourses, c.catalogueCourses + c.drawableHandAddedCourses,
    'the drawn total is its two parts and nothing else');
  assert.ok(c.drawableCourses <= c.courses, 'the drawn list cannot be longer than the ledger it comes from');
});

test('the difference between the ledger and the drawn list is the rows the health pass recorded dead', () => {
  const c = produced();
  const rows = manualRows();
  const deadCourses = rows.filter((row) => ofKind(row, ['course']) && isDead(row)).length;
  const deadOpportunities = rows.filter((row) => ofKind(row, ['internship', 'training', 'fellowship']) && isDead(row)).length;
  assert.strictEqual(c.handAddedCourses - c.drawableHandAddedCourses, deadCourses,
    `the ledger holds ${c.handAddedCourses} hand-added courses and the list draws ${c.drawableHandAddedCourses}: `
    + `manual-postings.json records ${deadCourses} whose link does not answer`);
  assert.strictEqual(c.handAddedInternships - c.drawableHandAddedInternships, deadOpportunities,
    `the ledger holds ${c.handAddedInternships} hand-added internships and the list draws ${c.drawableHandAddedInternships}`);
});

test('the drawn figure is the number the page itself arrives at, row for row', () => {
  const c = produced();
  const rows = manualRows();
  /* what js/manual-postings.js forKind('course') answers: the same rows, through the same rule */
  const drawnCourses = rows.filter((row) => ofKind(row, ['course']) && isDrawable(row)).length;
  const drawnInternships = rows.filter((row) => ofKind(row, ['internship', 'training', 'fellowship']) && isDrawable(row)).length;
  assert.strictEqual(c.drawableHandAddedCourses, drawnCourses,
    'the figure counts the rows the page draws, not the rows the file holds');
  assert.strictEqual(c.drawableHandAddedInternships, drawnInternships);
});

test('the shipped counts.json carries the drawn figures and they are what the files produce', () => {
  const shipped = readJson('frontend/data/counts.json');
  const c = produced();
  for (const key of ['drawableCourses', 'drawableHandAddedCourses', 'drawableInternships', 'drawableHandAddedInternships']) {
    assert.strictEqual(shipped[key], c[key], `counts.json's ${key} is not what the files produce`);
    assert.deepStrictEqual(shipped.sources[key], c.sources[key], `counts.json's ${key} names different files than the producer`);
  }
});

test('every page that loads manual-postings.js loads the one rule before it', () => {
  const pages = ['frontend/index.html'].concat(
    fs.readdirSync(path.join(ROOT, 'frontend/pages')).filter((f) => f.endsWith('.html')).map((f) => `frontend/pages/${f}`));
  const wrong = [];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf-8');
    const uses = html.indexOf('js/manual-postings.js');
    if (uses === -1) continue;
    const rule = html.indexOf('js/manual-row-visible.js');
    if (rule === -1) wrong.push(`${page}: loads manual-postings.js with no manual-row-visible.js`);
    else if (rule > uses) wrong.push(`${page}: manual-row-visible.js is loaded after manual-postings.js`);
  }
  assert.deepStrictEqual(wrong, [], wrong.join('\n'));
});
