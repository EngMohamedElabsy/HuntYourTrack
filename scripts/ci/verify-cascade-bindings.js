'use strict';
/**
 * A guard for the class of bug that only shows up when the row exists.
 *
 * The account-delete cascade binds values to columns across a dozen tables, and the tables do not
 * agree on what a user is: some key on the numeric account id, some on the uuid string, and one -
 * completion_verifications - was VARCHAR when it shipped and was narrowed to BIGINT UNSIGNED by a
 * later migration. Binding a uuid to a numeric column does not fail in review, does not fail on an
 * account with no rows, and fails with ER_TRUNCATED_WRONG_VALUE 1292 the moment the account has a
 * row in that table, which is exactly the account a person deletes.
 *
 * So the types are read from the migrations rather than from memory: every CREATE TABLE and every
 * ALTER TABLE ... ADD / MODIFY / CHANGE is replayed in the order the migrate runner applies them
 * (database/mysql first, then database/mysql/core, each in filename order), and every statement in the
 * delete route is then checked against the type it is actually binding to.
 *
 *   node scripts/ci/verify-cascade-bindings.js
 *   node scripts/ci/verify-cascade-bindings.js --json
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SQL_ROOT = path.join(ROOT, 'database', 'mysql');
const ROUTE = path.join(ROOT, 'backend', 'routes', 'auth.api.routes.js');

const NUMERIC = /^(TINY|SMALL|MEDIUM|BIG)?INT|^DECIMAL|^NUMERIC|^FLOAT|^DOUBLE|^BIT/i;
const TEXTUAL = /CHAR|TEXT|ENUM|JSON/i;

/* The order the migrations actually run in.
 *
 * The repository is moving its SQL into role folders with a manifest that defines the run order.
 * This guard replays the migrations to learn what type each column really has, so it has to read
 * the order from the manifest when there is one: a guard that replays the wrong order goes on
 * saying "ok" while describing a schema nobody runs, which is worse than no guard at all. When
 * there is no manifest it falls back to the order backend/db/migrate.js uses today - the top-level
 * files, then core, each by filename. A manifest that exists but resolves to no readable file is a
 * failure, not a fallback, for the same reason.
 */
function migrationFiles() {
  const manifestPath = path.join(SQL_ROOT, 'manifest.json');
  const scan = (dir) => fs.readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((file) => path.join(dir, file));
  const fallback = () => [...scan(SQL_ROOT), ...scan(path.join(SQL_ROOT, 'core'))];
  if (!fs.existsSync(manifestPath)) {
    ORDER = 'filename order (database/mysql, then database/mysql/core; no manifest.json)';
    const files = fallback();
    assertComplete(files);
    return files;
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    throw new Error(`database/mysql/manifest.json exists but does not parse: ${err.message}`);
  }
  const list = Array.isArray(manifest)
    ? manifest
    : (manifest.files || manifest.migrations || manifest.order || manifest.sequence || []);
  /* An entry is either a path or the manifest's own shape, {"seq": 1, "folder": "core",
     "file": "001_users_rbac.sql"}, where the folder is part of the location: dropping it looks for
     database/mysql/001_users_rbac.sql, finds nothing, and the guard then reports that it cannot read
     the order at all. The folder is joined when it is there, and an entry without one is resolved
     where it exists - from the repository root ("database/mysql/core/001_schema.sql"), from the SQL
     root ("core/001_schema.sql") or by filename alone. */
  const named = list
    .map((entry) => {
      if (typeof entry === 'string') return { value: entry };
      if (!entry) return null;
      if (entry.folder && entry.file) return { value: path.join(entry.folder, entry.file) };
      return { value: entry.path || entry.file };
    })
    .filter((entry) => entry && entry.value)
    .map(({ value }) => {
      if (path.isAbsolute(value)) return value;
      const fromRoot = path.join(ROOT, value);
      if (fs.existsSync(fromRoot)) return fromRoot;
      return path.join(SQL_ROOT, value);
    });
  const readable = named.filter((file) => fs.existsSync(file));
  if (!readable.length) {
    throw new Error('database/mysql/manifest.json exists but names no readable .sql file; '
      + 'the guard cannot replay the real order, so it will not pretend the schema is known');
  }
  ORDER = `database/mysql/manifest.json (${readable.length} of ${named.length} named files)`;
  assertComplete(readable);
  return readable;
}

