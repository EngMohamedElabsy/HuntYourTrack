'use strict';
/*
 * The nightly's own gate against a tree the schema cannot hold.
 *
 * Two nights in a row it died inside the seed on a different disagreement: a provider list with one
 * id on two rows, then a duration longer than its column. Both were visible before the insert and
 * both arrived one per four-hour cycle, because MySQL refuses only the first. So the net is tested
 * here the way it is used: on recorded inserts, against the schema the migrations leave behind, and
 * each class it must catch is proven with a row that breaks it - a net that catches one of the four
 * is not worth a step in the nightly.
 */
const test = require('node:test');
const assert = require('node:assert');
const { inspect, readSchema, parseType, recordingProblem } = require('../../scripts/ci/verify-seed-fits-schema');

const schema = readSchema();
const columnsOf = (table) => schema.get(table).columns;

test('the schema reader knows the columns the seed writes, after the migrations that widened them', () => {
  assert.ok(schema.size > 40, `only ${schema.size} table(s) were read`);
  const courses = columnsOf('courses');
  /* duration is TEXT since 066: a sentence of unbounded length is stored whole and shortened by the
   * card, so the reader must see a column with no width rather than a number that was a guess */
  assert.strictEqual(courses.get('duration').kind, 'text');
  assert.strictEqual(courses.get('duration').width, null);
  assert.strictEqual(courses.get('external_id').width, 255);
  assert.strictEqual(courses.get('duration').nullable, true);
  assert.strictEqual(courses.get('title').nullable, false);
  const providers = columnsOf('providers');
  assert.deepStrictEqual(providers.get('type').values, ['university', 'company', 'individual_publisher', 'bootcamp', 'government', 'ngo', 'other']);
  assert.ok(schema.get('providers').unique.some((cols) => cols.length === 1 && cols[0] === 'slug'), 'providers.slug is a unique key');
  assert.ok(schema.get('courses').unique.some((cols) => cols.length === 1 && cols[0] === 'external_id'), 'courses.external_id is a unique key');
});

test('a value wider than its column is named, with the width and the row count', () => {
  const found = inspect([{
    table: 'courses',
    columns: ['external_id', 'title', 'duration'],
    rows: [
      ['c1', 'x'.repeat(401), 'a duration of any length fits a text column'],
      ['c2', 'Another', 'short'],
    ],
  }], schema);
  assert.strictEqual(found.width.length, 1);
  const [finding] = found.width;
  assert.strictEqual(finding.column, 'title');
  assert.strictEqual(finding.declared, 400);
  assert.strictEqual(finding.worst, 401);
  assert.strictEqual(finding.rows, 1);
});

test('a null in a NOT NULL column is named', () => {
  const found = inspect([{
    table: 'courses',
    columns: ['external_id', 'title'],
    rows: [['c1', null], ['c2', 'A title']],
  }], schema);
  assert.strictEqual(found.nulls.length, 1);
  assert.strictEqual(found.nulls[0].column, 'title');
  assert.strictEqual(found.nulls[0].count, 1);
});

test('two rows sharing a unique key are named, which is the fault that cost the 16 December night', () => {
  /* the provider list carried "International Institute of Information Technology, Hyderabad" and
   * "... Bangalore" with one slug between them, and the seed refused the whole registry */
  const slug = 'international-institute-of-information-technolog';
  const found = inspect([{
    table: 'providers',
    columns: ['name', 'slug'],
    rows: [
      ['International Institute of Information Technology, Hyderabad', slug],
      ['International Institute of Information Technology Bangalore', slug],
      ['Nvidia', 'nvidia'],
    ],
  }], schema);
  assert.strictEqual(found.duplicates.length, 1);
  const [dupe] = found.duplicates;
  assert.strictEqual(dupe.table, 'providers');
  assert.strictEqual(dupe.columns, 'slug');
  assert.strictEqual(dupe.values, 1);
  assert.strictEqual(dupe.rows, 2);
  assert.strictEqual(dupe.sample, slug);
});

test('a composite unique key is checked on the whole tuple, not on its parts', () => {
  const found = inspect([{
    table: 'admin_scopes',
    columns: ['account_id', 'scope'],
    rows: [[1, 'manage_catalogue'], [1, 'manage_users'], [2, 'manage_catalogue'], [1, 'manage_catalogue']],
  }], schema);
  assert.strictEqual(found.duplicates.length, 1, 'one tuple repeats; the parts repeat all over');
  assert.strictEqual(found.duplicates[0].columns, 'account_id, scope');
  assert.strictEqual(found.duplicates[0].rows, 2);
});

