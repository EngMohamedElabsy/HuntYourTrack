/* GET /providers?all=1 on the full API, asserted without a database.
 *
 * backend/app.js refuses ?all=1 everywhere except /courses and /providers, and prints a sentence
 * naming those two lists. The providers handler never read the parameter: it went straight into
 * pagination(), so a caller who followed the sentence got a twenty-row page out of a 5,346-row
 * table, with a total that said 5,346 and nothing to say the rest was missing. A promise the
 * guard makes and the handler breaks is worse than no guard.
 *
 * What this file proves: the handler asks MySQL for the whole table when all=1 is set, answers in
 * one page with a shape a client cannot read as page one of many, and leaves ordinary paging
 * untouched when it is not. It also pins the guard's list to the handlers that honour it, so the
 * sentence cannot drift away from the code again.
 *
 * It stubs backend/db/mysql, so it does not prove the SQL is valid against real MySQL. The row
 * count and the byte size come from the shipped provider set, which is the same data the import
 * loads, and providerOut() is the route's own shape.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const resolveIn = (rel) => require.resolve(path.join(ROOT, rel));
const stub = (rel, exports) => {
  const id = resolveIn(rel);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};

/* The shipped provider set, in the column shape the route's SELECT returns. */
const shipped = (() => {
  const file = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'providers.json'), 'utf8'));
  const rows = Array.isArray(file) ? file : (file.providers || []);
  return rows.map((p, i) => ({
    id: i + 1,
    slug: p.slug,
    name: p.name,
    type: p.type,
    country: p.country,
    region: p.region,
    website: p.website,
    logo_url: p.logo_url,
    local_logo: p.logo_file || null,
    has_courses: p.has_courses ? 1 : 0,
    course_count: p.course_count || 0,
    site_reachable: p.site_reachable === undefined ? null : (p.site_reachable ? 1 : 0),
    status: 'active',
    registry_rank: null,
    coverage_source: p.coverage_source || null,
  }));
})();

let providers = [];
let queries = [];

const queryAll = async (sql, params) => {
  const flat = sql.replace(/\s+/g, ' ').trim();
  queries.push({ sql: flat, params });
  if (/SELECT p\.\* FROM providers p WHERE/.test(flat)) {
    const m = /LIMIT (\d+) OFFSET (\d+)/.exec(flat);
    const limit = m ? Number(m[1]) : providers.length;
    const offset = m ? Number(m[2]) : 0;
    return providers.slice(offset, offset + limit);
  }
  return [];
};
const one = async (sql) => {
  queries.push({ sql: sql.replace(/\s+/g, ' ').trim(), params: [] });
  if (/COUNT\(\*\) AS total FROM providers p/.test(sql)) return { total: providers.length };
  return { total: 0 };
};

stub('backend/db/mysql.js', { queryAll, one, query: async () => [[]], transaction: async (fn) => fn({}) });
stub('backend/db/mongo.js', { logEvent: async () => {}, collections: () => ({}) });

const router = require(path.join(ROOT, 'backend', 'routes', 'catalog.api.routes.js'));
const route = router.stack.find((layer) => layer.route && layer.route.path === '/providers' && layer.route.methods.get);
const handler = route.route.stack[route.route.stack.length - 1].handle;

function callRoute(query = {}) {
  return new Promise((resolve, reject) => {
    const res = { json: (body) => resolve(body), status() { return res; }, send: (body) => resolve(body) };
    Promise.resolve(handler({ query, user: null }, res, reject)).catch(reject);
  });
}

test.beforeEach(() => { providers = shipped; queries = []; });

test('all=1 asks for every provider row in one page', async () => {
  const body = await callRoute({ all: '1' });

  const listQuery = queries.find((q) => /SELECT p\.\* FROM providers p WHERE/.test(q.sql));
  assert.ok(listQuery, 'the providers list query ran');
  assert.match(listQuery.sql, new RegExp(`LIMIT ${providers.length} OFFSET 0$`), 'one page holding the whole table');

  assert.strictEqual(body.providers.length, providers.length);
  assert.strictEqual(body.count, providers.length);
  assert.strictEqual(body.total, providers.length);
  assert.strictEqual(body.page, 1);
  assert.strictEqual(body.limit, providers.length);
  assert.strictEqual(body.totalPages, 1, 'a client cannot read this as the first of many pages');
  assert.strictEqual(body.success, true);

  /* the size that decided this was implemented rather than refused: the whole set in one body */
  const bytes = Buffer.byteLength(JSON.stringify(body));
  console.log(`providers?all=1 -> ${body.providers.length} rows, ${bytes} bytes (${(bytes / 1048576).toFixed(2)} MB)`);
  assert.ok(bytes > 0);
});

test('without all=1 the list still pages, and the shape still says how many pages there are', async () => {
  const body = await callRoute({});

  const listQuery = queries.find((q) => /SELECT p\.\* FROM providers p WHERE/.test(q.sql));
  assert.match(listQuery.sql, /LIMIT 20 OFFSET 0$/);
  assert.strictEqual(body.providers.length, 20);
  assert.strictEqual(body.page, 1);
  assert.strictEqual(body.limit, 20);
  assert.strictEqual(body.total, providers.length);
  assert.strictEqual(body.totalPages, Math.ceil(providers.length / 20));

  const third = await callRoute({ page: '3', limit: '50' });
  const thirdQuery = queries.filter((q) => /SELECT p\.\* FROM providers p WHERE/.test(q.sql)).pop();
  assert.match(thirdQuery.sql, /LIMIT 50 OFFSET 100$/);
  assert.strictEqual(third.page, 3);
  assert.strictEqual(third.limit, 50);
});

test('the guard in app.js only names lists whose handler reads all=1', () => {
  const app = fs.readFileSync(path.join(ROOT, 'backend', 'app.js'), 'utf8');
  const set = /const ALL_SUPPORTED = new Set\(\[([^\]]*)\]\)/.exec(app);
  assert.ok(set, 'the guard still declares which lists support all=1');
  const listed = set[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
  assert.ok(listed.length, 'the guard names at least one list');

  const routes = fs.readFileSync(path.join(ROOT, 'backend', 'routes', 'catalog.api.routes.js'), 'utf8');
  const missing = listed.filter((p) => {
    const at = routes.indexOf(`router.get('${p}'`);
    if (at < 0) return true;
    const next = routes.indexOf('\nrouter.get(', at + 1);
    const body = routes.slice(at, next < 0 ? routes.length : next);
    return !/req\.query\.all/.test(body);
  });
  assert.deepStrictEqual(missing, [], 'every list the guard promises all=1 to reads the parameter');
});
