/* The provider merges, and the check that holds them.
 *
 * scripts/ci/verify-provider-merges.js is the check; this file is what fails if it is weakened,
 * unhooked from the chain, or left holding a record that removes nothing. Ten duplicate provider
 * rows were merged away on 2026-12-11, seven from the no-course provider audit and three from the
 * successor-domain proposals it left for a decision.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const guard = require('../scripts/ci/verify-provider-merges.js');

const row = (slug, over) => Object.assign({ name: slug, slug, website: 'https://example.edu/' }, over || {});
const entry = (over) => Object.assign({
    kept: 'tampere-university',
    removed: 'university-of-tampere',
    kept_name: 'Tampere University',
    removed_name: 'University of Tampere',
    why: 'merged 2019',
}, over || {});
const record = (over) => Object.assign({ count: 1, merges: [entry()] }, over || {});
const copies = (registry, shipped) => [
    [row('tampere-university'), ...(registry || [])],
    [row('tampere-university'), ...(shipped || [])],
];

test('the shipped merges hold, both copies agree, and no course names a removed provider', () => {
    const { doc, copies: shipped, courses } = guard.loadInputs();
    assert.deepStrictEqual(guard.verify(doc, shipped, courses), []);
    assert.ok(doc.merges.length >= 7, 'the record ships the audit\'s merges');
    assert.strictEqual(Number(doc.count), doc.merges.length);
    const seen = guard.summary(doc, shipped);
    assert.strictEqual(seen.keptPresent, doc.merges.length, 'every kept row is present in both copies');
    assert.strictEqual(seen.rows[0], seen.rows[1], 'the two copies hold the same number of rows');
});

test('a removed row that comes back is named with the row it was merged into', () => {
    // back in one copy is two problems: the row is back, and the two copies no longer agree
    const problems = guard.verify(record(), copies([row('university-of-tampere')], []));
    assert.strictEqual(problems.length, 2, problems.join('\n'));
    assert.match(problems[0], /university-of-tampere/);
    assert.match(problems[0], /tampere-university/);
    assert.match(problems[0], /database\/registry\/providers\.json/);
    assert.match(problems[1], /different providers/);
    // back in both copies is the merge not holding at all
    const both = guard.verify(record(), copies([row('university-of-tampere')], [row('university-of-tampere')]));
    assert.strictEqual(both.length, 2, both.join('\n'));
    assert.ok(both.every((p) => /still present/.test(p)), both.join('\n'));
});

test('a merge into a row the directory does not hold is a problem', () => {
    const problems = guard.verify(record(), [[], []]);
    assert.ok(problems.some((p) => /does not hold/.test(p)), problems.join('\n'));
});

test('the two copies holding different providers is a problem', () => {
    const problems = guard.verify(record(), copies([], [row('somebody-else')]));
    assert.ok(problems.some((p) => /different providers/.test(p)), problems.join('\n'));
});

test('a course row naming a merged-away provider is a problem', () => {
    const problems = guard.verify(record(), copies(), [{ provider: 'University of Tampere', title: 'x' }]);
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /loses its card/);
});

test('a record whose count disagrees with its entries cannot pass', () => {
    const problems = guard.verify(record({ count: 9 }), copies());
    assert.ok(problems.some((p) => /says 9 merge/.test(p)), problems.join('\n'));
});

test('an empty record proves nothing and is refused', () => {
    const problems = guard.verify(record({ count: 0, merges: [] }), copies());
    assert.ok(problems.some((p) => /lists no entries/.test(p)), problems.join('\n'));
});

test('a row kept by one entry and removed by another cannot pass', () => {
    const doc = { count: 2, merges: [entry(), entry({ kept: 'university-of-tampere', removed: 'tampere-university' })] };
    const problems = guard.verify(doc, copies());
    assert.ok(problems.some((p) => /kept by one entry and removed by another/.test(p)), problems.join('\n'));
});

test('the merge check is in the npm test chain, so deleting it fails by name', () => {
    const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.test;
    assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'ci', 'verify-provider-merges.js')),
        'scripts/ci/verify-provider-merges.js is gone: a re-crawl can put ten duplicate rows back and nothing fails');
    assert.ok(script.includes('node scripts/ci/verify-provider-merges.js'),
        'the guard exists but npm test does not run it, so a reverted merge would pass CI');
    assert.ok(fs.existsSync(path.join(ROOT, 'database', 'registry', 'provider-merges.json')),
        'the merge record is the only place the decision to remove a row is written down');
});
