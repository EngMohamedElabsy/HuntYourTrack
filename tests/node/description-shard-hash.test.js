/* The card fetches a course's full description from the shard its id hashes to, and it hashes the
 * id itself because description-shards.js is only loaded by the pages that read descriptions. Two
 * copies of one hash are a liability, so this holds the copy in catalog-store.js to the files that
 * actually exist: for ids taken from the shipped shards, the function in the store must name the
 * shard that contains them. A hash that drifts would send a card to a file without its record and
 * the back would go quiet again, which is the defect this exists to prevent. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const source = fs.readFileSync(path.join(root, 'frontend/js/catalog-store.js'), 'utf8');
const start = source.indexOf('function shardForDescription(id) {');
assert.ok(start > -1, 'catalog-store.js still defines shardForDescription');
const end = source.indexOf('\n    }', start) + '\n    }'.length;
const body = source.slice(start, end);
const shardForDescription = new Function('window', body + '\nreturn shardForDescription;')({});

const dir = path.join(root, 'frontend/data/descriptions');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();

test('the store hashes a course id to the shard file that holds it', () => {
  let checked = 0;
  for (const file of files.slice(0, 12)) {
    const shard = file.replace('.json', '');
    const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    for (const id of Object.keys(doc).slice(0, 3)) {
      assert.strictEqual(shardForDescription(id), shard, `${id} must hash to ${shard}, the file that holds it`);
      checked += 1;
    }
  }
  assert.ok(checked >= 12, `checked ${checked} ids against their shards`);
});
