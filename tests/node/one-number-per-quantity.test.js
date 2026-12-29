'use strict';
/*
 * One number per question, across files.
 *
 * On 26 December 2026 the same question - how many jobs does the site list - had two answers in two
 * shipped files: counts.json said 2,264 and provider-mix.json said 2,266, and each file's own --check
 * passed because each was measuring something real. The difference was the two postings whose own page
 * had answered 404 and which the live rule drops. The floor said 2,266 too, and it is right to: it
 * counts rows in jobs-live.json, which is the quantity that notices a file losing rows.
 *
 * So this test asserts the two things that keep them apart and one thing that keeps them together:
 *
 *   1. what a page lists is decided once, by listedPostings, and the shipped counts.json agrees with it;
 *   2. the provider-mix file answers the same question with the same function, so its total equals
 *      counts.json's;
 *   3. the floor names its own quantity - jobRows, not jobs - and its number is the file's rows.
 *
 * It also holds the removals: provider-coverage.json's three unread totals stay out.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const REGISTRY = path.join(ROOT, 'database', 'registry');
const read = (dir, name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const { listedPostings } = require('../../frontend/js/posting-live.js');

test('the jobs page rule is distinct addresses, live rows only', () => {
  const rows = [
    { apply_url: 'https://example.test/a', title: 'A' },
    { apply_url: 'https://example.test/a', title: 'A again' },
    { apply_url: 'https://example.test/b', title: 'B', stale: true },
    { apply_url: 'https://example.test/c', title: 'C' },
    { title: 'no address, titled' },
  ];
  assert.deepStrictEqual(listedPostings(rows).map((row) => row.title), ['A', 'C', 'no address, titled']);
});

test('counts.json publishes the postings the page lists, not the rows the file holds', () => {
  const jobsFile = read(DATA, 'jobs-live.json');
  const rows = Array.isArray(jobsFile) ? jobsFile : (jobsFile.jobs || []);
  const counts = read(DATA, 'counts.json');
  assert.strictEqual(counts.jobs, listedPostings(rows).length,
    'counts.json jobs is not what listedPostings says the pages list');
  assert.ok(counts.jobs <= rows.length, 'a page cannot list more postings than the file holds');
});

test('provider-mix answers the same question with the same function', () => {
  const mix = read(DATA, 'provider-mix.json');
  const counts = read(DATA, 'counts.json');
  assert.strictEqual(mix.totals.jobs, counts.jobs,
    'provider-mix totals.jobs and counts.json jobs are two answers to one question');
  assert.match(mix.note, /posting-live\.js/, 'the file does not say which rule produced its total');
});

test('the floor says which quantity it counts, and counts that one', () => {
  const floor = read(REGISTRY, 'data-floor.json');
  const jobsFile = read(DATA, 'jobs-live.json');
  const rows = Array.isArray(jobsFile) ? jobsFile : (jobsFile.jobs || []);
  assert.ok(floor.counts.jobRows, 'the floor has no jobRows entry');
  assert.strictEqual(floor.counts.jobs, undefined,
    'the floor entry is called jobs again, which reads as the number the page prints');
  assert.strictEqual(floor.counts.jobRows.floor, rows.length,
    'the floor does not equal the rows in jobs-live.json');
  assert.match(floor.counts.jobRows.why, /counts every row/,
    'the entry does not say it counts rows rather than postings');
});

test('provider-coverage.json carries no total that nothing reads', () => {
  const coverage = read(DATA, 'provider-coverage.json');
  for (const key of ['total_providers', 'total_courses', 'with_courses']) {
    assert.strictEqual(coverage[key], undefined,
      `${key} is back: it is a second copy of a count counts.json owns, and nothing reads it`);
  }
  /* the two the connector builder maintains stay */
  assert.ok(coverage.via_platform_partner, 'via_platform_partner is written by the connector builder');
  assert.ok(coverage.own_course_pages, 'own_course_pages is written by the connector builder');
});
