/*
 * The shard guard: generated data must agree with the file it was generated from.
 *
 * frontend/data/course-shards/ is built from frontend/data/courses-catalog.json. This is the check
 * that fails the build when they disagree - a course with no shard entry, a shard entry with no
 * course, an entry in the wrong shard, a shard over the size limit, or too many files.
 */
const test = require('node:test');
const assert = require('node:assert');

const { verify, MAX_SHARDS, MAX_GZIP_BYTES } = require('../../scripts/ci/verify-course-shards');
const { build, shardName } = require('../../scripts/build/course-shards');

const catalogue = [
    { id: 'course-eng-civil-01', title: 'Engineering Mechanics I' },
    { id: 'course-ai-02', title: 'AI' },
    { id: 'course-web-01', title: 'Web' },
];

const shardDocsFrom = (rows) => {
    const docs = new Map();
    for (const [name, doc] of build(rows)) {
        if (Object.keys(doc).length) docs.set(name, { rows: doc });
    }
    return docs;
};

test('a shard set built from the catalogue passes with no problems', () => {
    assert.deepStrictEqual(verify(catalogue, shardDocsFrom(catalogue)), []);
});

test('the real shipped catalogue and its shards agree', () => {
    const fs = require('fs');
    const path = require('path');
    const root = path.resolve(__dirname, '..', '..');
    const rows = JSON.parse(fs.readFileSync(path.join(root, 'frontend', 'data', 'courses-catalog.json'), 'utf8'));
    const { loadShards } = require('../../scripts/ci/verify-course-shards');
    const problems = verify(rows, loadShards());
    assert.deepStrictEqual(problems, [], `shards disagree with the catalogue: ${problems.slice(0, 5).join('; ')}`);
});

test('a course with no shard entry is red', () => {
    const docs = shardDocsFrom(catalogue);
    const name = shardName('course-web-01');
    delete docs.get(name).rows['course-web-01'];
    const problems = verify(catalogue, docs);
    assert.ok(problems.some((p) => p.includes('no shard entry')), problems.join('; '));
});

test('a shard entry with no course is red', () => {
    const docs = shardDocsFrom(catalogue);
    const name = shardName('course-ai-02');
    docs.get(name).rows['course-ghost-99'] = { id: 'course-ghost-99' };
    const problems = verify(catalogue, docs);
    assert.ok(problems.some((p) => p.includes('course-ghost-99') && p.includes('not in courses-catalog.json')), problems.join('; '));
});

test('an entry in the wrong shard is red', () => {
    const docs = shardDocsFrom(catalogue);
    const right = shardName('course-ai-02');
    const row = docs.get(right).rows['course-ai-02'];
    delete docs.get(right).rows['course-ai-02'];
    const wrong = [...docs.keys()].find((n) => n !== right) || right;
    docs.get(wrong).rows['course-ai-02'] = row;
    const problems = verify(catalogue, docs);
    assert.ok(problems.some((p) => p.includes('hashes to')), problems.join('; '));
});

test('a row that differs from the catalogue is red', () => {
    const docs = shardDocsFrom(catalogue);
    const name = shardName('course-ai-02');
    docs.get(name).rows['course-ai-02'] = { id: 'course-ai-02', title: 'a different title' };
    const problems = verify(catalogue, docs);
    assert.ok(problems.some((p) => p.includes('differs from its courses-catalog.json row')), problems.join('; '));
});

test('too many files is red, and a shard over the size limit is red', () => {
    const docs = shardDocsFrom(catalogue);
    const problems = verify(catalogue, docs, { maxShards: 1 });
    assert.ok(problems.some((p) => p.includes('the limit is 1')), problems.join('; '));
    const sized = shardDocsFrom(catalogue);
    sized.get(shardName('course-ai-02')).gzBytes = MAX_GZIP_BYTES + 1;
    const problems2 = verify(catalogue, sized);
    assert.ok(problems2.some((p) => p.includes('gzipped, the limit is')), problems2.join('; '));
});

test('the file limit is the builder\'s count, and the size limit is still 200 KB gzipped', () => {
    /* The count is not a second opinion: a shard set that is not the set the builder writes is
       wrong however small its files are, so the guard reads SHARD_COUNT rather than a constant of
       its own. 128 is the count that holds a shard under the ceiling at 32,587 rows. */
    const { SHARD_COUNT } = require('../../scripts/build/course-shards');
    assert.strictEqual(MAX_SHARDS, SHARD_COUNT);
    assert.strictEqual(MAX_GZIP_BYTES, 200 * 1024);
});
