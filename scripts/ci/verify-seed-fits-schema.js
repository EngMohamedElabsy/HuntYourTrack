#!/usr/bin/env node
'use strict';
/*
 * THE STAGED TREE MUST FIT THE SCHEMA, AND ONE RUN MUST SAY EVERY WAY IT DOES NOT.
 *
 * The nightly kept dying inside the seed on a different disagreement each night, one per four-hour
 * cycle: a provider list with one id on two rows (16 December), then a duration longer than its
 * column (16 December, the same evening). Both were discoverable before the insert; neither was
 * reported until MySQL refused the statement, and MySQL refuses only the first one.
 *
 * So this asks the whole question at once, against the tree the fetch just wrote, before the real
 * seed touches a database. It runs the seed with its MySQL layer replaced by a recorder - the real
 * writers, the real field mapping, the real row values - and holds every recorded row to the schema
 * the migrations leave behind:
 *
 *   width       a value longer than its VARCHAR/CHAR, which MySQL answers with ER_DATA_TOO_LONG
 *   null        a null or missing value in a NOT NULL column
 *   unique      two rows sharing a value on a unique index, which the seed's upsert would silently
 *               collapse into one row, or the seed refuses outright when it reads the file
 *   enum        a value outside a declared ENUM, which MySQL refuses or truncates by mode
 *
 * A recording with no rows is itself a failure. The file is written by an exit handler, so it
 * exists even when the seed died before building anything - a missing module, a throw on the first
 * line - and reading that as a clean tree is a pass that checked nothing. It did exactly that on
 * 22 December: a stack trace, then "the tree fits", exit 0.
 *
 * It never writes anything: no database connection is opened, no file is written outside the
 * temporary recording it reads back, and the seed's own writes go to the recorder.
 *
 *   node scripts/ci/verify-seed-fits-schema.js            # check the tree in this checkout
 *   node scripts/ci/verify-seed-fits-schema.js --json     # the same findings, machine-readable
 *
 * Exit 1 when anything is found, so the nightly stops before the seed rather than inside it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SQL = path.join(ROOT, 'database', 'mysql');
const RECORD_ENV = 'HYT_SEED_RECORD';

/* ------------------------------------------------------------------ recording the seed's rows */

/** The Mongo side is not the schema under test; a stub that answers every call keeps the seed moving. */
function mongoStub() {
  const collection = {
    createIndex: async () => 'ok',
    insertMany: async () => ({ insertedCount: 0 }),
    insertOne: async () => ({ insertedId: 1 }),
    bulkWrite: async () => ({ ok: 1 }),
    updateOne: async () => ({ matchedCount: 0 }),
    updateMany: async () => ({ modifiedCount: 0 }),
    deleteMany: async () => ({ deletedCount: 0 }),
    deleteOne: async () => ({ deletedCount: 0 }),
    findOne: async () => null,
    countDocuments: async () => 0,
    distinct: async () => [],
    find: () => ({ toArray: async () => [], sort: () => ({ toArray: async () => [], limit: () => ({ toArray: async () => [] }) }), limit: () => ({ toArray: async () => [] }) }),
    aggregate: () => ({ toArray: async () => [] }),
  };
  const db = { collection: () => collection, databaseName: 'recorder', listCollections: () => ({ toArray: async () => [] }) };
  return {
    connect: async () => db,
    getDb: async () => db,
    /* the seed reaches the collections synchronously through this map, so it is the map it gets */
    collections: () => ({
      courseDetails: collection,
      localizations: collection,
      threads: collection,
      events: collection,
      savedSearches: collection,
      taxonomies: collection,
    }),
    health: async () => ({ ok: true }),
    logEvent: async () => {},
    close: async () => {},
  };
}

/**
 * Run the seed with MySQL replaced by a recorder, and answer every insert it built.
 *
 * The recording goes to a file rather than a return value because the seed is a program: it ends by
 * closing its pools and calling process.exit on a failure, and a record that only exists in memory
 * would be lost exactly when a check is most useful.
 */
