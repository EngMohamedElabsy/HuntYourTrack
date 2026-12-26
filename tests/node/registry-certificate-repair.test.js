/*
 * The one-time catalogue repair, tested on rows and on files.
 *
 * The defect it cleans up: the provider pass wrote `certificate: ""` on a record whose source
 * publishes no certificate, so the copies that do not follow a key list carried a key the shipped
 * copy never has (course-eng-civil-01, nightly COPY-DRIFT). The repair removes that key once, from
 * every copy, and only under the narrow criterion; everything else must survive untouched,
 * including a second run.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { repairRows, repairCopies } = require('../../scripts/ci/repair-registry-certificate');

const shippedRow = (id, extra) => Object.assign({ id, title: 't' }, extra || {});

test('removes the invented key from a row whose shipped copy has none', () => {
    const rows = [{ id: 'course-eng-civil-01', title: 't', certificate: '' }];
    const removed = repairRows(rows, [shippedRow('course-eng-civil-01')]);
    assert.deepStrictEqual(removed, ['course-eng-civil-01']);
    assert.strictEqual('certificate' in rows[0], false);
});

test('keeps "" when the shipped copy carries it too', () => {
    const rows = [{ id: 'course-a', title: 't', certificate: '' }];
    assert.deepStrictEqual(repairRows(rows, [shippedRow('course-a', { certificate: '' })]), []);
    assert.strictEqual(rows[0].certificate, '');
});

test('never touches a real certificate', () => {
    const rows = [{ id: 'course-b', title: 't', certificate: 'Professional Certificate' }];
    assert.deepStrictEqual(repairRows(rows, [shippedRow('course-b', { certificate: 'Professional Certificate' })]), []);
    assert.strictEqual(rows[0].certificate, 'Professional Certificate');
});

test('leaves a row the shipped copy does not hold alone', () => {
    const rows = [{ id: 'course-gone', title: 't', certificate: '' }];
    assert.deepStrictEqual(repairRows(rows, []), []);
    assert.strictEqual(rows[0].certificate, '');
});

test('running it twice changes nothing the second time', () => {
    const rows = [
        { id: 'course-eng-civil-01', title: 't', certificate: '' },
        { id: 'course-a', title: 't', certificate: '' },
    ];
    const shipped = [shippedRow('course-eng-civil-01'), shippedRow('course-a', { certificate: '' })];
    assert.deepStrictEqual(repairRows(rows, shipped), ['course-eng-civil-01']);
    assert.deepStrictEqual(repairRows(rows, shipped), []);
    assert.deepStrictEqual(rows.map((r) => r.certificate), [undefined, '']);
});

test('every copy is repaired against the shipped rows in one pass, and the shipped copy is untouched', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-repair-'));
    const shipped = path.join(dir, 'shipped.json');
    const registry = path.join(dir, 'registry.json');
    const nosql = path.join(dir, 'nosql.json');
    const shippedRows = [shippedRow('course-eng-civil-01'), shippedRow('course-a', { certificate: '' })];
    fs.writeFileSync(shipped, JSON.stringify(shippedRows));
    fs.writeFileSync(registry, JSON.stringify([
        { id: 'course-eng-civil-01', title: 't', certificate: '' },
        { id: 'course-a', title: 't', certificate: '' },
    ]));
    // a copy that is wrong for a different reason: its "" on course-a must stay, because the
    // shipped row for course-a carries "" as well
    fs.writeFileSync(nosql, JSON.stringify([
        { id: 'course-eng-civil-01', title: 't', certificate: '' },
        { id: 'course-a', title: 't', certificate: '' },
        { id: 'course-z', title: 't', certificate: '' },
    ]));

    const first = repairCopies(shipped, [shipped, registry, nosql]);
    assert.deepStrictEqual(first[registry].removed, ['course-eng-civil-01']);
    assert.deepStrictEqual(first[nosql].removed, ['course-eng-civil-01']);
    assert.deepStrictEqual(first[shipped].removed, [], 'the shipped copy can never match its own criterion');

    const afterShipped = JSON.parse(fs.readFileSync(shipped, 'utf8'));
    assert.deepStrictEqual(afterShipped, shippedRows, 'the shipped copy is never rewritten');
    const afterNosql = JSON.parse(fs.readFileSync(nosql, 'utf8'));
    assert.deepStrictEqual(afterNosql.map((r) => r.certificate), [undefined, '', '']);

    const second = repairCopies(shipped, [shipped, registry, nosql]);
    for (const outcome of Object.values(second)) assert.deepStrictEqual(outcome.removed, []);
    fs.rmSync(dir, { recursive: true, force: true });
});
