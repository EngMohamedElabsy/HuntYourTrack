/* The browser suite's step summary.
 *
 * What this holds, and why each one is here:
 *   - a failure is named in the summary, with its counts, from a log that has the failure block;
 *   - the summary stays small when the log is large: on run 48999434399 the block sat 21,000 lines
 *     above the end of the log, the old step printed to the end of the file, and the 1,094 KB result
 *     was refused by GitHub's 1,024 KB limit, so the failure was never named;
 *   - a non-zero exit with 0 failed is called what it is instead of being read as a test failure;
 *   - a log that never got as far as reporting tests says so;
 *   - the same parser reads the artifact's plain text and the timestamped log a person downloads.
 */
const test = require('node:test');
const assert = require('node:assert');

const { parse, render } = require('../../scripts/ci/playwright-summary.js');

const OPTS = { maxBlocks: 5, maxChars: 20000 };

const BLOCK = [
  '  1) [mobile] › tests/student-recommendations.spec.ts:142:5 › a card in another language never outranks an equal-fit card the reader can read ',
  '',
  '    Error: expect(received).toBe(expected) // Object.is equality',
  '',
  '    Expected: 1',
  '    Received: 2',
  '',
  '      140 |   const order = await page.evaluate(() => window.HYT_RECS.order());',
  '      141 |',
  '    > 142 |   expect(order[0].id).toBe(\'course-1\');',
  '          |                       ^',
  '',
];

const TALLY = [
  '  1 failed',
  '    [mobile] › tests/student-recommendations.spec.ts:142:5 › a card in another language never outranks an equal-fit card the reader can read ',
  '  33 skipped',
  '  334 passed (6.5m)',
  '',
];

function logWith(bodyLines, tally) {
  return ['Running 368 tests using 2 workers', '', ...bodyLines, ...(tally || TALLY)].join('\n');
}

test('the counts and the failing test are both in the summary', () => {
  const out = render(parse(logWith(BLOCK)), OPTS);
  assert.match(out, /## Playwright: 334 passed, 1 failed, 33 skipped/);
  assert.match(out, /### 1\) \[mobile\] › tests\/student-recommendations\.spec\.ts:142:5/);
  assert.match(out, /Expected: 1/);
  assert.doesNotMatch(out, /more failure block/, 'one block is not a capped list');
});

test('a 21,000-line log after the failure does not grow the summary past the limit', () => {
  const filler = [];
  for (let i = 0; i < 21000; i += 1) filler.push('[WebServer] 127.0.0.1 - - "GET /css/style.css HTTP/1.1" 200 -');
  const out = render(parse(logWith(BLOCK.concat(filler))), OPTS);
  assert.ok(out.length < 25000, 'summary was ' + out.length + ' characters');
  assert.ok(out.length < 1024 * 1024, 'summary must stay under the step-summary limit');
  assert.match(out, /student-recommendations\.spec\.ts:142:5/);
  assert.doesNotMatch(out, /\[WebServer\]/, 'the block ends where the reporter went back to its progress line');
});

test('one block longer than the character budget is cut and says so', () => {
  const long = BLOCK.slice();
  for (let i = 0; i < 400; i += 1) long.push('    ' + i + ' | a line of the call log that the reader does not need all of');
  long.push('');
  long.push('[190/368] [desktop] › tests/card-surface.spec.ts:133:5 › a click on the card title opens that card');
  const out = render(parse(logWith(long)), OPTS);
  assert.match(out, /more line\(s\) of this block are in the artifact/);
  assert.ok(out.length < 25000, 'summary was ' + out.length + ' characters');
});

test('more blocks than the cap are counted, not silently dropped', () => {
  const many = [];
  for (let i = 1; i <= 8; i += 1) {
    many.push('  ' + i + ') [desktop] › tests/example.spec.ts:' + i + ':1 › example ' + i);
    many.push('');
    many.push('    Error: expect(received).toBe(expected)');
    many.push('');
  }
  const tally = ['  8 failed', '  300 passed (6.5m)', ''];
  const out = render(parse(logWith(many, tally)), OPTS);
  assert.match(out, /## Playwright: 300 passed, 8 failed, 0 skipped/);
  assert.match(out, /3 more failure block\(s\) are in the artifact/);
});

test('a non-zero exit with no failed test is named as that, not as a failure', () => {
  const out = render(parse(logWith([], ['  0 failed', '  334 passed (6.5m)', ''])), { ...OPTS, outcome: 'failure' });
  assert.match(out, /## Playwright: 334 passed, 0 failed, 0 skipped/);
  assert.match(out, /reported 0 failed tests and the suite step still exited failure/);
});

test('a green run is not told it failed', () => {
  const out = render(parse(logWith([], ['  334 passed (6.5m)', ''])), { ...OPTS, outcome: 'success' });
  assert.match(out, /## Playwright: 334 passed, 0 failed, 0 skipped/);
  assert.doesNotMatch(out, /still exited/);
});

test('a log that never reported tests says so instead of showing an empty tally', () => {
  const out = render(parse('Error: ENOENT: no such file or directory, open \'frontend/index.html\''), { ...OPTS, outcome: 'failure' });
  assert.match(out, /did not get as far as reporting tests/);
});

test('the timestamped log a person downloads parses the same as the artifact', () => {
  const stamped = logWith(BLOCK)
    .split('\n')
    .map((line) => '2026-12-12T16:53:32.4113220Z ' + line)
    .join('\n');
  const plain = render(parse(logWith(BLOCK)), OPTS);
  const fromStamped = render(parse(stamped), OPTS);
  assert.strictEqual(fromStamped, plain);
});