let ORDER = 'unknown';

/** Every .sql file under database/mysql has to be in the order that was replayed.
 *
 * The tree is moving its SQL into role folders. On that tree the filename fallback finds only the
 * files still sitting where it looks, replays a schema missing the rest, and can still pass the
 * canary, because the migration that narrows completion_verifications.user_id would be replayed
 * while the CREATE TABLE it narrows was not. A replay that covers part of the schema is not a
 * weaker answer, it is a wrong one, so a partial order is a failure. */
function assertComplete(files) {
  const all = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.sql')) all.push(full);
    }
  };
  walk(SQL_ROOT);
  /* database/mysql/checks holds diagnostics, not schema.
   *
   * A file in there is a query a person runs to answer a question about a database - checks/
   * duplicate-threads.sql decides whether the doubling it describes is a conversation created twice
   * or one conversation holding the same words twice - and it must never be replayed as a migration.
   * The rule above is that every .sql under database/mysql is in the replay order, and that rule is
   * right for schema; applied to a diagnostic it says the guard is describing a schema nobody runs,
   * which is not what happened.
   *
   * So the exemption is narrow in both directions, because an exemption with only one direction is a
   * place a real migration can hide: a checks/ file that is missing from the replay order is fine,
   * and a checks/ file that IS named in the replay order is a failure - the migrator would run a
   * diagnostic as if it were schema, on every database built from scratch. */
  const CHECKS_DIR = path.join(SQL_ROOT, 'checks');
  /* database/mysql/seed holds rows a person loads to look at the product with, not schema either.
   *
   * demo-students.sql writes three student seats and ends with the queries that read its own rows
   * back. It is re-runnable and it is data; replaying it as a migration would write those seats into
   * every database built from scratch, before the catalogue it points at exists. It sits under mysql/
   * because that is the database it writes to and a reader looks for SQL there.
   *
   * The exemption is narrow in both directions for the same reason as checks/: a seed file missing
   * from the replay order is fine, and a seed file named in the replay order is a failure. */
  const SEED_DIR = path.join(SQL_ROOT, 'seed');
  const isDiagnostic = (f) => path.resolve(f).startsWith(path.resolve(CHECKS_DIR) + path.sep);
  const isSeed = (f) => path.resolve(f).startsWith(path.resolve(SEED_DIR) + path.sep);
  const isNotSchema = (f) => isDiagnostic(f) || isSeed(f);
  const replayed = new Set(files.map((f) => path.resolve(f)));
  const schema = all.filter((f) => !isNotSchema(f));
  const missing = schema.filter((f) => !replayed.has(path.resolve(f)));
  if (missing.length) {
    throw new Error(`${schema.length} schema .sql file(s) live under database/mysql and the replayed order names ${replayed.size}; `
      + `missing: ${missing.map((f) => path.relative(ROOT, f)).join(', ')}. `
      + 'Add them to database/mysql/manifest.json, or the guard is describing a schema nobody runs.');
  }
  const replayedSeeds = all.filter((f) => isSeed(f) && replayed.has(path.resolve(f)));
  if (replayedSeeds.length) {
    throw new Error(`${replayedSeeds.map((f) => path.relative(ROOT, f)).join(', ')} is a seed under `
      + 'database/mysql/seed and is named in the replay order. Seed rows are not migrations: the migrator would '
      + 'write them into every database built from scratch. Remove it from database/mysql/manifest.json.');
  }
  const replayedDiagnostics = all.filter((f) => isDiagnostic(f) && replayed.has(path.resolve(f)));
  if (replayedDiagnostics.length) {
    throw new Error(`${replayedDiagnostics.map((f) => path.relative(ROOT, f)).join(', ')} is a diagnostic under `
      + 'database/mysql/checks and is named in the replay order. Diagnostics are not migrations: the migrator would '
      + 'run it as schema on every database built from scratch. Remove it from database/mysql/manifest.json.');
  }
}

