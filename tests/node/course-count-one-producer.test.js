/* One query, one course count, one producer.
 *
 * The header dropdown's "Courses (n)" and the results page's Courses tab print the same number for
 * the same query, and each of them used to compute it from its own list: the box counted what its
 * own search returned, while the page counted its own filtered rows with a `||` fallback to a
 * company's rows when nothing matched. They agreed while every branch that separates them stayed
 * empty, which is not an agreement - the fallback branch is reachable, and a query that named a
 * provider printed that provider's courses on the page and nothing in the box.
 *
 * tests/search-count-agreement.spec.ts measures the two printed numbers against each other and
 * against the rows. This file holds the shape that makes that possible, because the shape is what a
 * later change breaks first: a surface that computes its own count again, or a producer whose number
 * is typed, cached or read from a table other than the rows being drawn. It is a source guard on
 * purpose - a second computation is invisible in a browser test until the branch it disagrees on is
 * reached, and that is exactly how this one shipped.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..', 'frontend');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf-8');

const store = read('js/catalog-store.js');
const page = read('pages/search.html');

/* The producer's own body: from its declaration to the end of its object entry. */
function producerBody() {
  const start = store.indexOf('courseAnswer(rows, query, options) {');
  assert.notStrictEqual(start, -1, 'HYT_SEARCH.courseAnswer is the one producer, and it is where this test looks for it');
  const end = store.indexOf('\n        canonicalProviderName,', start);
  assert.notStrictEqual(end, -1, 'the producer entry ends where this test expects');
  return store.slice(start, end);
}

test('the course count has one producer, and it counts the rows it returns', () => {
  const body = producerBody();
  assert.match(body, /items: direct, via: 'match'/, 'the rows the query matches as typed');
  assert.match(body, /items: own, via: 'provider'/, 'a company query is answered by that company\'s rows');
  assert.match(body, /items: corrected, via: 'corrected'/, 'a correction counts the rows the surface shows for it');
  assert.match(body, /items: \[\]/, 'and a query with no rows counts nothing');
  /* Every branch returns a row list, and the number is that list's length at the call sites. A
     producer that returned a number could return a typed one; a producer that returns rows cannot. */
  assert.doesNotMatch(body, /count\s*[:=]/, 'the producer returns rows, never a count of its own');
  assert.doesNotMatch(body, /\b(4,?067|4064)\b/, 'no literal stands in for a count');
});

test('the results page takes its Courses number from the producer, not from its own list', () => {
  const at = page.indexOf('const courseAnswer = window.HYT_SEARCH.courseAnswer(');
  assert.notStrictEqual(at, -1, 'the results page asks the producer');
  const call = page.slice(at, at + 400);
  assert.match(call, /providers: matchedProviders/, 'and hands it the provider matches it found');
  assert.match(call, /variants: IDENTITY_VARIANTS/, 'and the identity map, so a variant is the same organisation');
  assert.match(call, /suggestion: typoSuggestion/, 'and the correction it is showing, so the number counts the rows that line explains');

  const line = page.match(/'tab-count-courses'\)\.textContent = ([^;]+);/);
  assert.ok(line, 'the Courses tab is written in one place');
  assert.doesNotMatch(line[1], /\|\|/, 'no fallback to a second row set: the two halves of one answer are added');
  assert.match(line[1], /matchedCourses\.length/, 'the number is the length of the rows');
  assert.match(line[1], /companyCourses\.length/, 'plus the half a company query draws in its own section');
  assert.doesNotMatch(line[1], /\d{2,}/, 'and no literal stands in for a count');
});

test('the header dropdown takes its Courses number from the same producer', () => {
  const at = store.indexOf('const courseAnswer = window.HYT_SEARCH.courseAnswer(courses, q, {');
  assert.notStrictEqual(at, -1, 'the header box asks the same producer');
  const call = store.slice(at, at + 300);
  assert.match(call, /providers: providerRes/, 'with the provider matches it found');
  assert.match(call, /variants: _identityVariants/, 'and the same identity map');
  assert.match(call, /suggestion\b/, 'and the correction it is showing');

  const label = store.indexOf('Courses (${courseRes.items.length})');
  assert.notStrictEqual(label, -1, 'the Courses label prints a length');
  const link = store.indexOf('const courseRes = { items: courseAnswer.items };');
  assert.notStrictEqual(link, -1, 'and that list is the producer\'s answer, not a second search');
  assert.ok(link < label, 'the answer is taken before it is printed');
  /* The second search is the fault: a list computed here and counted there is two row sets. */
  assert.doesNotMatch(store.slice(at, label), /searchAndRank\(courses,/, 'the box does not search the catalogue a second time to count it');
});
