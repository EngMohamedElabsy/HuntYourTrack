/* GET /courses?sort=<a sort this endpoint does not have>, on both catalogue backends.
 *
 * The lite store sorted with its own map and returned the catalogue in file order when the key was
 * missing; the MySQL route fell back to the rating order and then echoed the caller's string back
 * in the body's `sort` field. Both answered 200. A client that asked for ?sort=popular on the lite
 * deployment got 5,346 rows in file order, labelled nothing, and no way to tell. The two backends
 * also carry different vocabularies (lite has reviews and enrolled, MySQL has popular, newest and
 * relevance), so the same request could be honoured on one and ignored on the other.
 *
 * What this file proves: a sort the endpoint does not have is a 400 that names the sorts it does
 * have, the accepted list is the one the route sorts with (so the sentence cannot drift), the body's
 * `sort` is the sort that was applied rather than the one that was asked for, and the accepted lite
 * keys are keys the lite sort map really carries.
 *
 * The full-API half stubs backend/db/mysql, as tests/providers-all.test.js does, so it proves the
 * route's decision and the SQL it emits, not that MySQL would run it. No row shape is exercised:
 * the list query returns no rows, because what is under test is which ORDER BY the route chose.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

/* ------------------------------------------------------------------ full API, MySQL stubbed */
const resolveIn = (rel) => require.resolve(path.join(ROOT, rel));
const stub = (rel, exports) => {
  const id = resolveIn(rel);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};

let queries = [];
const queryAll = async (sql) => { queries.push({ sql: sql.replace(/\s+/g, ' ').trim() }); return []; };
const one = async (sql) => { queries.push({ sql: sql.replace(/\s+/g, ' ').trim() }); return { total: 0 }; };

stub('backend/db/mysql.js', { queryAll, one, query: async () => [[]], transaction: async (fn) => fn({}) });
stub('backend/db/mongo.js', { logEvent: async () => {}, collections: () => ({}) });

const router = require(path.join(ROOT, 'backend', 'routes', 'catalog.api.routes.js'));
const route = router.stack.find((layer) => layer.route && layer.route.path === '/courses' && layer.route.methods.get);
const handler = route.route.stack[route.route.stack.length - 1].handle;

function callRoute(query = {}) {
  return new Promise((resolve, reject) => {
    const res = { json: (body) => resolve({ body }), status() { return res; }, send: (body) => resolve({ body }) };
    Promise.resolve(handler({ query, user: null }, res, (err) => reject(err))).catch(reject);
  });
}

const FULL_SORTS = ['rating', 'popular', 'newest', 'title', 'relevance'];

test.beforeEach(() => { queries = []; });

test('the full route refuses a sort it does not have, before it queries anything', async () => {
  await assert.rejects(callRoute({ sort: 'bogus' }), (err) => {
    assert.strictEqual(err.status, 400, 'a sort this endpoint does not have is a refusal, not a fallback');
    assert.match(err.message, /\?sort=bogus is not a sort GET \/api\/v1\/courses has/);
    for (const key of FULL_SORTS) assert.match(err.message, new RegExp(`\\b${key}\\b`), `the sentence names ${key}`);
    assert.match(err.message, /Leave \?sort= off and it sorts by rating/);
    return true;
  });
  assert.deepStrictEqual(queries, [], 'nothing was queried for a sort the endpoint does not have');
});

test('a sort the full route does have still reaches the ORDER BY, and the body says which one', async () => {
  const cases = [
    ['rating', /ORDER BY c\.rating DESC, c\.reviews_count DESC/],
    ['popular', /ORDER BY c\.enrolled_count DESC/],
    ['newest', /ORDER BY c\.start_date DESC/],
    ['title', /ORDER BY c\.title ASC/],
    ['relevance', /ORDER BY c\.rating DESC, c\.enrolled_count DESC/],
  ];
  for (const [key, orderBy] of cases) {
    queries = [];
    const { body } = await callRoute({ sort: key });
    const list = queries.find((q) => /SELECT c\.\*, p\.slug AS provider_slug/.test(q.sql));
    assert.ok(list, `the list query ran for sort=${key}`);
    assert.match(list.sql, orderBy, `sort=${key} orders by its own column`);
    assert.strictEqual(body.sort, key, `the body reports the sort that was applied, not the one asked for`);
  }
});

