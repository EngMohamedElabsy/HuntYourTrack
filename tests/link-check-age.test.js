/* The link check carries its date, and a reader refuses it when the date is too old.
 *
 * database/checks/coursera-linkcheck-2026-12-08.csv was read by two callers that named it by its date
 * in a constant, so on 23 December a run enforced what 4,224 urls answered on the 8th and reported
 * "no dead links" about the wrong day. The rule is in scripts/lib/link-check.js; this holds it to the
 * boundary and to the two shapes that must never read as evidence: a file past its age, and a file
 * whose run did not finish.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { readLinkCheck, MAX_AGE_DAYS } = require('../scripts/lib/link-check');

const HEADER = 'enrollment_url,title,provider,http_code,redirects,final_url,seconds\n';
const TODAY = new Date('2026-12-23T10:00:00Z');

function dayMinus(days) {
  return new Date(TODAY.getTime() - days * 86400000).toISOString().slice(0, 10);
}

function makeDir(rows, { complete = true, dated = dayMinus(0), rowsInRecord = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linkcheck-'));
  const name = `coursera-linkcheck-${dated}.csv`;
  fs.writeFileSync(path.join(dir, name), HEADER + rows.join('\n') + (rows.length ? '\n' : ''), 'utf-8');
  if (complete) {
    fs.writeFileSync(path.join(dir, `${name}.complete.json`),
      JSON.stringify({ day: dated, rows: rowsInRecord === null ? rows.length : rowsInRecord }), 'utf-8');
  }
  return dir;
}

const GOOD = [
  'https://www.coursera.org/learn/live-one,"A, title with a comma",IBM,200,0,https://www.coursera.org/learn/live-one,0.5',
  'https://www.coursera.org/learn/gone-one,Gone One,IBM,404,0,https://www.coursera.org/learn/gone-one,0.4',
  'https://www.coursera.org/learn/moved-one,Moved One,IBM,200,1,https://www.coursera.org/projects/moved-one,0.6',
];

test('a file inside the age rule is read, and its dead and project sets are the evidence', () => {
  const result = readLinkCheck({ dir: makeDir(GOOD), today: TODAY });
  assert.strictEqual(result.state, 'ok');
  assert.strictEqual(result.ageDays, 0);
  assert.ok(result.dead.has('https://www.coursera.org/learn/gone-one'), 'the 404 is dead');
  assert.ok(result.projects.has('https://www.coursera.org/learn/moved-one'), 'the redirect target makes it a project');
  assert.ok(!result.dead.has('https://www.coursera.org/learn/live-one'));
});

test('the boundary is the rule: seven days old is evidence, eight is refused', () => {
  assert.strictEqual(MAX_AGE_DAYS, 7, 'main set the age at seven days');
  const seven = readLinkCheck({ dir: makeDir(GOOD, { dated: dayMinus(7) }), today: TODAY });
  assert.strictEqual(seven.state, 'ok', 'seven days is inside the rule');
  assert.strictEqual(seven.ageDays, 7);

  const eight = readLinkCheck({ dir: makeDir(GOOD, { dated: dayMinus(8) }), today: TODAY });
  assert.strictEqual(eight.state, 'stale', 'eight days is outside it');
  assert.strictEqual(eight.ageDays, 8);
  assert.match(eight.message, /COURSE-LINKCHECK-STALE/);
  assert.match(eight.message, /8 day\(s\) old/);
  assert.match(eight.message, new RegExp(dayMinus(8)), 'the message names the date the file carries');
  assert.match(eight.message, /scripts\/ci\/coursera-linkcheck\.js/, 'and what to run');
  assert.strictEqual(eight.dead.size, 0, 'a refused file contributes no evidence');
  assert.strictEqual(eight.projects.size, 0);
});

test('the newest dated file wins over an older one, and both are read by their name', () => {
  const dir = makeDir(GOOD, { dated: dayMinus(0) });
  const older = makeDir(GOOD, { dated: dayMinus(20) });
  fs.copyFileSync(path.join(older, `coursera-linkcheck-${dayMinus(20)}.csv`),
    path.join(dir, `coursera-linkcheck-${dayMinus(20)}.csv`));
  const result = readLinkCheck({ dir, today: TODAY });
  assert.strictEqual(result.state, 'ok', 'the fresh file is the one read');
  assert.strictEqual(result.dated, dayMinus(0));
});

test('a file whose run did not finish is refused, whatever its age', () => {
  const partial = readLinkCheck({ dir: makeDir(GOOD, { complete: false }), today: TODAY });
  assert.strictEqual(partial.state, 'partial');
  assert.match(partial.message, /COURSE-LINKCHECK-PARTIAL/);
  assert.match(partial.message, /did not finish/);
  assert.strictEqual(partial.dead.size, 0);

  const short = readLinkCheck({ dir: makeDir(GOOD, { rowsInRecord: 99 }), today: TODAY });
  assert.strictEqual(short.state, 'partial', 'a record that disagrees with the row count is not a finish');
});

test('no file at all says so instead of passing', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'linkcheck-empty-'));
  const result = readLinkCheck({ dir: empty, today: TODAY });
  assert.strictEqual(result.state, 'missing');
  assert.match(result.message, /COURSE-LINKCHECK-MISSING/);
});