test('a value outside a declared ENUM is named', () => {
  const found = inspect([{
    table: 'providers',
    columns: ['name', 'slug', 'type'],
    rows: [['A provider', 'a-provider', 'university'], ['Another', 'another', 'polytechnic']],
  }], schema);
  assert.strictEqual(found.enums.length, 1);
  assert.strictEqual(found.enums[0].column, 'type');
  assert.deepStrictEqual(found.enums[0].seen, [{ value: 'polytechnic', rows: 1 }]);
});

test('a column or table the schema does not carry is reported rather than silently skipped', () => {
  const found = inspect([{ table: 'not_a_table', columns: ['id'], rows: [[1]] }], schema);
  assert.deepStrictEqual(found.unknown, ['not_a_table']);
});

test('a clean tree has nothing to report', () => {
  const found = inspect([{
    table: 'providers',
    columns: ['name', 'slug', 'type'],
    rows: [['Nvidia', 'nvidia', 'company'], ['OpenLearn', 'openlearn', 'university']],
  }], schema);
  assert.deepStrictEqual(found.width, []);
  assert.deepStrictEqual(found.nulls, []);
  assert.deepStrictEqual(found.duplicates, []);
  assert.deepStrictEqual(found.enums, []);
});

test('a type is read as the width or the values it declares', () => {
  assert.deepStrictEqual(parseType('VARCHAR(120)'), { kind: 'varchar', width: 120 });
  assert.deepStrictEqual(parseType('CHAR(2)'), { kind: 'char', width: 2 });
  assert.deepStrictEqual(parseType("ENUM('a','b')"), { kind: 'enum', values: ['a', 'b'] });
  assert.deepStrictEqual(parseType('BIGINT UNSIGNED'), { kind: 'bigint', width: null });
});

test('the recorder answers an insert with the id the seed then writes into admin_scopes', () => {
  /* The gate ran the seed with its MySQL layer replaced by a recorder, and the recorder answered every
   * insert with []. So result.insertId was undefined and the seven admin_scopes rows the seed builds for
   * an administrator were reported as seven NOT NULL violations that a real database fills in - the gate
   * failing on its own stub. This runs it the way a machine with an administrator seeded runs it. */
  const { execFileSync } = require('node:child_process');
  const path = require('node:path');
  const out = execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'ci', 'verify-seed-fits-schema.js')], {
    env: { ...process.env, SEED_DEMO_ADMIN: 'true', ADMIN_PASSWORD: 'ci-admin-password-0123456789', ADMIN_EMAIL: 'ops@ci.example' },
    encoding: 'utf8',
    timeout: 120000,
  });
  assert.match(out, /recorded \d+ row\(s\) the seed builds/);
  assert.match(out, /the tree fits/);
});

/* The 22 December green: the seed could not load a module, the exit handler still wrote
 * {inserts: []}, and the check printed a stack trace, then "the tree fits", then exited 0. These
 * three cases are that gate, and the first two are the ones that have to fail. */
test('a seed that exited cleanly but built no rows is a failure, not a clean tree', () => {
  const gate = recordingProblem({ status: 0 }, [{ table: 'courses', columns: ['id'], rows: [] }]);
  assert.ok(gate, 'an empty recording passed the gate');
  assert.strictEqual(gate.built, 0);
  assert.match(gate.lines.join('\n'), /exited cleanly and recorded 0 row\(s\)/);
  assert.match(gate.lines.join('\n'), /not a checked tree: this is a failure, not a pass/);
});

test('a seed that died part-way is a failure even when it recorded some rows', () => {
  const gate = recordingProblem({ status: 1 }, [{ table: 'courses', columns: ['id'], rows: [[1], [2]] }]);
  assert.ok(gate, 'a non-zero exit with a partial recording passed the gate');
  assert.strictEqual(gate.built, 2);
  assert.match(gate.lines.join('\n'), /exited with 1 and recorded 2 row\(s\)/);
});

test('a seed that exited cleanly with rows to check passes the gate', () => {
  assert.strictEqual(recordingProblem({ status: 0 }, [{ table: 'courses', columns: ['id'], rows: [[1]] }]), null);
});
