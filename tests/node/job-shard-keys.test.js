'use strict';
/*
 * A description shard is keyed by the posting's apply_url, so its key is board text like any other
 * field and carries the same upstream damage. The run of 17 December shipped a shard key holding
 * U+0080 and U+0099 - the middle two bytes of a right single quote read as Windows-1252 - and the
 * counts guard refused the tree as MISDECODED, naming the key as if it were a URL.
 *
 * Repairing the row's apply_url without repairing the key it is looked up by would have missed the
 * held text and dropped the posting's words, so the repair happens on the way in, and a file whose
 * keys changed is written back even when this run fetched nothing for it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readShards, writeShards, shardKey } = require('../../scripts/ingestion/ats-jobs-ingestion');

const C1 = /[\u0080-\u009f]/;
const brokenUrl = () => `https://jobs.smartrecruiters.com/aecom2/744000167672209?t=${Buffer.from([0xe2, 0x80, 0x99]).toString('latin1')}`;

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-shards-'));

test('a shard key carrying a control character is repaired on the way in, and its text is kept', () => {
  const dir = tempDir();
  const broken = brokenUrl();
  fs.writeFileSync(path.join(dir, `${shardKey(broken)}.json`), JSON.stringify({ [broken]: 'the full description text' }), 'utf-8');
  const held = readShards(dir);
  assert.strictEqual(held.size, 1);
  const [key, text] = [...held.entries()][0];
  assert.ok(!C1.test(key), 'the key carries no control character');
  assert.match(key, /\u2019/);
  assert.strictEqual(text, 'the full description text', 'the words behind the key survive the repair');
});

test('the repaired key is written back even when this run fetched none of that shard rows', () => {
  const dir = tempDir();
  const broken = brokenUrl();
  const name = shardKey(broken);
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ [broken]: 'kept words' }), 'utf-8');
  readShards(dir);
  writeShards(new Map(), dir);
  /* the repaired key hashes to a different shard, so the entry moves file and the file it left is
   * emptied: what matters is that no key anywhere still carries the control character and the words
   * are still shipped */
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const all = {};
  for (const file of files) Object.assign(all, JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8')));
  const keys = Object.keys(all);
  assert.strictEqual(keys.length, 1, 'exactly one entry survives');
  assert.ok(!C1.test(keys[0]), 'no key carries the control character');
  assert.strictEqual(all[keys[0]], 'kept words');
  assert.ok(!fs.existsSync(path.join(dir, `${name}.json`)) || Object.keys(JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf-8'))).length === 0,
    'the shard the key left is empty');
});

test('a shard whose keys are already clean is not rewritten', () => {
  const dir = tempDir();
  const url = 'https://jobs.smartrecruiters.com/aecom2/744000167672209';
  const name = shardKey(url);
  const before = JSON.stringify({ [url]: 'words' }, null, 2) + '\n';
  fs.writeFileSync(path.join(dir, `${name}.json`), before, 'utf-8');
  readShards(dir);
  writeShards(new Map(), dir);
  assert.strictEqual(fs.readFileSync(path.join(dir, `${name}.json`), 'utf-8'), before);
});
