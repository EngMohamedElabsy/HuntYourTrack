'use strict';
/**
 * The migrate Job does not try to rewrite a read-only app tree.
 *
 * WHY. `backend/db/migrate.js` ends by calling the registry repair
 * (`scripts/ci/repair-registry-certificate.js`), which REWRITES two files in the app tree:
 * `frontend/data/courses-catalog.json` and `database/registry/courses-catalog.json`. (It named a
 * third, `database/nosql/courses-catalog.json`, until 27 December, when the one-writer change took
 * the nosql mirror out of every COPIES list: the shipped copy is the record and the registry copy is
 * its input, so the repair has two writers rather than three. The claim below is unchanged by that -
 * both files it still writes are inside the tree the Job mounts read-only.) The migrate Job runs with
 * `readOnlyRootFilesystem: true`, so that write is an EROFS crash - on exactly the run that found
 * something to repair. Every other run writes nothing, which is why the Job passed and the gap
 * stayed invisible.
 *
 * In the Job the repair is also unnecessary: CI fails when one of the copies drifts, so the image's
 * copies are already repaired. The deployment says so with `HYT_SKIP_REGISTRY_REPAIR=1` instead of
 * finding out at the worst moment, and everywhere else the repair still runs.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { skipRegistryRepair, registryDrift } = require('../../backend/db/migrate');
const { detectCopies } = require('../../scripts/ci/repair-registry-certificate');

const ROOT = require('../paths').ROOT;

test('the skip is off unless a deployment asks for it', () => {
  assert.strictEqual(skipRegistryRepair({}), false);
  assert.strictEqual(skipRegistryRepair({ HYT_SKIP_REGISTRY_REPAIR: '' }), false);
  assert.strictEqual(skipRegistryRepair({ HYT_SKIP_REGISTRY_REPAIR: '0' }), false);
  assert.strictEqual(skipRegistryRepair({ HYT_SKIP_REGISTRY_REPAIR: 'no' }), false);
});

test('a deployment can ask for it, in the spellings a manifest might use', () => {
  for (const value of ['1', 'true', 'TRUE', ' yes ']) {
    assert.strictEqual(skipRegistryRepair({ HYT_SKIP_REGISTRY_REPAIR: value }), true, `"${value}" should skip`);
  }
});

test('the migrate Job sets it, and the repair still runs everywhere else', () => {
  const job = fs.readFileSync(path.join(ROOT, 'deploy', 'k8s', '08-migrate-job.yaml'), 'utf8');
  assert.match(job, /- name: HYT_SKIP_REGISTRY_REPAIR\n\s+value: "1"/, 'the Job says it cannot write the tree');
  assert.match(job, /readOnlyRootFilesystem: true/, 'and keeps the hardening that makes the write impossible');
  const migrate = fs.readFileSync(path.join(ROOT, 'backend', 'db', 'migrate.js'), 'utf8');
  assert.match(migrate, /if \(skipRegistryRepair\(\)\) \{/, 'the repair is skipped only through that decision');
  assert.match(migrate, /\} else \{\s*repairRegistry\(\);\s*\}/, 'and still runs when the flag is not set');
});

test('the files the repair writes are the reason this is needed', () => {
  const repair = fs.readFileSync(path.join(ROOT, 'scripts', 'ci', 'repair-registry-certificate.js'), 'utf8');
  /* Two, since the one-writer change on 27 December dropped the nosql mirror from COPIES. The
     assertion is that the repair writes the app tree, not that it writes three copies: a read-only
     root filesystem crashes on the first write whichever count it is. */
  const copies = ["'frontend', 'data'", "'database', 'registry'"];
  for (const copy of copies) {
    assert.ok(repair.includes(copy), `the repair rewrites a file under ${copy.replace(/, /g, '/').replace(/'/g, '')}, so a read-only tree cannot run it`);
  }
});

test('drift is detected without writing, so a read-only tree can report it', () => {
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-drift-'));
  const shipped = path.join(dir, 'shipped.json');
  const copy = path.join(dir, 'copy.json');
  fs.writeFileSync(shipped, JSON.stringify([{ id: 'c1', title: 'no key' }]));
  fs.writeFileSync(copy, JSON.stringify([{ id: 'c1', title: 'no key', certificate: '' }]));

  const drift = detectCopies(shipped, [copy]);
  assert.strictEqual(drift.total, 1, 'the invented key is found');
  assert.deepStrictEqual(drift.copies[copy].removed, ['c1']);
  const after = JSON.parse(fs.readFileSync(copy, 'utf8'));
  assert.strictEqual(after[0].certificate, '', 'and nothing was written: the copy still holds it');

  const clean = detectCopies(shipped, [shipped]);
  assert.strictEqual(clean.total, 0);
});

test('the migrate step reports the drift it cannot repair and fails on it', () => {
  const migrate = fs.readFileSync(path.join(ROOT, 'backend', 'db', 'migrate.js'), 'utf8');
  assert.match(migrate, /const drift = registryDrift\(\);/, 'the skip path detects drift rather than assuming none');
  assert.match(migrate, /invented certificate key\(s\) remain in: \$\{drift\.files\.join/, 'and names the files in the log');
  assert.match(migrate, /Failing the Job instead[\s\S]{0,40}process\.exit\(1\)/, 'and fails when there is any');
  assert.strictEqual(typeof registryDrift, 'function', 'the detection is the same one the repair uses');
});
