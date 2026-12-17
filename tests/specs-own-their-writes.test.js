'use strict';
/**
 * A spec that writes to a shared demo account must not also expect a count of that account's rows.
 *
 * WHY THIS EXISTS. tests/lite-on-path.spec.ts signed in as the shared demo student, pressed a
 * favourite and polled `GET /saves` until the list grew by one. Two projects run at once on a shard
 * (mobile and desktop), so the test had a twin pressing the same course's button on the same
 * account at the same moment, and each computed its expectation from a count the other could
 * change. It failed three times - "expected 2, received 0" - on three different trees, and went
 * green the first time it registered its own account instead. Nothing was wrong with the save
 * route; the test was racing itself.
 *
 * That is a trap any lane can fall into: the demo accounts are the cheapest way to sign in, and a
 * count is the most natural assertion about a list. So it is a rule now rather than a lesson.
 *
 * WHAT IT LOOKS FOR, per test block, and both have to hold:
 *   1. a demo address (student@, employer@, provider@ or admin@huntyourtrack.local) - the shared
 *      accounts the build seeds;
 *   2. an assertion about a number of rows: `expect.poll(... .length)`, a `.length` compared with
 *      toBe, or a `before ± 1` / `after ± 1` expectation.
 *
 * WHY THE RULE IS ABOUT THE COUNT AND NOT ABOUT THE WRITE. The failing test wrote through a click on
 * a favourite button, which no source scan can tell from a read; a rule that required a visible
 * request.post would have missed the very failure it was written for, and I checked that - the
 * first version of this file did miss it. So the rule is the count: a number of rows on a shared
 * account is the thing that races, however the write got there.
 *
 * WHAT IT DELIBERATELY DOES NOT DO. It does not flag a demo account used only to read and look:
 * signing in as the demo student to open a page is fine and cheap, and a guard that fired on that
 * would be suppressed within a week. It ignores `.split(...).length`, which is a string being cut
 * up rather than a collection being counted.
 *
 * A block listed in KNOWN with a reason is debt, not a pass: the entry has to keep existing, and
 * the reason has to say what makes it different.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SPEC_DIR = path.join(ROOT, 'tests');

const DEMO_ACCOUNT = /(student|employer|provider|admin)@huntyourtrack\.local/;
const ROW_COUNT = /expect\.poll\([\s\S]{0,240}?\.length|(before|after)\s*[-+]\s*1|\.length\)\s*\.toBe/;

/* Blocks that match and are knowingly left alone. Each needs a reason that says what makes it
   different, because "it was already failing" is how a guard becomes noise. */
const KNOWN = {
  'employer-group-message-cohort.spec.ts :: an employer course with a real cohort: named before the send, one thread each':
    'it writes as the demo employer (publishes a course, sends to a cohort it creates per run) and counts the threads that send made, so the count is over rows the run itself named rather than over the account\'s whole list; still the same trap, and it wants its own account the next time someone touches it',
  'course-skills.spec.ts :: the card back, switch open: skills blue, the earned one green with a tick':
    'it signs in as the demo student, verifies a course on that account and counts chips on one card; the count is of the card\'s own chips, not of a list the account holds, so nothing another worker does changes it - but the verification it writes is shared state, and that is worth its own account too',
};

function specFiles(dir = SPEC_DIR, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'test-results') continue;
      specFiles(full, found);
    } else if (entry.name.endsWith('.spec.ts')) {
      found.push(path.relative(ROOT, full).split(path.sep).join('/'));
    }
  }
  return found.sort();
}

/* Each test block with the line it starts on, so the failure names a place to look. */
function blocksOf(file) {
  const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const lines = text.split('\n');
  const starts = [];
  lines.forEach((line, i) => { if (/^\s*test\s*\(/.test(line)) starts.push(i); });
  return starts.map((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : lines.length;
    const body = lines.slice(start, end).join('\n');
    const title = (body.match(/test\s*\(\s*['"`]([^'"`]{0,120})/) || [])[1] || '(untitled)';
    return { line: start + 1, title, body };
  });
}

function offenders() {
  const found = [];
  for (const file of specFiles()) {
    for (const block of blocksOf(file)) {
      if (!DEMO_ACCOUNT.test(block.body)) continue;
      /* A JWT cut into parts is not a collection being counted. */
      const counted = block.body.replace(/split\([^)]*\)\.length/g, '');
      if (!ROW_COUNT.test(counted)) continue;
      found.push({ file, line: block.line, title: block.title, key: `${path.basename(file)} :: ${block.title}` });
    }
  }
  return found;
}

test('no spec expects a number of rows on a shared demo account', () => {
  const found = offenders();
  const unexplained = found.filter((hit) => !KNOWN[hit.key]);
  assert.deepEqual(unexplained.map((hit) => `${hit.file}:${hit.line} :: ${hit.title}`), [],
    'a spec that signs in as a shared demo account and then expects a number of rows on it is racing '
    + 'any other project on the same shard, because both write to the one account. Register an account for the test instead '
    + '(tests/lite-on-path.spec.ts freshStudent() is one shape of it), or, if the count really is '
    + 'over rows this run named itself, add the block to KNOWN in this file with the reason.');
});

test('every block listed as known is still there, and still matches the rule', () => {
  const found = new Set(offenders().map((hit) => hit.key));
  const stale = Object.keys(KNOWN).filter((key) => !found.has(key));
  assert.deepEqual(stale, [],
    'a KNOWN entry that no longer matches the rule is a reason nobody can check; delete it');
});

test('the demo accounts this rule names are the ones the build seeds', () => {
  const source = fs.readFileSync(path.join(ROOT, 'backend', 'seed', 'demo-accounts.js'), 'utf8');
  for (const address of ['student@huntyourtrack.local', 'employer@huntyourtrack.local', 'provider@huntyourtrack.local']) {
    assert.ok(source.includes(address), `the seed no longer creates ${address}, so the rule is stale`);
  }
});