function recordSeed(outFile) {
  const inserts = [];
  /* MySQL answers an INSERT with the id it gave the first row, and the seed reads it: every
   * admin_scopes row is written with the account id the app_users insert returned. A recorder that
   * answered [] made that id undefined, so the gate reported seven NOT NULL rows that a real
   * database fills in - a guard whose stub disagreed with the code it was guarding. The ids are a
   * counter, not MySQL's AUTO_INCREMENT, and nothing here compares ids across tables. */
  let nextInsertId = 1;
  const record = (sql, params) => {
    const text = String(sql || '').trim();
    const m = text.match(/^INSERT(?:\s+IGNORE)?\s+INTO\s+`?(\w+)`?\s*\(([^)]*)\)\s*VALUES/i);
    /* a SELECT is answered with an empty row set, as before: the seed reads a lookup's rows */
    if (!m) return [];
    const table = m[1];
    const columns = m[2].split(',').map((c) => c.trim().replace(/`/g, ''));
    const flat = Array.isArray(params) ? params : [];
    const rows = [];
    for (let i = 0; i + columns.length <= flat.length; i += columns.length) rows.push(flat.slice(i, i + columns.length));
    inserts.push({ table, columns, rows });
    const insertId = nextInsertId;
    nextInsertId += Math.max(rows.length, 1);
    return { insertId, affectedRows: rows.length };
  };
  const mysql = {
    pool: { end: async () => {}, query: async () => [[]], execute: async () => [[]] },
    query: async (sql, params) => record(sql, params),
    queryAll: async (sql, params) => record(sql, params),
    /* a count query is answered with zeroes so the seed can finish its summary; anything else is
     * a lookup, and a recorder has no rows to look up */
    one: async (sql) => (/count\s*\(/i.test(String(sql || '')) ? { c: 0, n: 0 } : null),
    /* mysql2's execute answers [header, fields], which is why the seed destructures it: the stub
     * wraps the header the same way, so a transaction that inserts reads the id MySQL would give */
    execute: async (sql, params) => [record(sql, params), undefined],
    transaction: async (fn) => fn({
      query: async (sql, params) => record(sql, params),
      execute: async (sql, params) => [record(sql, params), undefined],
    }),
    health: async () => ({ ok: true }),
    mysql: {},
    isRetryableDbError: () => false,
  };
  const mysqlPath = require.resolve(path.join(ROOT, 'backend/db/mysql.js'));
  const mongoPath = require.resolve(path.join(ROOT, 'backend/db/mongo.js'));
  require.cache[mysqlPath] = { id: mysqlPath, filename: mysqlPath, loaded: true, exports: mysql };
  require.cache[mongoPath] = { id: mongoPath, filename: mongoPath, loaded: true, exports: mongoStub() };
  process.on('exit', () => {
    fs.writeFileSync(outFile, JSON.stringify({ inserts }));
  });
  process.chdir(ROOT);
  require(path.join(ROOT, 'backend/seed/seed.js'));
}

/* ------------------------------------------------------------------ the schema the migrations leave */

function stripComments(sql) {
  return sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseType(text) {
  const t = String(text || '').trim();
  const varchar = t.match(/^varchar\s*\(\s*(\d+)\s*\)/i);
  if (varchar) return { kind: 'varchar', width: Number(varchar[1]) };
  const char = t.match(/^char\s*\(\s*(\d+)\s*\)/i);
  if (char) return { kind: 'char', width: Number(char[1]) };
  const en = t.match(/^enum\s*\(([^)]*)\)/i);
  if (en) {
    return { kind: 'enum', values: en[1].split(',').map((v) => v.trim().replace(/^'|'$/g, '')) };
  }
  const other = t.match(/^([a-z]+)/i);
  return { kind: other ? other[1].toLowerCase() : 'unknown', width: null };
}

/** The tables, their columns and their unique keys, as CREATE plus every ALTER in manifest order. */
function readSchema() {
  const manifest = JSON.parse(fs.readFileSync(path.join(SQL, 'manifest.json'), 'utf8'));
  const tables = new Map();
  for (const entry of manifest.migrations) {
    const file = path.join(SQL, entry.folder, entry.file);
    if (!fs.existsSync(file)) continue;
    const sql = stripComments(fs.readFileSync(file, 'utf8'));
    let m;
    const createRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(\w+)`?\s*\(([\s\S]*?)\)\s*ENGINE/gi;
    while ((m = createRe.exec(sql))) {
      const [, table, body] = m;
      const columns = new Map();
      const unique = [];
      for (const raw of body.split('\n')) {
        const def = raw.trim().replace(/,$/, '');
        if (!def) continue;
        const uniq = def.match(/^UNIQUE\s+(?:KEY|INDEX)\s+`?\w*`?\s*\(([^)]*)\)/i);
        if (uniq) {
          unique.push(uniq[1].split(',').map((c) => c.trim().replace(/`/g, '').replace(/\s*\(\d+\)$/, '')));
          continue;
        }
        const prim = def.match(/^PRIMARY\s+KEY\s*\(([^)]*)\)/i);
        if (prim) {
          unique.push(prim[1].split(',').map((c) => c.trim().replace(/`/g, '')));
          continue;
        }
        if (/^(KEY|INDEX|CONSTRAINT|FOREIGN|FULLTEXT|SPATIAL)\b/i.test(def)) continue;
        const col = def.match(/^`?(\w+)`?\s+([A-Za-z]+(?:\s*\([^)]*\))?)/);
        if (!col) continue;
        columns.set(col[1], { ...parseType(col[2]), nullable: !/NOT\s+NULL/i.test(def) });
      }
      tables.set(table, { columns, unique });
    }
    const alterRe = /ALTER\s+TABLE\s+`?(\w+)`?\s+([\s\S]*?);/gi;
    while ((m = alterRe.exec(sql))) {
      const [, table, body] = m;
      const t = tables.get(table);
      if (!t) continue;
      for (const part of body.split(/,(?![^(]*\))/)) {
        const p = part.trim();
        const mod = p.match(/^MODIFY\s+(?:COLUMN\s+)?`?(\w+)`?\s+([A-Za-z]+(?:\s*\([^)]*\))?)([\s\S]*)$/i);
        if (mod) { t.columns.set(mod[1], { ...parseType(mod[2]), nullable: !/NOT\s+NULL/i.test(mod[3]) }); continue; }
        const chg = p.match(/^CHANGE\s+(?:COLUMN\s+)?`?(\w+)`?\s+`?(\w+)`?\s+([A-Za-z]+(?:\s*\([^)]*\))?)([\s\S]*)$/i);
        if (chg) { t.columns.delete(chg[1]); t.columns.set(chg[2], { ...parseType(chg[3]), nullable: !/NOT\s+NULL/i.test(chg[4]) }); continue; }
        const add = p.match(/^ADD\s+(?:COLUMN\s+)?`?(\w+)`?\s+([A-Za-z]+(?:\s*\([^)]*\))?)([\s\S]*)$/i);
        if (add) t.columns.set(add[1], { ...parseType(add[2]), nullable: !/NOT\s+NULL/i.test(add[3]) });
      }
    }
  }
  return tables;
}

