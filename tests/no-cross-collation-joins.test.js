'use strict';
/**
 * Two shapes that must not come back into backend/.
 *
 * 1. A uuid `user_id` compared to a numeric account id. Four tables store the
 *    account's uuid string there (student_profiles, sessions, opportunity_applications,
 *    student_course_enrollments) while accounts.id is a bigint. MySQL compares a string
 *    to a number as numbers, so the uuid becomes 0 and the join matches nothing at all:
 *    no error, just an empty page that looks like an empty account. The column that
 *    holds the account id is `account_id`, and all four tables have it.
 *
 * 2. Two string columns compared across the collation boundary. This schema is split:
 *    ten tables are utf8mb4_unicode_ci because their CREATE TABLE pins that collation,
 *    the rest take utf8mb4's default utf8mb4_0900_ai_ci because they pin only the
 *    charset. Comparing one side to the other raises ER_CANT_AGGREGATE_2COLLATIONS.
 *    The collations here are read from database/mysql, not hard-coded, so this test
 *    follows the schema files instead of drifting away from them.
 *
 * This proves neither query correct nor the shape of any result. It only proves the
 * two comparison shapes that fail, loudly in one case and silently in the other, are
 * not in the tree. An unqualified comparison (`ON user_id = account_id`) cannot be
 * resolved without a query planner, so it is out of scope here and would have to be
 * caught in review.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BACKEND = path.join(ROOT, 'backend');
const SCHEMA_DIR = path.join(ROOT, 'database', 'mysql');

/* The four tables whose `user_id` holds the account's uuid string, not its numeric id. */
const UUID_USER_ID_TABLES = [
  'student_profiles',
  'sessions',
  'opportunity_applications',
  'student_course_enrollments',
];

/* Tables whose `id` (and `account_id`) is the numeric account key. */
const ACCOUNT_TABLES = ['accounts', 'app_users', 'users'];

const STRING_TYPES = /^(varchar|char|tinytext|text|mediumtext|longtext|enum|set)\b/i;
const NOT_A_TABLE = new Set([
  'select', 'from', 'where', 'set', 'on', 'values', 'as', 'and', 'or', 'group', 'order',
  'limit', 'left', 'right', 'inner', 'outer', 'join', 'cross', 'using', 'union', 'into',
  'update', 'insert', 'delete', 'distinct', 'dual', 'if', 'exists', 'not', 'case', 'when',
]);

/**
 * The collation of every string column in the schema, read from the CREATE TABLE
 * statements that build it. A table that names a charset but no collation takes that
 * charset's default, which on MySQL 8 is utf8mb4_0900_ai_ci.
 */
