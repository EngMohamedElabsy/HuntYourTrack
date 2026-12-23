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
const migration = fs.readFileSync(path.join(ROOT, 'database', 'sql', 'provider', '041_opportunity_visibility.sql'), 'utf8');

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
