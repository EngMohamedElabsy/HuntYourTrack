/* The ceiling on catalogue rows the repository cannot re-read.
 *
 * The decision is docs/project/decision-unsourced-rows.md: the rows stay, the number stays
 * visible, the count may only fall. These tests pin the check that holds it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const guard = require('../scripts/ci/verify-unbacked-rows.js');

const state = (total, catalogueRows, list) => ({
    counts: { catalogueRows },
    unaccounted: { total, list: list || [{ name: 'no platform named', rows: total }] },
});

const registry = (over) => Object.assign({ ceiling: 1713, catalogueRows: 10069 }, over || {});

test('the shipped catalogue is inside the recorded ceiling', () => {
    const { connectionsState } = require('../backend/lib/pipeline-connections');
    const recorded = JSON.parse(fs.readFileSync(guard.REGISTRY, 'utf8'));
    const live = connectionsState(ROOT);
    assert.deepStrictEqual(guard.verify(live, recorded), []);
    assert.strictEqual(recorded.ceiling, live.unaccounted.total,
        'the ceiling and the measured number have drifted apart; lower the ceiling to the measured value in the commit that says why');
});

test('more unbacked rows than the ceiling fails, and names the platform that grew', () => {
    const problems = guard.verify(state(1800, 10069, [{ name: 'edx', rows: 700 }]), registry());
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /1800 catalogue row\(s\) have no named source, 87 more than the ceiling of 1713/);
    assert.match(problems[0], /edx 700/);
});

test('a fall below the ceiling passes, and the run says to lower the ceiling', () => {
    assert.deepStrictEqual(guard.verify(state(1600, 10069), registry()), []);
});

test('a ceiling measured on a different catalogue size fails, because it is not the same number', () => {
    const problems = guard.verify(state(1713, 10000), registry());
    assert.strictEqual(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], /measured on 10069 catalogue row\(s\) and the catalogue holds 10000/);
});

test('a registry with no ceiling fails instead of passing silently', () => {
    const problems = guard.verify(state(1713, 10069), { catalogueRows: 10069 });
    assert.strictEqual(problems.length, 1);
    assert.match(problems[0], /no numeric ceiling/);
});

test('the unbacked-rows guard is in the npm test chain, so deleting it fails by name', () => {
    const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.test;
    assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'ci', 'verify-unbacked-rows.js')),
        'scripts/ci/verify-unbacked-rows.js is gone: the catalogue can grow rows nothing in the repository can re-read and nothing fails');
    assert.ok(script.includes('node scripts/ci/verify-unbacked-rows.js'),
        'the guard exists but npm test does not run it');
    /* The list the runner actually executes, not the script as a string: a filename mentioned in a
       comment, in a standalone node call or in another step of the chain satisfies a substring test
       while the file never runs. */
    const listed = (script.split(' && ').find((p) => p.startsWith('node --test')) || '')
        .trim().split(/\s+/).filter((p) => p && !p.startsWith('-'))
        .map((p) => p.replace(/^tests\//, ''));
    assert.ok(listed.includes('unbacked-rows.test.js'),
        'this test file is not inside the node --test list npm test runs, so it never runs in CI');
});