test('the body never reports a sort the route did not apply', async () => {
  const { body } = await callRoute({});
  assert.strictEqual(body.sort, 'rating', 'no ?sort= reports the fallback it actually used');
});

/* ------------------------------------------------------------------ lite API, real dataset */
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'HuntYourTrack2026!';
const { createApp } = require(path.join(ROOT, 'backend', 'app.js'));

let server;
let base;
test.before(async () => {
  const app = createApp({ mode: 'lite' });
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { await new Promise((resolve) => server.close(resolve)); });

const get = async (p) => {
  const res = await fetch(base + p);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
};
const titles = (body) => (body.courses || []).map((c) => String(c.title || ''));
const ids = (body) => (body.courses || []).map((c) => c.id);

const LITE_SORTS = ['rating', 'reviews', 'enrolled', 'title'];

test('the lite route refuses a sort it does not have, and names the ones it has', async () => {
  for (const asked of ['bogus', 'popular', 'RATING', 'name']) {
    const { status, body } = await get(`/api/v1/courses?limit=3&sort=${asked}`);
    assert.strictEqual(status, 400, `sort=${asked} is refused`);
    assert.strictEqual(body.success, false);
    assert.match(body.error, new RegExp(`\\?sort=${asked} is not a sort GET /api/v1/courses has`));
    for (const key of LITE_SORTS) assert.match(body.error, new RegExp(`\\b${key}\\b`), `the sentence names ${key}`);
    assert.ok(!('courses' in body), 'a refusal carries no rows a client could read as a result');
  }
});

test('a sort the lite route does have still orders the rows, and only that sort does', async () => {
  const byTitle = await get('/api/v1/courses?limit=5&sort=title');
  assert.strictEqual(byTitle.status, 200);
  const sorted = titles(byTitle.body).slice().sort((a, b) => a.localeCompare(b));
  assert.deepStrictEqual(titles(byTitle.body), sorted, 'sort=title really orders by title');

  const byReviews = await get('/api/v1/courses?limit=5&sort=reviews');
  assert.strictEqual(byReviews.status, 200);
  const byRating = await get('/api/v1/courses?limit=5&sort=rating');
  assert.strictEqual(byRating.status, 200);
  assert.notDeepStrictEqual(ids(byReviews.body), ids(byRating.body), 'sort=reviews is not the rating order');

  const none = await get('/api/v1/courses?limit=5');
  assert.strictEqual(none.status, 200);
  assert.deepStrictEqual(ids(none.body), ids(byRating.body), 'no ?sort= is the rating order the sentence names');
});

test('the accepted lite sorts are keys the lite sort map really carries', () => {
  const src = fs.readFileSync(path.join(ROOT, 'backend', 'lite', 'routes.js'), 'utf8');
  const declared = /const COURSE_SORT_KEYS = \[([^\]]*)\]/.exec(src);
  assert.ok(declared, 'the lite route still declares which sorts a course has');
  const accepted = declared[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
  assert.deepStrictEqual(accepted, LITE_SORTS, 'the list this test checks is the list the route uses');

  const map = /const by = \{([\s\S]*?)\n  \};/.exec(src);
  assert.ok(map, 'sortRows still holds a keyed sort map');
  const keys = [...map[1].matchAll(/^\s{4}(\w+):/gm)].map((m) => m[1]);
  for (const key of accepted) {
    assert.ok(keys.includes(key), `${key} is a key sortRows can sort by, or the 400 would promise an order it cannot produce`);
  }
});

test('the full route and this test agree on the sort vocabulary', () => {
  const src = fs.readFileSync(path.join(ROOT, 'backend', 'routes', 'catalog.api.routes.js'), 'utf8');
  const map = /const COURSE_SORTS = \{([\s\S]*?)\n\};/.exec(src);
  assert.ok(map, 'the MySQL route still declares its sorts in COURSE_SORTS');
  const keys = [...map[1].matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]);
  assert.deepStrictEqual(keys, FULL_SORTS, 'the sentence a caller reads is generated from these keys, so a new one must be added here too');
});
