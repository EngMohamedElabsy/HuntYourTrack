'use strict';
/**
 * The public profile reads achievements from the column the table has.
 *
 * student_achievements keys on account_id (student/039_student_achievements.sql), and the read on
 * the public profile page is wrapped in .catch(() => []): a wrong column name there does not fail,
 * it answers 200 with an empty list. A visitor sees a student with no certificates and nothing
 * anywhere says why. The route only runs against MySQL, which the default suite has no access to,
 * so what is asserted here is the statement and the migration it has to match.
 *
 *   node --test tests/profile-achievements-account.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MIGRATION = path.join(ROOT, 'database', 'sql', 'student', '039_student_achievements.sql');

function backendFiles(dir = path.join(ROOT, 'backend'), out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) backendFiles(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

test('the migration keys student_achievements on account_id', () => {
  const sql = fs.readFileSync(MIGRATION, 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS student_achievements/, 'the table is created by this file');
  assert.match(sql, /\baccount_id\b/, 'the owner column is account_id');
  assert.doesNotMatch(sql, /^\s*`?user_id`?\s/im, 'there is no user_id column to select on');
});

test('no query against student_achievements filters on user_id', () => {
  const offenders = [];
  for (const file of backendFiles()) {
    const src = fs.readFileSync(file, 'utf8');
    if (!src.includes('student_achievements')) continue;
    // Comments are dropped first: the note that explains this rule names both columns.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    /* The statement is a string literal and may span lines, so it is the literal that is read,
       not the line: the bug this guards was `FROM student_achievements` on one line and
       `WHERE user_id = ?` on the next. */
    const literal = /(['"`])(?:\\.|(?!\1)[^\\])*\1/g;
    let match;
    while ((match = literal.exec(code)) !== null) {
      const text = match[0];
      if (!text.includes('student_achievements')) continue;
      if (/user_id/.test(text)) {
        const line = code.slice(0, match.index).split('\n').length;
        offenders.push(`${path.relative(ROOT, file)}:${line}`);
      }
    }
  }
  assert.deepEqual(offenders, [], 'these read student_achievements by a column the table does not have');
});
