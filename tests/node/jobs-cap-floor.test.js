/* The file cap may trim a board's tail; it may not delete an employer.
 *
 * A board whose hold target is 0 has every row counted as excess, so the cap that exists to keep the
 * file small can silently empty a small board. On 23 December one run dropped 186 live rows across 34
 * boards and named none of them. Every board that answered now keeps a floor through the cap, and the
 * floor cannot break the cap: it is capped at cap / boards and the run says when it was cut.
 */
const test = require('node:test');
const assert = require('node:assert');
const { holdTargetsWithFloor } = require('../../scripts/ingestion/ats-jobs-ingestion');

test('a board with no target is raised to the floor, so its rows survive the cap', () => {
  const targets = new Map([['greenhouse|Big', 500]]);
  const { targets: out, floor, raised } = holdTargetsWithFloor(targets, ['greenhouse|Big', 'smartrecruiters|Small'], 2500, 25);
  assert.strictEqual(floor, 25);
  assert.strictEqual(raised, 1);
  assert.strictEqual(out.get('smartrecruiters|Small'), 25, 'the small board keeps its own postings');
  assert.strictEqual(out.get('greenhouse|Big'), 500, 'and a board above the floor is untouched');
});

test('the floor cannot break the cap: it is cut, and the run can say so', () => {
  const keys = Array.from({ length: 200 }, (_, i) => `greenhouse|B${i}`);
  const { floor, cut } = holdTargetsWithFloor(new Map(), keys, 2500, 25);
  assert.strictEqual(floor, 12, '2500 / 200 is 12, so the floor is 12 and not 25');
  assert.strictEqual(cut, true, 'and the caller is told the floor was cut');
  assert.ok(floor * keys.length <= 2500, 'the floors fit inside the cap');
});

test('a run with no cap or no boards is left alone', () => {
  const targets = new Map([['a|b', 3]]);
  assert.strictEqual(holdTargetsWithFloor(targets, ['a|b'], 0, 25).floor, 0);
  assert.strictEqual(holdTargetsWithFloor(targets, [], 2500, 25).floor, 0);
});

test('the run applies the floor before it caps', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ingestion', 'ats-jobs-ingestion.js'), 'utf-8');
  const floored = source.indexOf('holdTargetsWithFloor(new Map(');
  const capped = source.indexOf('capFileRows(rows, args.maxFileRows, floored.targets)');
  assert.ok(floored !== -1 && capped !== -1, 'both steps are in the run');
  assert.ok(floored < capped, 'the floor is computed before the cap uses it');
});
