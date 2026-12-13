/* The guard against a second card for the same course, and the reasons it is shaped this way.
 *
 * scripts/ci/verify-course-duplicates.js is the check; this file is what fails if it is weakened,
 * removed, unhooked from the chain, or satisfied by naming a pair without merging it. The identity
 * rule and its limits are measured and written down in that script's header.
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

const pairEntry = (over) => Object.assign({
    key: guard.courseKey(row()),
    ids: ['course-x-1', 'mit-learn-1'],
    status: 'pending-export',
    merge: { dropped: 'course-x-1', survivor: 'mit-learn-1' },
}, over || {});

/** the pipeline side: a recorded merge and the seed's own catalogue, already merged */
const pipeline = (over) => Object.assign({
    removed: new Map([['course-x-1', { id: 'course-x-1', mergedInto: 'mit-learn-1' }]]),
    registryIds: new Set(['mit-learn-1']),
}, over || {});

test('the shipped catalogue holds no duplicate pair the registry does not name', () => {
    const { rows, known, pipeline: recorded } = guard.loadInputs();
    assert.deepStrictEqual(guard.verify(rows, known, recorded), []);
    assert.strictEqual(known.count, known.pairs.length, 'the registry counts what it lists');
});

test('every named pair carries the fields only the dropped row had onto the survivor', () => {
    const { known } = guard.loadInputs();
    const registryRows = JSON.parse(fs.readFileSync(guard.REGISTRY_CATALOGUE, 'utf8'));
    const byId = new Map(registryRows.map((r) => [String(r.id), r]));
    for (const entry of known.pairs) {
        const survivor = byId.get(String(entry.merge.survivor));
        assert.ok(survivor, `${entry.key}: the survivor is not in the seed's catalogue`);
        assert.ok(Array.isArray(entry.merge.carried) && entry.merge.carried.length,
            `${entry.key}: the entry does not say what the survivor took from the dropped row`);
        for (const field of entry.merge.carried) {
            const value = survivor[field];
            const filled = Array.isArray(value) ? value.length > 0 : (value !== undefined && value !== null && value !== '');
            assert.ok(filled, `${entry.key}: the survivor has no ${field}, so the merge lost what the dropped row knew`);
        }
        assert.ok(!byId.has(String(entry.merge.dropped)),
            `${entry.key}: the dropped row is still in the seed's catalogue, so the merge is recorded and not applied`);
    }
});

test('a pair the registry does not name fails, and the message names both ids', () => {
    const problems = guard.verify([row(), feedRow()], { count: 0, pairs: [] }, pipeline());
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /course-x-1/);
    assert.match(problems[0], /mit-learn-1/);
    assert.match(problems[0], /does not name the pair/);
});

test('a pair named with no recorded merge fails, so the registry cannot park a duplicate', () => {
    const known = { count: 1, pairs: [pairEntry({ merge: undefined })] };
    const problems = guard.verify([row(), feedRow()], known, pipeline());
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /named with no merge recorded/);
});

test('a named pair whose merge is not in the corrections document fails', () => {
    const known = { count: 1, pairs: [pairEntry()] };
    const problems = guard.verify([row(), feedRow()], known, pipeline({ removed: new Map() }));
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /is not recorded as merged into mit-learn-1/);
});

test('a merge recorded but not applied to the seed input fails', () => {
    const known = { count: 1, pairs: [pairEntry()] };
    const problems = guard.verify([row(), feedRow()], known, pipeline({ registryIds: new Set(['course-x-1', 'mit-learn-1']) }));
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /recorded and not applied/);
});

test('a named pair passes once the merge is recorded and the input is merged', () => {
    const known = { count: 1, pairs: [pairEntry()] };
    assert.deepStrictEqual(guard.verify([row(), feedRow()], known, pipeline()), []);
});

test('a registry entry with no pair behind it fails, so the list can only shrink', () => {
    const known = { count: 1, pairs: [pairEntry({ key: 'ocw.mit.edu#9.999#nothing', ids: ['a', 'b'] })] };
    const problems = guard.verify([row({ id: 'other', title: 'Something Else' })], known, pipeline());
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /no longer holds/);
});

test('an entry whose ids are not the pair ids fails, so the baseline cannot be edited to hide a row', () => {
    const known = { count: 1, pairs: [pairEntry({ ids: ['course-x-1', 'some-third-row'] })] };
    const problems = guard.verify([row(), feedRow()], known, pipeline());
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
    /* The list the runner actually executes, not the script as a string. A filename that appears in
       a comment, in a standalone node call, or in any other step of the chain satisfies a substring
       test and proves nothing: the file would still never run, and this assertion would say it does.
       That exact shape shipped a test into package.json outside the list once already. */
    const listed = (script.split(' && ').find((p) => p.startsWith('node --test')) || '')
        .trim().split(/\s+/).filter((p) => p && !p.startsWith('-'))
        .map((p) => p.replace(/^tests\//, ''));
    assert.ok(listed.includes('course-duplicates.test.js'),
        'this test file is not inside the node --test list npm test runs, so it never runs in CI');
});