/** table -> { column -> declared type }, replayed in migration order. */
function columnTypes() {
  const tables = {};
  const setColumn = (table, column, type) => {
    if (!tables[table]) tables[table] = {};
    tables[table][column] = type;
  };
  for (const file of migrationFiles()) {
    const sql = fs.readFileSync(file, 'utf8')
      .replace(/^\s*--.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    /* CREATE TABLE <name> ( ... ) */
    const create = /CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+`?(\w+)`?\s*\(([\s\S]*?)\)\s*ENGINE/gi;
    let m;
    while ((m = create.exec(sql))) {
      const [, table, body] = m;
      for (const line of body.split('\n')) {
        const col = line.trim().match(/^`?(\w+)`?\s+([A-Za-z]+(?:\([^)]*\))?(?:\s+UNSIGNED)?)/);
        if (!col) continue;
        const keyword = col[1].toUpperCase();
        if (['PRIMARY', 'KEY', 'UNIQUE', 'INDEX', 'CONSTRAINT', 'FOREIGN', 'CHECK'].includes(keyword)) continue;
        setColumn(table, col[1], col[2]);
      }
    }
    /* ALTER TABLE <name> ... ADD COLUMN c T | MODIFY c T | CHANGE old c T */
    const alter = /ALTER\s+TABLE\s+`?(\w+)`?\s*([\s\S]*?);/gi;
    while ((m = alter.exec(sql))) {
      const [, table, body] = m;
      for (const clause of body.split(',')) {
        const add = clause.match(/\bADD\s+(?:COLUMN\s+)?`?(\w+)`?\s+([A-Za-z]+(?:\([^)]*\))?(?:\s+UNSIGNED)?)/i);
        const mod = clause.match(/\bMODIFY\s+(?:COLUMN\s+)?`?(\w+)`?\s+([A-Za-z]+(?:\([^)]*\))?(?:\s+UNSIGNED)?)/i);
        const chg = clause.match(/\bCHANGE\s+(?:COLUMN\s+)?`?(\w+)`?\s+`?(\w+)`?\s+([A-Za-z]+(?:\([^)]*\))?(?:\s+UNSIGNED)?)/i);
        if (chg) setColumn(table, chg[2], chg[3]);
        else if (mod) setColumn(table, mod[1], mod[2]);
        else if (add && !/\bADD\s+(?:CONSTRAINT|KEY|INDEX|FOREIGN|UNIQUE|PRIMARY)\b/i.test(clause)) setColumn(table, add[1], add[2]);
      }
    }
  }
  return tables;
}

/** What a bound expression actually is: a number, the uuid string, or text. */
function kindOf(expression) {
  const e = String(expression).trim();
  if (/^String\(row\.uuid\)$|^row\.uuid$/.test(e)) return 'uuid';
  if (/^String\(row\.id\)$|^row\.id$/.test(e)) return 'number';
  if (/^\d+$/.test(e)) return 'number';
  if (/^'[^']*'$/.test(e) || /^[a-zA-Z_$][\w$]*$/.test(e)) return 'text';
  return 'unknown';
}

function deleteRouteBody() {
  const text = fs.readFileSync(ROUTE, 'utf8');
  const start = text.indexOf("router.delete('/account'");
  if (start < 0) throw new Error('the delete route is not in ' + ROUTE);
  const end = text.indexOf('\n}));', start);
  return text.slice(start, end > 0 ? end : undefined);
}