function readSchemaCollations() {
  const tables = new Map();
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.sql')) files.push(full);
    }
  };
  walk(SCHEMA_DIR);

  for (const file of files) {
    const sql = fs.readFileSync(file, 'utf8');
    const create = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(\w+)`?\s*\(([\s\S]*?)\)\s*ENGINE=([^;]*);/gi;
    let match;
    while ((match = create.exec(sql))) {
      const [, table, body, tail] = match;
      const explicit = /COLLATE=(\w+)/i.exec(tail);
      const tableCollation = explicit ? explicit[1] : 'utf8mb4_0900_ai_ci';
      const columns = new Map();
      for (const rawLine of body.split('\n')) {
        const line = rawLine.trim();
        if (!line || /^(PRIMARY|UNIQUE|KEY|INDEX|CONSTRAINT|FOREIGN|FULLTEXT|SPATIAL|CHECK)\b/i.test(line)) continue;
        const column = /^`?(\w+)`?\s+([A-Za-z]+)/.exec(line);
        if (!column) continue;
        const [, name, type] = column;
        if (!STRING_TYPES.test(type)) continue;
        const own = /COLLATE\s+(\w+)/i.exec(line);
        columns.set(name, own ? own[1] : tableCollation);
      }
      tables.set(table, { collation: tableCollation, columns, file });
    }
  }
  return tables;
}

/** Every SQL string literal in a file, with the line it starts on. */
function sqlLiterals(source) {
  const found = [];
  let quote = null;
  let start = 0;
  let line = 1;
  let startLine = 1;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === quote) {
        const text = source.slice(start, i);
        if (/\b(SELECT|INSERT|UPDATE|DELETE)\b/i.test(text)) found.push({ text, line: startLine });
        quote = null;
      } else if (ch === '\n') line += 1;
      continue;
    }
    if (ch === '\n') { line += 1; continue; }
    if (ch === '/' && source[i + 1] === '/') { while (i < source.length && source[i] !== '\n') i += 1; line += 1; continue; }
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) { if (source[i] === '\n') line += 1; i += 1; }
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; start = i + 1; startLine = line; }
  }
  return found;
}

/** table or alias -> table name, for every table the statement names. */
function tablesIn(sql) {
  const aliases = new Map();
  const re = /\b(FROM|JOIN|UPDATE|INTO)\s+`?(\w+)`?(?:\s+(?:AS\s+)?`?(\w+)`?)?/gi;
  let m;
  while ((m = re.exec(sql))) {
    const table = m[2];
    if (NOT_A_TABLE.has(table.toLowerCase())) continue;
    aliases.set(table, table);
    const alias = m[3];
    if (alias && !NOT_A_TABLE.has(alias.toLowerCase())) aliases.set(alias, table);
  }
  return aliases;
}

/** `a.col = b.col` comparisons, with the sides that carry an explicit COLLATE marked. */
function comparisons(sql) {
  const cast = new Set();
  const castRe = /(\w+)\.(\w+)\s+COLLATE\s+\w+/gi;
  let m;
  while ((m = castRe.exec(sql))) cast.add(`${m[1]}.${m[2]}`.toLowerCase());

  const pairs = [];
  const pairRe = /(\w+)\.(\w+)\s*=\s*(\w+)\.(\w+)/g;
  while ((m = pairRe.exec(sql))) {
    pairs.push({
      left: { alias: m[1], column: m[2] },
      right: { alias: m[3], column: m[4] },
      cast: cast.has(`${m[1]}.${m[2]}`.toLowerCase()) || cast.has(`${m[3]}.${m[4]}`.toLowerCase()),
    });
  }
  return pairs;
}

/** Violations of the two rules in one statement. */
function violationsIn(text, line, file, collations) {
  const aliases = tablesIn(text);
  const found = [];
  for (const pair of comparisons(text)) {
    const leftTable = aliases.get(pair.left.alias);
    const rightTable = aliases.get(pair.right.alias);
    if (!leftTable || !rightTable) continue;
    const sides = [
      { table: leftTable, column: pair.left.column, alias: pair.left.alias },
      { table: rightTable, column: pair.right.column, alias: pair.right.alias },
    ];

    /* 1. uuid user_id against a numeric account id */
    for (const [i, side] of sides.entries()) {
      const other = sides[1 - i];
      if (!UUID_USER_ID_TABLES.includes(side.table) || side.column !== 'user_id') continue;
      if (other.column !== 'id' && other.column !== 'account_id') continue;
      const numericAccount = ACCOUNT_TABLES.includes(other.table);
      if (!numericAccount) continue;
      found.push({
        file, line, rule: 'uuid-user-id',
        message: `${side.alias}.user_id (${side.table}.user_id, a uuid string) is compared to ${other.alias}.${other.column} `
          + `(${other.table}.${other.column}, a numeric account id). MySQL compares string to number as numbers, so the `
          + `uuid becomes 0 and the join matches nothing without an error. Use ${side.table}.account_id.`,
      });
    }

    /* 2. two string columns across the collation boundary */
    const left = collations.get(leftTable);
    const right = collations.get(rightTable);
    if (!left || !right || pair.cast) continue;
    const leftCollation = left.columns.get(pair.left.column);
    const rightCollation = right.columns.get(pair.right.column);
    if (!leftCollation || !rightCollation) continue;
    if (leftCollation === rightCollation) continue;
    found.push({
      file, line, rule: 'collation',
      message: `${pair.left.alias}.${pair.left.column} (${leftCollation}) is compared to ${pair.right.alias}.${pair.right.column} `
        + `(${rightCollation}). MySQL raises ER_CANT_AGGREGATE_2COLLATIONS for this comparison; put an explicit COLLATE on `
        + `one side, or match the two reads in JavaScript.`,
    });
  }
  return found;
}

function scanTree(collations) {
  const violations = [];
  const stats = { files: 0, statements: 0, comparisons: 0 };
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!entry.name.endsWith('.js')) continue;
      stats.files += 1;
      const source = fs.readFileSync(full, 'utf8');
      for (const literal of sqlLiterals(source)) {
        stats.statements += 1;
        const aliases = tablesIn(literal.text);
        stats.comparisons += comparisons(literal.text).filter((p) => aliases.get(p.left.alias) && aliases.get(p.right.alias)).length;
        violations.push(...violationsIn(literal.text, literal.line, path.relative(ROOT, full), collations));
      }
    }
  };
  walk(BACKEND);
  return { violations, stats };
}

const collations = readSchemaCollations();

test('the collation map is read from the schema, not guessed', () => {
  assert.ok(collations.size > 30, `expected the schema files to describe the tables, found ${collations.size}`);
  assert.strictEqual(collations.get('completion_verifications').collation, 'utf8mb4_unicode_ci');
  assert.strictEqual(collations.get('completion_verifications').columns.get('course_id'), 'utf8mb4_unicode_ci');
  assert.strictEqual(collations.get('courses').collation, 'utf8mb4_0900_ai_ci');
  assert.strictEqual(collations.get('courses').columns.get('external_id'), 'utf8mb4_0900_ai_ci');
});

test('the detector sees the two failing shapes and leaves the working ones alone', () => {
  const cases = [
    {
      label: 'uuid user_id joined to a numeric account id',
      sql: 'SELECT 1 FROM student_profiles p JOIN app_users u ON u.id = p.user_id',
      rules: ['uuid-user-id'],
    },
    {
      label: 'uuid user_id joined the other way round',
      sql: 'SELECT 1 FROM sessions s JOIN accounts a ON a.id = s.user_id',
      rules: ['uuid-user-id'],
    },
    {
      label: 'two string columns across the collation boundary',
      sql: 'SELECT 1 FROM completion_verifications v JOIN courses c ON c.external_id = v.course_id',
      rules: ['collation'],
    },
    {
      label: 'the same comparison with an explicit COLLATE',
      sql: 'SELECT 1 FROM completion_verifications v JOIN courses c ON c.external_id = v.course_id COLLATE utf8mb4_unicode_ci',
      rules: [],
    },
    {
      label: 'the legacy uuid key joined to accounts.legacy_id, with its COLLATE',
      sql: 'SELECT 1 FROM student_profiles p JOIN accounts a ON a.legacy_id = p.user_id COLLATE utf8mb4_unicode_ci',
      rules: [],
    },
    {
      label: 'the account key the four tables actually carry',
      sql: 'SELECT 1 FROM student_profiles p JOIN app_users u ON u.id = p.account_id',
      rules: [],
    },
    {
      label: 'numeric keys throughout',
      sql: 'SELECT 1 FROM messages m JOIN app_users u ON u.id = m.sender_id',
      rules: [],
    },
  ];
  for (const item of cases) {
    const found = violationsIn(item.sql, 1, 'fixture', collations).map((v) => v.rule);
    assert.deepStrictEqual(found.sort(), item.rules.slice().sort(), item.label);
  }
});

test('no statement in backend/ has either shape', () => {
  const { violations, stats } = scanTree(collations);
  /* A guard that reads nothing finds nothing. These floors are here so the test cannot
     pass by failing to parse the tree it is supposed to be watching. */
  assert.ok(stats.statements > 40, `expected to read the SQL in backend/, only found ${stats.statements} statements`);
  assert.ok(stats.comparisons > 10, `expected to resolve the joins in backend/, only found ${stats.comparisons} column comparisons`);
  assert.deepStrictEqual(
    violations.map((v) => `${v.file}:${v.line} ${v.message}`),
    [],
    'a statement compares columns in a way that fails, loudly or silently'
  );
});

/* Exported so the scan can be run on demand while reviewing a change. */
module.exports = { readSchemaCollations, sqlLiterals, tablesIn, comparisons, violationsIn, scanTree, collations };
