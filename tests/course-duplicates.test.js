/* The guard against a second card for the same course, and the reasons it is shaped this way.
 *
 * scripts/ci/verify-course-duplicates.js is the check; this file is what fails if it is weakened,
 * removed, or unhooked from the chain. The identity rule and its limits are measured and written
 * down in that script's header, so the tests below pin the behaviour rather than re-argue it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const guard = require('../scripts/ci/verify-course-duplicates.js');

const row = (over) => Object.assign({
    id: 'course-x-1',
    title: 'Project Management',
    provider: 'Massachusetts Institute of Technology',
    level: 'Undergraduate',
    language: 'English',
    enrollmentUrl: 'https://ocw.mit.edu/courses/1-040-project-management-spring-2009/',
}, over || {});

const feedRow = (over) => Object.assign({
    id: 'mit-learn-1',
    title: 'Project Management',
    provider: 'Massachusetts Institute of Technology',
    level: 'Undergraduate',
    enrollmentUrl: 'https://ocw.mit.edu/courses/1-040-project-management-spring-2004/',
}, over || {});

test('the shipped catalogue holds no duplicate pair the registry does not name', () => {
    const { rows, known } = guard.loadInputs();
    assert.deepStrictEqual(guard.verify(rows, known), []);
    assert.strictEqual(known.count, known.pairs.length, 'the registry counts what it lists');
});

test('a pair the registry does not name fails, and the message names both ids', () => {
    const problems = guard.verify([row(), feedRow()], { count: 0, pairs: [] });
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /course-x-1/);
    assert.match(problems[0], /mit-learn-1/);
    assert.match(problems[0], /does not name the pair/);
});

test('a named pair passes, which is the state the catalogue is in today', () => {
    const known = { count: 1, pairs: [{ key: guard.courseKey(row()), ids: ['course-x-1', 'mit-learn-1'] }] };
    assert.deepStrictEqual(guard.verify([row(), feedRow()], known), []);
});

test('a registry entry with no pair behind it fails, so the list can only shrink', () => {
    const known = { count: 1, pairs: [{ key: 'ocw.mit.edu#1.040#project management', ids: ['course-massachusetts-institute--344b4e', 'mit-learn-3663'] }] };
    const problems = guard.verify([row({ id: 'other', title: 'Something Else' })], known);
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /no longer holds/);
});

test('an entry whose ids are not the pair ids fails, so the baseline cannot be edited to hide a row', () => {
    const known = { count: 1, pairs: [{ key: guard.courseKey(row()), ids: ['course-x-1', 'some-third-row'] }] };
    const problems = guard.verify([row(), feedRow()], known);
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /the registry names course-x-1 and some-third-row, the catalogue holds course-x-1 and mit-learn-1/);
});

test('level and language are not part of the identity, because the two rows of a pair disagree on them', () => {
    const scraped = row({ level: 'Undergraduate', language: 'English' });
    const feed = feedRow({ level: '', language: undefined });
    assert.strictEqual(guard.courseKey(scraped), guard.courseKey(feed));
    assert.strictEqual(guard.duplicateGroups([scraped, feed]).size, 1);
});

test('a row whose URL carries no course number is not given an identity it cannot prove', () => {
    const a = row({ id: 'coursera-a', title: 'Machine Learning', enrollmentUrl: 'https://www.coursera.org/learn/machine-learning' });
    const b = row({ id: 'coursera-b', title: 'Machine Learning', enrollmentUrl: 'https://www.coursera.org/learn/machine-learning-again' });
    assert.strictEqual(guard.courseKey(a), '');
    assert.strictEqual(guard.duplicateGroups([a, b]).size, 0, 'the check does not claim to see duplicates it cannot prove');
});

test('the duplicate guard is in the npm test chain, so deleting it fails by name', () => {
    const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.test;
    assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'ci', 'verify-course-duplicates.js')),
        'scripts/ci/verify-course-duplicates.js is gone: the catalogue can hold a course twice again and nothing fails');
    assert.ok(script.includes('node scripts/ci/verify-course-duplicates.js'),
        'the guard exists but npm test does not run it, so a duplicate pair would pass CI');
    assert.ok(script.includes('tests/course-duplicates.test.js'),
        'this test file is not in the npm test list, so it never runs in CI');
});
