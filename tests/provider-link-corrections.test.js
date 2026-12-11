/* The provider link corrections, and the check that holds them.
 *
 * scripts/ci/verify-provider-links.js is the check; this file is what fails if it is weakened,
 * unhooked from the chain, or left holding a record that corrects nothing. The audit behind the
 * record crawled 4,204 provider sites on 2026-12-11 and replaced 110 dead addresses.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const guard = require('../scripts/ci/verify-provider-links.js');

const row = (over) => Object.assign({
    name: 'King Abdulaziz University',
    slug: 'king-abdulaziz-university',
    website: 'https://www.kau.edu.sa/en',
}, over || {});

const record = (over) => Object.assign({
    count: 1,
    corrections: [{
        id: 'king-abdulaziz-university',
        name: 'King Abdulaziz University',
        from: 'http://www.kau.edu.sa/home_english.aspx',
        to: 'https://www.kau.edu.sa/en',
        why: 'same host, working path',
    }],
}, over || {});

const copies = (registry, shipped) => [[row(registry || {})], [row(shipped || {})]];

test('the shipped corrections hold, and both copies agree', () => {
    const { doc, copies: shipped } = guard.loadInputs();
    assert.deepStrictEqual(guard.verify(doc, shipped), []);
    assert.ok(doc.corrections.length >= 100, 'the record ships the audit\'s corrections');
    assert.strictEqual(Number(doc.count), doc.corrections.length);
});

test('a provider still carrying the dead address is named with the address that replaced it', () => {
    const stale = { website: 'http://www.kau.edu.sa/home_english.aspx' };
    const problems = guard.verify(record(), copies(stale, stale));
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /king-abdulaziz-university/);
    assert.match(problems[0], /home_english\.aspx/);
    assert.match(problems[0], /kau\.edu\.sa\/en/);
    // one copy stale is two problems: the dead address, and the two copies disagreeing
    const oneSide = guard.verify(record(), copies(stale));
    assert.strictEqual(oneSide.length, 2, oneSide.join('\n'));
    assert.ok(oneSide.some((p) => /still carries/.test(p)));
    assert.ok(oneSide.some((p) => /stale/.test(p)));
});

test('the two copies disagreeing about one provider is a problem, whichever side is stale', () => {
    const stale = { website: 'http://www.kau.edu.sa/home_english.aspx' };
    const problems = guard.verify(record(), copies({}, stale));
    assert.ok(problems.some((p) => /still carries/.test(p) && /frontend\/data/.test(p)), problems.join('\n'));
    assert.ok(problems.some((p) => /the registry copy says .* and the shipped copy says/.test(p)), problems.join('\n'));
    const other = guard.verify(record(), copies({ website: 'https://www.kau.edu.sa/' }, {}));
    assert.ok(other.some((p) => /registry copy says/.test(p)), other.join('\n'));
});

test('a correction for a provider the directory no longer holds has to be deleted', () => {
    const problems = guard.verify(record(), [[], []]);
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /delete the entry/);
});

test('a provider that left one copy and not the other is named', () => {
    const problems = guard.verify(record(), [[], [row()]]);
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /do not hold the same providers/);
});

test('a record whose count disagrees with its entries cannot pass', () => {
    const problems = guard.verify(record({ count: 7 }), copies());
    assert.ok(problems.some((p) => /says 7 correction/.test(p)), problems.join('\n'));
});

test('an empty record proves nothing and is refused', () => {
    const problems = guard.verify(record({ count: 0, corrections: [] }), copies());
    assert.ok(problems.some((p) => /lists no entries/.test(p)), problems.join('\n'));
});

test('a website that is neither the old address nor the new one is reported, not failed', () => {
    const better = { website: 'https://kau.edu.sa/' };
    const problems = guard.verify(record(), copies(better, better));
    assert.deepStrictEqual(problems, []);
    const seen = guard.summary(record(), copies(better, better));
    assert.strictEqual(seen.thirdAddress, 1, 'a harvest that found a better address is visible, not red');
});

test('the provider link check is in the npm test chain, so deleting it fails by name', () => {
    const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.test;
    assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'ci', 'verify-provider-links.js')),
        'scripts/ci/verify-provider-links.js is gone: a re-crawl can put 110 dead links back and nothing fails');
    assert.ok(script.includes('node scripts/ci/verify-provider-links.js'),
        'the guard exists but npm test does not run it, so a reverted correction would pass CI');
    assert.ok(fs.existsSync(path.join(ROOT, 'database', 'registry', 'provider-link-corrections.json')),
        'the corrections record is the only place the audit\'s verdicts are written down');
});
