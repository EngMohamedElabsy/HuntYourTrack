/* The provider website statuses, and the check that holds them.
 *
 * scripts/ci/verify-provider-websites.js is the check; this file is what fails if it is weakened,
 * unhooked from the chain, or left holding a status with no date. The 2026-12-11 check fetched all
 * 5,153 provider addresses once and 28 rows came out of it with a status.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const guard = require('../scripts/ci/verify-provider-websites.js');

const row = (over) => Object.assign({
    name: 'Gomel Engineering Institute', slug: 'gomel-engineering-institute',
    website: null, website_status: 'unsourced', website_checked: '2026-12-11',
    website_note: 'gii.by redirects to a gambling page',
}, over || {});
const entry = (over) => Object.assign({
    id: 'gomel-engineering-institute', name: 'Gomel Engineering Institute', status: 'unsourced',
    checked: '2026-12-11', website: null, reason: 'gii.by redirects to a gambling page',
}, over || {});
const record = (over) => Object.assign({ count: 1, checked: '2026-12-11', rows: [entry()] }, over || {});
const copies = (registry, shipped) => [[row(registry || {})], [row(shipped || {})]];

test('the shipped statuses hold, are dated, and match both copies', () => {
    const { doc, copies: shipped } = guard.loadInputs();
    assert.deepStrictEqual(guard.verify(doc, shipped), []);
    assert.ok(doc.rows.length >= 20, 'the record ships the check\'s findings');
    assert.strictEqual(Number(doc.count), doc.rows.length);
    const seen = guard.summary(doc, shipped);
    assert.strictEqual(seen.checked, '2026-12-11');
});

test('an unsourced row that still carries a website is a problem', () => {
    const problems = guard.verify(record(), copies({ website: 'https://example.edu/' }));
    assert.ok(problems.some((p) => /unsourced and still carries/.test(p)), problems.join('\n'));
});

test('a status with no checked day is refused, in the row and in the record', () => {
    const problems = guard.verify(record({ rows: [entry({ checked: '' })] }), copies({ website_checked: '' }));
    assert.ok(problems.some((p) => /no checked day/.test(p)), problems.join('\n'));
    // and the copy that still carries a day is named as disagreeing with the undated record
    assert.ok(problems.some((p) => /frontend\/data\/providers\.json says it was checked 2026-12-11/.test(p)), problems.join('\n'));
});

test('a status the record does not explain is named', () => {
    const problems = guard.verify(record(), copies({ website_status: 'verified', website: 'https://example.edu/' }));
    assert.ok(problems.some((p) => /says "verified" and the record says "unsourced"/.test(p)), problems.join('\n'));
});

test('a row carrying a status with no record entry is named', () => {
    const problems = guard.verify(record({ count: 0, rows: [] }), copies());
    assert.ok(problems.some((p) => /no record explains/.test(p)), problems.join('\n'));
});

test('the two copies disagreeing about a status is a problem', () => {
    const problems = guard.verify(record(), copies({}, { website_status: 'unreachable' }));
    assert.ok(problems.some((p) => /frontend\/data\/providers\.json says "unreachable"/.test(p)), problems.join('\n'));
});

test('a status that describes a URL but carries none is a problem', () => {
    const problems = guard.verify(record({ rows: [entry({ status: 'verified', website: 'https://example.edu/' })] }),
        copies({ website_status: 'verified', website: null }));
    assert.ok(problems.some((p) => /carries no website/.test(p)), problems.join('\n'));
});

test('the website status check is in the npm test chain', () => {
    const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.test;
    assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'ci', 'verify-provider-websites.js')));
    assert.ok(script.includes('node scripts/ci/verify-provider-websites.js'),
        'the guard exists but npm test does not run it, so a status could rot unnoticed');
});