/* ------------------------------------------------------------------ the findings */

function inspect(inserts, tables) {
  const width = new Map();
  const nulls = new Map();
  const enums = new Map();
  const unknown = new Set();
  const keys = new Map();     // "table(key)" -> Map(value -> count)
  let rows = 0;

  const bump = (map, key, init) => {
    const found = map.get(key) || init();
    map.set(key, found);
    return found;
  };

  for (const ins of inserts) {
    const table = tables.get(ins.table);
    if (!table) { unknown.add(ins.table); continue; }
    for (const row of ins.rows) {
      rows += 1;
      ins.columns.forEach((column, i) => {
        const def = table.columns.get(column);
        const value = row[i];
        if (!def) { unknown.add(`${ins.table}.${column}`); return; }
        const id = `${ins.table}.${column}`;
        if (value === null || value === undefined) {
          if (!def.nullable) bump(nulls, id, () => ({ table: ins.table, column, count: 0 })).count += 1;
          return;
        }
        const text = typeof value === 'string' ? value : String(value);
        if (def.width && typeof value === 'string' && text.length > def.width) {
          const f = bump(width, id, () => ({ table: ins.table, column, declared: def.width, worst: 0, rows: 0, sample: '' }));
          f.rows += 1;
          if (text.length > f.worst) { f.worst = text.length; f.sample = text.slice(0, 80); }
        }
        if (def.kind === 'enum' && !def.values.includes(text)) {
          const f = bump(enums, id, () => ({ table: ins.table, column, allowed: def.values, seen: new Map() }));
          f.seen.set(text, (f.seen.get(text) || 0) + 1);
        }
      });
      for (const cols of table.unique) {
        if (cols.some((c) => !ins.columns.includes(c))) continue;
        const values = cols.map((c) => {
          const v = row[ins.columns.indexOf(c)];
          return v === null || v === undefined ? null : String(v);
        });
        if (values.some((v) => v === null)) continue;
        const id = `${ins.table}(${cols.join(', ')})`;
        const seen = bump(keys, id, () => new Map());
        const key = values.join('\u0000');
        seen.set(key, (seen.get(key) || 0) + 1);
      }
    }
  }

  const duplicates = [];
  for (const [id, seen] of keys) {
    const clashing = [...seen.entries()].filter(([, n]) => n > 1);
    if (!clashing.length) continue;
    const [table, cols] = [id.slice(0, id.indexOf('(')), id.slice(id.indexOf('(') + 1, -1)];
    duplicates.push({ table, columns: cols, values: clashing.length, rows: clashing.reduce((n, [, c]) => n + c, 0), sample: clashing[0][0].replace(/\u0000/g, ' | ') });
  }

  return {
    rows,
    tables: new Set(inserts.map((i) => i.table)).size,
    width: [...width.values()].sort((a, b) => b.rows - a.rows),
    nulls: [...nulls.values()].sort((a, b) => b.count - a.count),
    duplicates: duplicates.sort((a, b) => b.rows - a.rows),
    enums: [...enums.values()].map((f) => ({ ...f, seen: [...f.seen.entries()].map(([value, n]) => ({ value, rows: n })) })),
    unknown: [...unknown],
  };
}

