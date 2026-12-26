/* A board that answers with postings and contributes none says so on its own line.
 *
 * Every counter the jobs ingest keeps is either run-wide or about what a board offered; none of them
 * says "this board answered and put nothing in the file". Mirabaud on 23 December: 8 returned, 0 in
 * the file, 0 dropped, 0 truncated, and nothing in the run's output named it. This holds the line
 * that names it, and holds it to staying quiet about the two cases that are not a hole.
 */
const test = require('node:test');
const assert = require('node:assert');
const { boardsThatContributedNothing } = require('../../scripts/ingestion/ats-jobs-ingestion');

test('a board that answered and contributed nothing is named', () => {
  const stats = [{ source: 'smartrecruiters', company: 'Mirabaud', returned: 8, state: 'ok' }];
  const silent = boardsThatContributedNothing([], stats);
  assert.strictEqual(silent.length, 1);
  assert.strictEqual(silent[0].company, 'Mirabaud');
  assert.strictEqual(silent[0].returned, 8);
});

test('a board that contributed rows is not named', () => {
  const stats = [{ source: 'smartrecruiters', company: 'AECOM', returned: 127, state: 'ok' }];
  const rows = [{ source: 'smartrecruiters', company: 'AECOM', title: 'a', apply_url: 'u' }];
  assert.deepStrictEqual(boardsThatContributedNothing(rows, stats), []);
});

test('a quiet board is not named - an empty answer is a different fact', () => {
  const stats = [{ source: 'smartrecruiters', company: 'Quiet', returned: 0, state: 'empty' }];
  assert.deepStrictEqual(boardsThatContributedNothing([], stats), []);
});

test('the line is printed in the run, next to the totals', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ingestion', 'ats-jobs-ingestion.js'), 'utf-8');
  assert.match(source, /answered with \$\{board\.returned\} posting\(s\) and contributed none/);
  assert.match(source, /board\(s\) answered with postings and contributed none/);
});
