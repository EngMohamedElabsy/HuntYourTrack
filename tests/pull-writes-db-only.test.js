/* A request must never write frontend/data/courses-catalog.json.
 *
 * The shipped catalogue file is produced by the export and by nothing else. A pull from a
 * request path stores its rows somewhere else (lite: the lite state file) and leaves the
 * shipped file byte-identical and untouched. The CLI keeps persist: 'file' until the export
 * lane owns that write, which is why the second test proves the flag is what decides it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-pull-'));
const CATALOG = path.join(tmp, 'courses-catalog.json');
const SEED = [{ id: 'existing-1', name: 'Existing course', provider: 'Existing', enrollmentUrl: 'https://example.org/c/existing-1' }];
fs.writeFileSync(CATALOG, JSON.stringify(SEED, null, 1));

process.env.DATA_DIR = tmp;
process.env.SYNC_TIMEOUT_MS = '20000';
const { syncLive } = require('../backend/sync/live');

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

test('a request path leaves the shipped catalogue byte-identical and untouched', async () => {
  const server = await stubSource();
  const before = fs.readFileSync(CATALOG);
  const beforeStat = fs.statSync(CATALOG);
  try {
    const result = await syncLive({ pages: 1, pageSize: 100, maxNew: 5, persist: 'none' });
    assert.equal(result.added, 1, 'the stub source has one new course');
    assert.equal(result.rows.length, 1);
    assert.equal(result.persistedTo, 'the caller');
    assert.equal(result.backup, null, 'a request path must not write a backup of the shipped file');
    assert.deepEqual(fs.readFileSync(CATALOG), before, 'the shipped catalogue must not change');
    assert.equal(fs.statSync(CATALOG).mtimeMs, beforeStat.mtimeMs, 'the shipped catalogue must not even be rewritten');
  } finally {
    server.close();
  }
});

test('the CLI path still writes the file, so the flag is what decides it', async () => {
  const server = await stubSource();
  const before = fs.readFileSync(CATALOG, 'utf8');
  try {
    const result = await syncLive({ pages: 1, pageSize: 100, maxNew: 5, persist: 'file' });
    assert.equal(result.persistedTo, 'the shipped catalogue file');
    const after = fs.readFileSync(CATALOG, 'utf8');
    assert.notEqual(after, before, 'the CLI path writes the file until the export owns it');
    assert.equal(JSON.parse(after).length, 2);
  } finally {
    server.close();
  }
});
