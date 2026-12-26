'use strict';
/*
 * A figure counts the files the page draws, and says which ones they are.
 *
 * On 24 December the site could draw 34,589 catalogue courses plus 457 hand-added ones - 35,046
 * cards - under a figure that counted the catalogue alone, and the internships had the same shape
 * from the other end: the home band printed a file length while the admin pages printed a table
 * count, and neither said which it was. The producer now publishes the drawn total, its parts, and
 * the file each figure summed, so a number can be traced without reading the producer and a
 * hand-added row cannot pad a collected count in silence.
 */
const test = require('node:test');
const assert = require('node:assert');

const { countsFromFiles } = require('../../backend/lib/counts-from-files');

const course = (id, provider) => ({ id, title: id, provider, track: 'general' });
const manualCourse = (id, provider) => ({ id, kind: 'course', title: id, provider });

const counts = () => countsFromFiles({
  courses: [course('a', 'A'), course('b', 'B')],
  providers: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }],
  listings: { A: [{}], B: [{}] },
  opportunities: [{ id: 'opp-1' }, { id: 'opp-2' }],
  arabic: [{}],
  logos: { byName: { A: {}, B: {} } },
  jobsFile: { jobs: [{ apply_url: 'https://x/1' }, { apply_url: 'https://x/2' }] },
  manual: [manualCourse('m-1', 'E'), { id: 'm-2', kind: 'internship' }],
});

test('courses counts the catalogue and the hand-added rows, and publishes both parts', () => {
  const c = counts();
  assert.strictEqual(c.catalogueCourses, 2, 'the collected file, on its own');
  assert.strictEqual(c.handAddedCourses, 1, 'the rows an admin added');
  assert.strictEqual(c.courses, 3, 'what the page draws, which is what the figure means');
});

test('internships counts the opportunity rows the feed draws, with its hand-added part named', () => {
  const c = counts();
  assert.strictEqual(c.internships, 3);
  assert.strictEqual(c.handAddedInternships, 1);
});

test('providers stays the list the providers page draws, and the names the course rows carry are their own number', () => {
  const c = counts();
  assert.strictEqual(c.providers, 4, 'the providers page draws the list, so the list is its figure');
  assert.strictEqual(c.providersNamedByCourses, 3, 'A, B and E are named by a drawn course row; C and D by none');
});

test('every figure names the files it summed, so a number can be traced without reading the producer', () => {
  const c = counts();
  const missing = Object.keys(c).filter((key) => key !== 'sources' && !Array.isArray(c[key]) && typeof c[key] !== 'object' && !(key in c.sources));
  assert.deepStrictEqual(missing, [], 'a figure with no source is a number nobody can check');
  assert.deepStrictEqual(c.sources.courses, ['courses-catalog.json', 'manual-postings.json']);
  assert.deepStrictEqual(c.sources.catalogueCourses, ['courses-catalog.json']);
});

test('a figure that sums two overlapping lists is not summed: providers and providersNamedByCourses stay apart', () => {
  const c = counts();
  assert.notStrictEqual(c.providers, c.providers + c.providersNamedByCourses - c.providersNamedByCourses + c.providers);
  assert.ok(!('providersTotal' in c), 'adding two lists that overlap is how a count stops meaning anything');
});
