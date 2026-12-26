/* A request must never write a catalogue file, and the CLI writes only the harvest's copy.
 *
 * The harvest writes database/registry/courses-catalog.json: that is the copy the seed reads and
 * the reconciler diffs against. The shipped copy, frontend/data/courses-catalog.json, is the
 * export's output from the database and nothing else writes it. A pull from a request path stores
 * its rows somewhere else (lite: the lite state file) and leaves both files byte-identical and
 * untouched. The CLI keeps persist: 'file', which is why the second test proves the flag is what
 * decides it - the path it writes is the harvest's copy, not the shipped one.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-pull-'));
const REGISTRY_DIR = path.join(tmp, 'registry');
const SHIPPED_DIR = path.join(tmp, 'shipped');
fs.mkdirSync(REGISTRY_DIR);
fs.mkdirSync(SHIPPED_DIR);
const HARVEST = path.join(REGISTRY_DIR, 'courses-catalog.json');
const SHIPPED = path.join(SHIPPED_DIR, 'courses-catalog.json');
const SEED = [{ id: 'existing-1', name: 'Existing course', provider: 'Existing', enrollmentUrl: 'https://example.org/c/existing-1' }];
fs.writeFileSync(HARVEST, JSON.stringify(SEED, null, 1));
fs.writeFileSync(SHIPPED, JSON.stringify(SEED, null, 1));

// the harvest's copy is redirected with REGISTRY_DIR, the shipped copy with DATA_DIR
process.env.REGISTRY_DIR = REGISTRY_DIR;
process.env.DATA_DIR = SHIPPED_DIR;
process.env.SYNC_TIMEOUT_MS = '20000';
const { syncLive } = require('../../backend/sync/live');

function stubSource() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        elements: [{
          id: 'pulled-1',
          name: 'A pulled course',
          slug: 'a-pulled-course',
          description: 'from the stub source',
          courseType: 'course',
          primaryLanguages: ['en'],
          partnerIds: ['1'],
        }],
      }));
    });
    server.listen(0, '127.0.0.1', () => {
      process.env.SYNC_API_BASE = `http://127.0.0.1:${server.address().port}/api/courses.v1`;
      resolve(server);
    });
  });
}

test('a request path leaves both catalogue files byte-identical and untouched', async () => {
  const server = await stubSource();
  const beforeHarvest = fs.readFileSync(HARVEST);
  const beforeShipped = fs.readFileSync(SHIPPED);
  const statHarvest = fs.statSync(HARVEST);
  const statShipped = fs.statSync(SHIPPED);
  try {
    const result = await syncLive({ pages: 1, pageSize: 100, maxNew: 5, persist: 'none' });
    assert.equal(result.added, 1, 'the stub source has one new course');
    assert.equal(result.rows.length, 1);
    assert.equal(result.persistedTo, 'the caller');
    assert.strictEqual(result.backup, null, 'a request path must not write a backup of the catalogue');
    assert.deepEqual(fs.readFileSync(HARVEST), beforeHarvest, 'the harvest catalogue must not change');
    assert.equal(fs.statSync(HARVEST).mtimeMs, statHarvest.mtimeMs, 'the harvest catalogue must not even be rewritten');
    assert.deepEqual(fs.readFileSync(SHIPPED), beforeShipped, 'the shipped catalogue must not change');
    assert.equal(fs.statSync(SHIPPED).mtimeMs, statShipped.mtimeMs, 'the shipped catalogue must not even be rewritten');
  } finally {
    server.close();
  }
});

test('the CLI path writes the harvest catalogue and leaves the shipped one alone', async () => {
  const server = await stubSource();
  const beforeHarvest = fs.readFileSync(HARVEST, 'utf8');
  const beforeShipped = fs.readFileSync(SHIPPED, 'utf8');
  try {
    const result = await syncLive({ pages: 1, pageSize: 100, maxNew: 5, persist: 'file' });
    assert.equal(result.persistedTo, 'the harvest catalogue file');
    const afterHarvest = fs.readFileSync(HARVEST, 'utf8');
    assert.notEqual(afterHarvest, beforeHarvest, 'the CLI path writes the harvest catalogue');
    assert.equal(JSON.parse(afterHarvest).length, 2, 'the pulled row lands in the harvest catalogue');
    assert.equal(fs.readFileSync(SHIPPED, 'utf8'), beforeShipped, 'the shipped catalogue is the export\'s and stays untouched');
  } finally {
    server.close();
  }
});