/* ------------------------------------------------------------------ the gate on the recording */

/**
 * Whether the recording can be held to the schema at all.
 *
 * THE FILE IS WRITTEN BY AN EXIT HANDLER, SO IT IS THERE EVEN WHEN THE SEED DIED. That handler runs
 * on process.exit and on an uncaught error alike, so a seed that could not load a module, or threw
 * on its first line, still leaves {inserts: []} behind. Reading that as a tree with nothing wrong is
 * how this check went green on 22 December while printing a MODULE_NOT_FOUND stack above its own
 * "the tree fits": the only thing it had checked was the absence of rows. A tree is checked when the
 * seed built it, so an empty recording and a non-zero exit are failures here. The gate is on rows
 * built, not on inserts.length: an insert with no rows checks nothing either.
 *
 * It is a function rather than a branch in main() so that both failures can be asserted without
 * running a broken seed: a gate nobody can test is the shape of gate that goes quiet.
 *
 * @param {{status: number|null, signal?: string|null}} run the seed's own exit
 * @param {{rows?: unknown[]}[]} inserts what the recorder saw
 * @returns {{built: number, lines: string[]}|null} null when there are rows to check and the seed
 *   exited cleanly, otherwise the number it recorded and the lines that say so
 */
function recordingProblem(run, inserts) {
  const built = inserts.reduce((n, ins) => n + (Array.isArray(ins.rows) ? ins.rows.length : 0), 0);
  const failed = run.status !== 0;
  if (!failed && built > 0) return null;
  const how = failed
    ? `exited with ${run.status}${run.signal ? ` (${run.signal})` : ''}`
    : 'exited cleanly';
  return {
    built,
    lines: [
      `[seed-fit] the seed ${how} and recorded ${built} row(s), so there is nothing to hold to the schema.`,
      '[seed-fit] a tree checked on no rows is not a checked tree: this is a failure, not a pass.',
    ],
  };
}

