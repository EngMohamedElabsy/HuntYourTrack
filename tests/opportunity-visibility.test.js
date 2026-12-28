/* Jobs and internships can be retired from the console, the way a course already can.
 *
 * The route, the filters and the migration are held here, without a database: this suite runs
 * under `node --test` in a job with no MySQL, so what it can prove is the shape - the routes exist
 * under the same scope as the course one, the two public lists and the search filter on the column,
 * and the migration is guarded and touches both tables. What it cannot prove is that MySQL accepts
 * the SQL; that is named in the PR and in the migration's own comment.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const admin = fs.readFileSync(path.join(ROOT, 'backend', 'routes', 'admin.api.routes.js'), 'utf8');
const opps = fs.readFileSync(path.join(ROOT, 'backend', 'routes', 'opportunities.api.routes.js'), 'utf8');
const catalog = fs.readFileSync(path.join(ROOT, 'backend', 'routes', 'catalog.api.routes.js'), 'utf8');
const migration = fs.readFileSync(path.join(ROOT, 'database', 'mysql', 'provider', '041_opportunity_visibility.sql'), 'utf8');

test('both tables have a visibility route, under the same scope as the course one', () => {
  for (const [route, scope] of [["/admin/jobs/:id/visibility", 'manage_catalogue'], ["/admin/internships/:id/visibility", 'manage_catalogue']]) {
    const at = admin.indexOf(`router.patch('${route}'`);
    assert.ok(at > 0, `${route} exists`);
    const line = admin.slice(at, admin.indexOf('\n', at));
    assert.ok(line.includes(`adminScope('${scope}')`), `${route} is guarded by ${scope}`);
  }
  /* the course route is the pattern; all three take the same two values */
  assert.ok(/visibility must be "visible" or "hidden"/.test(admin), 'the same two values, the same sentence');
});

test('the console can read all three tables it can retire a row from', () => {
  /* The retirement route is only a feature if a console table can press it. The catalogue panel
     lists courses from /admin/courses; these two reads give it the other two tables, with the same
     scope, the same paging, the same `q` and the same `visibility` parameter - including the
     `visibility=hidden` read, which is how a retired row keeps its REMOVED mark. */
  for (const [route, key] of [["/admin/jobs", 'jobs'], ["/admin/internships", 'internships']]) {
    const at = admin.indexOf(`router.get('${route}'`);
    assert.ok(at > 0, `${route} exists`);
    const body = admin.slice(at, admin.indexOf('}));', at));
    assert.ok(body.includes("adminScope('manage_catalogue')"), `${route} is under manage_catalogue`);
    assert.ok(/req\.query\.visibility/.test(body), `${route} answers visibility=hidden`);
    assert.ok(new RegExp(`paged\\(`).test(body) && body.includes(`'${key}'`), `${route} pages like the courses list`);
  }
  /* and the console's own catalogue table offers Remove on all three kinds: the table the console
     paints is admin-catalogue-views.js, and each kind's row goes to that kind's route */
  const views = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'admin-catalogue-views.js'), 'utf8');
  for (const kind of ['course', 'internship', 'job']) {
    assert.ok(views.includes(`remove: { kind: '${kind}'`) || new RegExp(`kind: '${kind}',`).test(views),
      `the ${kind} view has a remove`);
  }
  assert.ok(/\/admin\/' \+ v\.remove\.kind \+ 's\//.test(views),
    'one address built from the kind, not a second rule per table');
  assert.ok(!/has no route that retires one/.test(views), 'the sentence that said there was no route is gone');
});

test('a retired row is a state, not a delete: the route only ever updates', () => {
  const start = admin.indexOf('const opportunityVisibility =');
  const body = admin.slice(start, admin.indexOf('router.patch(\'/admin/jobs', start));
  assert.ok(/UPDATE \$\{table\} SET visibility = \? WHERE id = \?/.test(body), 'the write is an UPDATE');
  assert.ok(!/DELETE\s+FROM/i.test(body), 'nothing here deletes a row');
});

test('the public lists and the search filter on the column', () => {
  assert.ok(/"j\.visibility = 'visible'"/.test(opps), 'the jobs list hides retired rows');
  assert.ok(/"i\.visibility = 'visible'"/.test(opps), 'the internships list hides retired rows');
  const searchJobs = catalog.slice(catalog.indexOf("FROM jobs WHERE"));
  assert.ok(/FROM jobs WHERE visibility = 'visible'/.test(searchJobs), 'the search hides retired jobs');
  assert.ok(/FROM internships WHERE visibility = 'visible'/.test(catalog), 'the search hides retired internships');
  assert.ok(/COUNT\(\*\) AS n FROM jobs WHERE visibility = 'visible'/.test(catalog), 'and so does its count');
});

test('the migration is guarded and touches both tables', () => {
  for (const table of ['jobs', 'internships']) {
    assert.ok(new RegExp(`TABLE_NAME = '${table}'`).test(migration), `${table} is looked up before the ALTER`);
    assert.ok(new RegExp(`ALTER TABLE ${table} ADD COLUMN visibility`).test(migration), `${table} gains the column`);
  }
  assert.ok(!/^\s*ALTER TABLE/m.test(migration), 'no unguarded ALTER: MySQL 8 has no ADD COLUMN IF NOT EXISTS');
  assert.ok(/DEFAULT 'visible'/.test(migration), 'every row that already exists is visible, not hidden');
});

test('the file the site reads does not carry a retired row', () => {
  /* The console said removed and the site kept serving it: /data/jobs-live.json and
     /data/opportunities.json answered every row in the table, so the decision reached the database
     and stopped there. The courses feed has always filtered on visibility; these two now do too. */
  const data = fs.readFileSync(path.join(ROOT, 'backend', 'routes', 'data.api.routes.js'), 'utf8');
  for (const table of ['internships', 'jobs']) {
    const at = data.indexOf(`SELECT * FROM ${table} WHERE visibility`);
    assert.ok(at > 0, `the ${table} feed filters visibility`);
    assert.ok(/visibility = 'visible'/.test(data.slice(at, at + 120)), `the ${table} feed serves visible rows only`);
  }
});

test('the file the internships page paints from carries the approved postings', () => {
  /* The page's first paint reads data/opportunities.json, not the API list, so an approved posting
     that only reached /api/v1/internships was on the site and not on the screen. The file carries
     them in front of the catalogue, and an approval drops the built answer, so the next load has
     the posting without waiting for an export or a restart. */
  const app = fs.readFileSync(path.join(ROOT, 'backend', 'app.js'), 'utf8');
  assert.ok(/approved_permanent/.test(app) && /toOpportunity/.test(app), 'full mode reads the approved postings for the file');
  const lib = fs.readFileSync(path.join(ROOT, 'backend', 'lib', 'catalogue-files.js'), 'utf8');
  assert.ok(/postings/.test(lib) && /concat\(rows\)/.test(lib), 'the postings lead the catalogue in the built file');
  const postings = fs.readFileSync(path.join(ROOT, 'backend', 'routes', 'postings.api.routes.js'), 'utf8');
  assert.ok(/invalidate\('opportunities\.json'\)/.test(postings), 'a decision drops the built file');
});
