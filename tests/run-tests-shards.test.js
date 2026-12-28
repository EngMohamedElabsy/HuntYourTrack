/* The node suite runs as two shards, and a shard split has one failure mode worth a test: a file that
 * lands in no shard, which turns a green run into a suite that silently tests less. The split is round
 * robin over tests/test-list.txt, so the halves are the list and nothing else.
 *
 * The deadline is not in this file on purpose: the suite hit its ten minutes on 23 December and the
 * answer was two shards, not a longer deadline.
 */
const test = require('node:test');
const assert = require('node:assert');

const { readList, shardOf, shardFrom, steps } = require('../scripts/test/run-tests');

test('the two shards are the list, once each', () => {
  const files = readList();
  assert.ok(files.length > 10, 'the list is not empty');
  const first = shardOf(files, 1, 2);
  const second = shardOf(files, 2, 2);
  assert.strictEqual(first.length + second.length, files.length);
  assert.deepStrictEqual([...first, ...second].sort(), [...files].sort(), 'no file in both, none missing');
  assert.strictEqual(new Set([...first, ...second]).size, files.length);
});

test('three shards also cover the list exactly once', () => {
  const files = readList();
  const all = [1, 2, 3].flatMap((shard) => shardOf(files, shard, 3));
  assert.deepStrictEqual(all.sort(), [...files].sort());
});

test('a shard that makes no sense is refused rather than silently running everything', () => {
  const files = readList();
  assert.throws(() => shardOf(files, 0, 2), /1 <= n <= of/);
  assert.throws(() => shardOf(files, 3, 2), /1 <= n <= of/);
  assert.throws(() => shardOf(files, 1.5, 2), /1 <= n <= of/);
});

test('--shard is read as n/of and nothing else', () => {
  assert.deepStrictEqual(shardFrom(['--shard', '2/2']), { shard: 2, total: 2 });
  assert.strictEqual(shardFrom([]), null);
  assert.throws(() => shardFrom(['--shard', '2']), /wants <n>\/<of>/);
  assert.throws(() => shardFrom(['--shard', 'x/y']), /wants <n>\/<of>/);
});

test('the data checks run in the first shard only', () => {
  const first = steps(['--shard', '1/2']);
  const second = steps(['--shard', '2/2']);
  assert.ok(first.length > 1, 'the first shard carries the data checks');
  assert.strictEqual(second.length, 1, 'the second shard runs the test files and nothing else');
  assert.strictEqual(second[0][0], '--test');
  assert.ok(second[0].includes('--test-timeout=60000'), 'the per-test timeout is not lost with the split');
});
