'use strict';
/**
 * The migrate Job does not try to rewrite a read-only app tree.
 *
 * WHY. `backend/db/migrate.js` ends by calling the registry repair
 * (`scripts/ci/repair-registry-certificate.js`), which REWRITES three files in the app tree:
 * `frontend/data/courses-catalog.json`, `database/registry/courses-catalog.json` and
 * `database/nosql/courses-catalog.json`. The migrate Job runs with `readOnlyRootFilesystem: true`, so
 * that write is an EROFS crash - on exactly the run that found something to repair. Every other run
 * writes nothing, which is why the Job passed and the gap stayed invisible.
 *
 * In the Job the repair is also unnecessary: CI fails when one of the copies drifts, so the image's
 * copies are already repaired. The deployment says so with `HYT_SKIP_REGISTRY_REPAIR=1` instead of
 * finding out at the worst moment, and everywhere else the repair still runs.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { skipRegistryRepair } = require('../backend/db/migrate');

const ROOT = path.join(__dirname, '..');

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
  const job = fs.readFileSync(path.join(ROOT, 'k8s', '08-migrate-job.yaml'), 'utf8');
  assert.match(job, /- name: HYT_SKIP_REGISTRY_REPAIR\n\s+value: "1"/, 'the Job says it cannot write the tree');
  assert.match(job, /readOnlyRootFilesystem: true/, 'and keeps the hardening that makes the write impossible');
  const migrate = fs.readFileSync(path.join(ROOT, 'backend', 'db', 'migrate.js'), 'utf8');
  assert.match(migrate, /if \(skipRegistryRepair\(\)\) \{[\s\S]{0,400}repairRegistry\(\);/, 'the repair is skipped only through that decision');
});

test('the files the repair writes are the reason this is needed', () => {
  const repair = fs.readFileSync(path.join(ROOT, 'scripts', 'ci', 'repair-registry-certificate.js'), 'utf8');
  const copies = ["'frontend', 'data'", "'database', 'registry'", "'database', 'nosql'"];
  for (const copy of copies) {
    assert.ok(repair.includes(copy), `the repair rewrites a file under ${copy.replace(/, /g, '/').replace(/'/g, '')}, so a read-only tree cannot run it`);
  }
});
