/*
 * The detail page's shard fast path: one file instead of the whole catalogue, and a fallback that
 * cannot be skipped.
 *
 * details.html needs one course row. frontend/data/course-shards/<NN>.json holds a slice of the
 * catalogue keyed by id, so the page fetches about a hundred kilobytes instead of the 1.77 MB
 * gzipped catalogue. Every way that can fail must end in the page rendering the right course from
 * the full catalogue, which is what these tests force.
 */
const test = require('node:test');
const assert = require('node:assert');

const shard = require('../frontend/js/course-shard');
const generator = require('../scripts/build/course-shards');

const COURSE = { id: 'course-eng-civil-01', title: 'Engineering Mechanics I', provider: 'MIT' };

const okShard = (id, record) => ({
    ok: true,
    json: async () => ({ [id]: record }),
});

test('the browser hash and the generator hash agree, so a shard name never drifts', () => {
    for (let i = 0; i < 2000; i += 1) {
        const id = `course-${i}-${(i * 7919) % 1013}`;
        assert.strictEqual(shard.hashId(id), generator.hashId(id));
        assert.strictEqual(shard.shardName(id), generator.shardName(id));
    }
    assert.strictEqual(shard.shardName(COURSE.id), generator.shardName(COURSE.id));
});

test('a shard that holds the id returns the record verbatim', async () => {
    const hit = await shard.load(COURSE.id, { fetchImpl: async (url) => {
        assert.match(url, /data\/course-shards\/\d\d\.json$/);
        return okShard(COURSE.id, COURSE);
    } });
    assert.strictEqual(hit.source, 'shard');
    assert.deepStrictEqual(hit.record, COURSE);
});

test('a 404 shard returns null so the page falls back to the catalogue', async () => {
    const hit = await shard.load(COURSE.id, { fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) });
    assert.strictEqual(hit.record, null);
    assert.strictEqual(hit.source, 'shard-http');
});

test('a shard that does not hold the id returns null', async () => {
    const hit = await shard.load(COURSE.id, { fetchImpl: async () => okShard('some-other-course', COURSE) });
    assert.strictEqual(hit.record, null);
    assert.strictEqual(hit.source, 'shard-missing-id');
});

test('a network failure returns null instead of throwing', async () => {
    const hit = await shard.load(COURSE.id, { fetchImpl: async () => { throw new Error('offline'); } });
    assert.strictEqual(hit.record, null);
    assert.strictEqual(hit.source, 'shard-error');
});

test('unreadable JSON returns null instead of throwing', async () => {
    const hit = await shard.load(COURSE.id, { fetchImpl: async () => ({ ok: true, json: async () => { throw new Error('bad json'); } }) });
    assert.strictEqual(hit.record, null);
    assert.strictEqual(hit.source, 'shard-error');
});

test('no id means no shard request at all', async () => {
    let called = false;
    const hit = await shard.load('', { fetchImpl: async () => { called = true; return okShard('x', {}); } });
    assert.strictEqual(hit.record, null);
    assert.strictEqual(called, false);
});

// the page's own resolution line: `item = shardCourse || store.getCourseById(id)`
const resolveLikeThePage = (shardCourse, store, id) => shardCourse || store.getCourseById(id);

test('when the shard fails the page still resolves the right course from the catalogue', async () => {
    const store = { getCourseById: (id) => (id === COURSE.id ? COURSE : null) };
    const hit = await shard.load(COURSE.id, { fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) });
    assert.strictEqual(resolveLikeThePage(hit.record, store, COURSE.id), COURSE);
});

test('when the shard succeeds the catalogue is never consulted', async () => {
    let consulted = false;
    const store = { getCourseById: () => { consulted = true; return null; } };
    const hit = await shard.load(COURSE.id, { fetchImpl: async () => okShard(COURSE.id, COURSE) });
    assert.strictEqual(resolveLikeThePage(hit.record, store, COURSE.id), COURSE);
    assert.strictEqual(consulted, false);
});

test('a different course id still lands in a shard that holds it', async () => {
    const other = { id: 'course-ai-02', title: 'AI' };
    const hit = await shard.load(other.id, { fetchImpl: async () => okShard(other.id, other) });
    assert.strictEqual(hit.record, other);
    assert.strictEqual(hit.shard, shard.shardName(other.id));
});
