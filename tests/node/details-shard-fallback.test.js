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

const shard = require('../../frontend/js/course-shard');
const generator = require('../../scripts/build/course-shards');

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
        assert.match(url, /data\/course-shards\/\d{2,3}\.json$/);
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

// the page's own resolution line: `item = shardCourse || handAddedCourse || store.getCourseById(id)`
const resolveLikeThePage = (shardCourse, handAddedCourse, store, id) => shardCourse || handAddedCourse || store.getCourseById(id);

test('when the shard fails the page still resolves the right course from the catalogue', async () => {
    const store = { getCourseById: (id) => (id === COURSE.id ? COURSE : null) };
    const hit = await shard.load(COURSE.id, { fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) });
    assert.strictEqual(resolveLikeThePage(hit.record, null, store, COURSE.id), COURSE);
});

test('when the shard succeeds the catalogue is never consulted', async () => {
    let consulted = false;
    const store = { getCourseById: () => { consulted = true; return null; } };
    const hit = await shard.load(COURSE.id, { fetchImpl: async () => okShard(COURSE.id, COURSE) });
    assert.strictEqual(resolveLikeThePage(hit.record, null, store, COURSE.id), COURSE);
    assert.strictEqual(consulted, false);
});

test('a different course id still lands in a shard that holds it', async () => {
    const other = { id: 'course-ai-02', title: 'AI' };
    const hit = await shard.load(other.id, { fetchImpl: async () => okShard(other.id, other) });
    assert.strictEqual(hit.record, other);
    assert.strictEqual(hit.shard, shard.shardName(other.id));
});

/* A course an administrator added by hand is in neither the catalogue nor its shards. The page asks
   data/manual-postings.json for it before it reaches for the catalogue, so these tests hold that
   file to the same rule the shards are held to: the catalogue is never consulted. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function manualPostingsWith(fetchImpl) {
    const code = fs.readFileSync(path.join(__dirname, '../../frontend/js/manual-postings.js'), 'utf8');
    /* the page loads the drawn-row rule before this file, so the sandbox does too */
    const rule = fs.readFileSync(path.join(__dirname, '../../frontend/js/manual-row-visible.js'), 'utf8');
    const window = { location: { pathname: '/pages/details.html' } };
    const sandbox = { window, fetch: fetchImpl, console, Date, isNaN, Promise, String, Array, JSON };
    vm.createContext(sandbox);
    vm.runInContext(rule, sandbox);
    vm.runInContext(code, sandbox);
    return window.HYT_MANUAL;
}

const HAND_ADDED = { id: 'manual-course-a40eff58bb', kind: 'course', title: 'Embedded systems for children', provider: 'Creativa (MCIT)', source: 'manual' };

test('a hand-added course is found by id, and the only file read is manual-postings.json', async () => {
    const asked = [];
    const manual = manualPostingsWith(async (url) => {
        asked.push(String(url));
        return { ok: true, json: async () => ({ rows: [HAND_ADDED] }) };
    });
    const row = await manual.byId('manual-course-a40eff58bb');
    assert.strictEqual(row, HAND_ADDED);
    assert.deepStrictEqual(asked, ['../data/manual-postings.json']);
});

test('an id that is not hand-added returns null, so the catalogue path still runs', async () => {
    const manual = manualPostingsWith(async () => ({ ok: true, json: async () => ({ rows: [HAND_ADDED] }) }));
    assert.strictEqual(await manual.byId('course-ai-02'), null);
});

test('a missing file is a miss, not an error', async () => {
    const manual = manualPostingsWith(async () => ({ ok: false, status: 404, json: async () => ({}) }));
    assert.strictEqual(await manual.byId('manual-course-a40eff58bb'), null);
});

test('the page resolves a hand-added course without consulting the catalogue', async () => {
    let consulted = false;
    const store = { getCourseById: () => { consulted = true; return null; } };
    const manual = manualPostingsWith(async () => ({ ok: true, json: async () => ({ rows: [HAND_ADDED] }) }));
    // the shard misses: a hand-added id is not in any shard
    const hit = await shard.load(HAND_ADDED.id, { fetchImpl: async () => ({ ok: true, json: async () => ({}) }) });
    assert.strictEqual(hit.record, null);
    const handAdded = await manual.byId(HAND_ADDED.id);
    assert.strictEqual(resolveLikeThePage(hit.record, handAdded, store, HAND_ADDED.id), HAND_ADDED);
    assert.strictEqual(consulted, false);
});