/** Every statement in the route with the columns it compares or sets, and what it binds there. */
function statements() {
  const body = deleteRouteBody();
  const out = [];
  const pattern = /(?:'(DELETE FROM [^']+)'|`(UPDATE [^`]+)`|'(UPDATE [^']+)')\s*,\s*\[([^\]]*)\]/g;
  let m;
  while ((m = pattern.exec(body))) {
    const sql = (m[1] || m[2] || m[3]).replace(/\s+/g, ' ').trim();
    const bindings = (m[4] || '').split(',').map((x) => x.trim()).filter(Boolean);
    const table = (sql.match(/^(?:DELETE FROM|UPDATE)\s+(\w+)/i) || [])[1];
    const columns = [];
    const setPart = sql.match(/\bSET\b([\s\S]*?)\bWHERE\b/i);
    if (setPart) {
      const re = /`?(\w+)`?\s*=\s*\?/g;
      let c;
      while ((c = re.exec(setPart[1]))) columns.push(c[1]);
    }
    const wherePart = sql.match(/\bWHERE\b([\s\S]*)$/i);
    if (wherePart) {
      const re = /`?(\w+)`?\s*=\s*\?/g;
      let c;
      while ((c = re.exec(wherePart[1]))) columns.push(c[1]);
    }
    out.push({ sql, table, columns, bindings });
  }
  return out;
}

const tables = columnTypes();

/* One canary for the replay itself. completion_verifications.user_id ships as VARCHAR(64) in
   005_courses_catalog.sql and is narrowed to BIGINT UNSIGNED by 014_verifications_for_app_users.sql,
   so a replay that ends up with the varchar has read the migrations out of order - and an order
   that is wrong is an order that says "ok" about a schema nobody runs. */
const canary = (tables.completion_verifications || {}).user_id || '';
if (!NUMERIC.test(canary)) {
  console.error(`FAIL: the replay says completion_verifications.user_id is "${canary}", but 014 narrows it to BIGINT UNSIGNED.`);
  console.error('The migrations were read in an order that does not match how they run (' + ORDER + ').');
  process.exitCode = 1;
}

const rows = [];
const problems = [];

for (const st of statements()) {
  st.columns.forEach((column, i) => {
    const declared = (tables[st.table] || {})[column];
    const bound = st.bindings[i];
    const kind = bound === undefined ? 'missing' : kindOf(bound);
    let verdict = 'ok';
    if (!declared) verdict = 'unknown column';
    else if (NUMERIC.test(declared) && kind === 'uuid') verdict = 'FAIL uuid into a numeric column';
    else if (NUMERIC.test(declared) && kind === 'text') verdict = 'check: text into a numeric column';
    else if (TEXTUAL.test(declared) && kind === 'uuid') verdict = 'ok (text column takes a uuid)';
    rows.push({ table: st.table, column, declared: declared || '(not found)', bound: bound || '(none)', kind, verdict });
    if (verdict.startsWith('FAIL')) problems.push(`${st.table}.${column} is ${declared} and is bound ${bound}`);
  });
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ rows, problems, order: ORDER }, null, 2));
} else {
  const pad = (s, n) => String(s).padEnd(n).slice(0, n);
  console.log(pad('table', 28) + pad('column', 20) + pad('declared type', 26) + pad('bound', 18) + 'verdict');
  for (const r of rows) {
    console.log(pad(r.table, 28) + pad(r.column, 20) + pad(r.declared, 26) + pad(r.bound, 18) + r.verdict);
  }
  console.log('');
  console.log('replayed order: ' + ORDER);
  if (problems.length) {
    console.log('FAIL: a value cannot go into the column it is bound to');
    for (const p of problems) console.log('  ' + p);
    process.exitCode = 1;
  } else {
    console.log(`OK: ${rows.length} bindings, every one fits the column its migration declares`);
  }
}
