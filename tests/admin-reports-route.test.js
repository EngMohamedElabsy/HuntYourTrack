/* GET /admin/reports on the full API, asserted without a database.
 *
 * The reported-courses panel reads this route and the full stack had no such route at all: the
 * page asked, got 404, and drew "The report queue could not be read" while the lite build listed
 * rows. What this file proves is the part that can be proved here - that a report row comes back
 * in the shape the page reads, that a report whose target is gone gets its id as a label and no
 * link rather than a link to a page that does not exist, that an empty queue answers rather than
 * throws, and that the labels cost one query per record type instead of one per report.
 *
 * It stubs backend/db/mysql, so it does not prove the SQL is valid against real MySQL, and it does
 * not prove the page renders what comes back. Those two need the database.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const resolveIn = (rel) => require.resolve(path.join(ROOT, rel));
const stub = (rel, exports) => {
  const id = resolveIn(rel);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};

/* Mutable fakes: each test sets what the "database" holds, then calls the route's own handler. */
let reports = [];
let rowsByTable = {};
let openCount = 0;
let queries = [];

const queryAll = async (sql, params) => {
  queries.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
  if (/FROM reports r/.test(sql)) return reports;
  const table = (/FROM (\w+)/.exec(sql) || [])[1];
  return rowsByTable[table] || [];
};
const one = async (sql) => { queries.push({ sql: sql.replace(/\s+/g, ' ').trim(), params: [] }); return { c: openCount }; };

stub('backend/db/mysql.js', { queryAll, one, query: async () => [[]], transaction: async (fn) => fn({}) });
stub('backend/db/mongo.js', { logEvent: async () => {} });
stub('backend/sync/reconcile.js', { runReconcile: async () => ({}), latestRun: async () => null });
stub('backend/routes/health.api.routes.js', { buildHealth: () => ({}) });
stub('backend/services/managed.js', {});
stub('backend/sync/state.js', {});
stub('backend/middleware/auth.js', { requireAuth: (req, res, next) => next(), requireRole: () => (req, res, next) => next() });

const router = require(path.join(ROOT, 'backend', 'routes', 'admin.api.routes.js'));
const route = router.stack.find((layer) => layer.route && layer.route.path === '/admin/reports' && layer.route.methods.get);
const handler = route.route.stack[route.route.stack.length - 1].handle;

/* The route's answer, exactly as the page would receive it. */
function callRoute(query = {}) {
  return new Promise((resolve, reject) => {
    const res = { json: (body) => resolve(body), status() { return res; }, send: (body) => resolve(body) };
    Promise.resolve(handler({ query, user: { id: 1 } }, res, reject)).catch(reject);
  });
}

const report = (id, entityType, entityId, extra = {}) => ({
  id, reporter_id: 2, entity_type: entityType, entity_id: entityId, reason: 'dead link', details: 'the link 404s',
  status: 'open', created_at: new Date('2026-12-09T10:00:00Z'), resolved_at: null,
  reporter_name: 'Mohamed Elabsy', reporter_email: 'student@huntyourtrack.local', ...extra,
});

test.beforeEach(() => { reports = []; rowsByTable = {}; openCount = 0; queries = []; });

test('a report comes back in the shape the page reads, with the record\'s name and link', async () => {
  reports = [
    report(91, 'course', 'coursera-ABC'),
    report(92, 'internship', 'opp-gh-777'),
    report(93, 'provider', 'acme'),
    report(94, 'internship', 'opp-gone'),
  ];
  rowsByTable = {
    courses: [{ id: 5, external_id: 'coursera-ABC', title: 'Regression Models' }],
    internships: [{ id: 77, external_id: 'opp-gh-777', title: 'Data Science Intern (2027 Start)' }],
    providers: [{ id: 3, slug: 'acme', name: 'Acme University' }],
  };
  openCount = 3;

  const body = await callRoute();

  assert.strictEqual(body.success, true);
  assert.strictEqual(body.count, 4);
  assert.strictEqual(body.openCount, 3);
  assert.deepStrictEqual(
    body.reports.map((r) => [r.id, r.targetLabel, r.targetHref]),
    [
      [91, 'Regression Models', 'details.html?type=course&id=coursera-ABC'],
      [92, 'Data Science Intern (2027 Start)', 'details.html?type=internship&id=opp-gh-777'],
      [93, 'Acme University', 'provider.html?id=acme'],
      // the target is gone: the id is the label, and there is no link to a page that is not there
      [94, 'opp-gone', null],
    ]
  );
  for (const row of body.reports) {
    for (const field of ['id', 'targetType', 'targetId', 'targetLabel', 'targetHref', 'reason', 'details', 'status', 'reporter', 'reporterEmail', 'createdAt']) {
      assert.ok(field in row, `every row carries ${field}, which the panel reads`);
    }
  }
  assert.strictEqual(body.reports[0].reporter, 'Mohamed Elabsy');
  assert.strictEqual(body.reports[0].targetType, 'course');
});

test('four reports cost one query per record type, not one per report', async () => {
  reports = [
    report(91, 'course', 'coursera-ABC'), report(92, 'course', 'coursera-DEF'),
    report(93, 'internship', 'opp-gh-777'), report(94, 'internship', 'opp-gone'),
  ];
  rowsByTable = { courses: [], internships: [] };

  await callRoute();

  const selects = queries.filter((q) => /^SELECT \* FROM/.test(q.sql));
  assert.strictEqual(queries.length, 4, `4 reports -> rows + 2 target types + openCount, got ${queries.length}: ${queries.map((q) => q.sql.slice(0, 40)).join(' | ')}`);
  assert.strictEqual(selects.length, 2, 'one label query per record type');
  // both ids of a type travel in one statement
  assert.strictEqual(selects[0].params.length, 4, 'two ids, matched by public id and by row id');
});

test('an empty queue answers instead of throwing', async () => {
  reports = [];
  const body = await callRoute();
  assert.strictEqual(body.success, true);
  assert.strictEqual(body.count, 0);
  assert.strictEqual(body.openCount, 0);
  assert.deepStrictEqual(body.reports, []);
});

test('the status filter reaches the query as a bound value', async () => {
  reports = [report(91, 'course', 'coursera-ABC')];
  rowsByTable = { courses: [] };
  await callRoute({ status: 'open' });
  assert.deepStrictEqual(queries[0].params, ['open']);
  assert.match(queries[0].sql, /WHERE r\.status = \?/);
});