/* ------------------------------------------------------------------ entry */

function main() {
  const outFile = process.env[RECORD_ENV];
  if (outFile) { recordSeed(outFile); return; }

  const json = process.argv.includes('--json');
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-seed-fit-')), 'inserts.json');
  const run = spawnSync(process.execPath, [__filename], {
    cwd: ROOT,
    env: { ...process.env, [RECORD_ENV]: tmp },
    // a person watching sees the seed's own output; --json keeps it to quote in the failure
    stdio: json ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  const seedSaid = json ? `${run.stdout || ''}${run.stderr || ''}`.trim() : '';
  if (!fs.existsSync(tmp)) {
    console.error('[seed-fit] the seed did not get far enough to build a row, so nothing was checked.');
    console.error(`[seed-fit] it exited with ${run.status}${run.signal ? ' (' + run.signal + ')' : ''}; the lines above are its own.`);
    if (seedSaid) console.error(seedSaid.split('\n').slice(-12).join('\n'));
    process.exit(1);
  }
  const { inserts } = JSON.parse(fs.readFileSync(tmp, 'utf8'));
  fs.rmSync(path.dirname(tmp), { recursive: true, force: true });

  const gate = recordingProblem(run, inserts);
  if (gate) {
    for (const line of gate.lines) console.error(line);
    if (seedSaid) console.error(seedSaid.split('\n').slice(-12).join('\n'));
    else console.error('[seed-fit] the seed\'s own output is above; run node backend/seed/seed.js for it again.');
    process.exit(1);
  }

  const found = inspect(inserts, readSchema());
  const problems = found.width.length + found.nulls.length + found.duplicates.length + found.enums.length;

  if (json) {
    console.log(JSON.stringify({ ...found, problems }, null, 2));
    process.exit(problems ? 1 : 0);
  }

  console.log(`[seed-fit] recorded ${found.rows} row(s) the seed builds, across ${found.tables} table(s)`);
  if (found.unknown.length) console.log(`[seed-fit] not in the schema, so not checked: ${found.unknown.slice(0, 8).join(', ')}${found.unknown.length > 8 ? ' ...' : ''}`);
  if (!problems) {
    console.log('[seed-fit] the tree fits: no width, null, unique or enum disagreement.');
    return;
  }
  console.log(`[seed-fit] ${problems} disagreement(s) between the tree and the schema:`);
  for (const f of found.width) console.log(`  WIDTH  ${f.table}.${f.column}  ${f.worst} > ${f.declared}  ${f.rows} row(s)  e.g. ${JSON.stringify(f.sample)}`);
  for (const f of found.nulls) console.log(`  NULL   ${f.table}.${f.column}  ${f.count} row(s) with no value in a NOT NULL column`);
  for (const f of found.duplicates) console.log(`  UNIQUE ${f.table}(${f.columns})  ${f.values} value(s) on more than one row, ${f.rows} row(s)  e.g. ${JSON.stringify(f.sample)}`);
  for (const f of found.enums) console.log(`  ENUM   ${f.table}.${f.column}  ${f.seen.map((s) => `${JSON.stringify(s.value)} x${s.rows}`).join(', ')}  allowed ${f.allowed.join('/')}`);
  process.exit(1);
}

if (require.main === module) main();

module.exports = { inspect, readSchema, parseType, recordingProblem };
