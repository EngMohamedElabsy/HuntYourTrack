/* The public profile link has to show the achievements the account actually holds.
 *
 * The read on GET /profiles/:id asked student_achievements for `user_id`, a column that table has
 * never had - it is account_id, as 039_student_achievements.sql declares and as every other
 * reader in the tree already used. The query threw on every published profile and the
 * `.catch(() => [])` behind it turned the throw into an empty list, so the link a company opens
 * answered 200 and showed nothing, with no log line to say a query had failed.
 *
 * These tests are structural on purpose: the failure was invisible at runtime, so the thing worth
 * pinning is the shape of the code that produced it - the column it reads and the catch that hid
 * the error. A database-backed test would be better still, and the run record for this fix says
 * which parts of it could be exercised in this environment.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ROUTE = path.join(ROOT, 'backend', 'routes', 'profiles.api.routes.js');
const source = fs.readFileSync(ROUTE, 'utf8');

test('the public profile read asks for the column the table has', () => {
  /* The statement spans lines: the FROM and the WHERE that names the column are not on the same
     one, which is exactly how the wrong column survived review. So the window is the text after
     the table name, not a single line. */
  const at = source.search(/FROM student_achievements/i);
  assert.ok(at >= 0, 'the public profile route no longer reads achievements at all');
  const statement = source.slice(at, at + 240);
  assert.ok(!/user_id/i.test(statement), 'the public read asks for user_id, which student_achievements does not have: ' + statement.split('\n')[1]);
  assert.ok(/account_id\s*=\s*\?/i.test(statement), 'the public read no longer filters by account_id');
});

test('a failed achievement read is logged, not turned into an empty list', () => {
  assert.ok(!/\.catch\(\s*\(\s*\)\s*=>\s*\[\s*\]\s*\)/.test(source),
    'the public read still swallows its error with .catch(() => [])');
  assert.ok(/catch \(err\)/.test(source) && /console\.error/.test(source),
    'the public read has no catch that logs: a failure would still read as "this student has none"');
});

test('no database read in the backend turns its error into an empty list', () => {
  /* The rule the two swallowed-error defects of 2026-12-13 produced: a query whose failure is
     written as an empty array cannot be told apart from a query that found nothing. */
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) {
        const text = fs.readFileSync(full, 'utf8');
        const lines = text.split('\n');
        lines.forEach((line, i) => {
          if (!/\.catch\(\s*(\(\s*\)\s*=>\s*\[\s*\]|function\s*\(\s*\)\s*\{\s*return\s*\[\s*\]\s*;?\s*\})/.test(line)) return;
          /* the call it hangs off may be on this line or just above it */
          const window = [lines[i - 2] || '', lines[i - 1] || '', line].join('\n');
          if (/\b(queryAll|query|one)\s*\(/.test(window)) {
            offenders.push(path.relative(ROOT, full) + ':' + (i + 1) + '  ' + line.trim().slice(0, 100));
          }
        });
      }
    }
  };
  walk(path.join(ROOT, 'backend'));
  assert.deepStrictEqual(offenders, [], 'a database read swallows its error here:\n' + offenders.join('\n'));
});
