'use strict';
/**
 * The MongoDB driver advisory is written down where a deployment will find it (US896).
 *
 *   node --test --test-force-exit tests/mongo-driver-advisory.test.js
 *
 * The locked `mongodb` driver is inside the affected range of GHSA-qmhq-mh7j-xr7c, nothing in the
 * repository said so, and the exposure is conditional: it needs a `mongodb+srv://` connection string,
 * which every shipped configuration here does not use. The first person to point MONGO_URI at Atlas
 * would otherwise find out by accident, so docs/reference/DEPLOYMENT.md records the advisory with its
 * condition and the one change that puts a deployment inside it, and .env.example points at it.
 *
 * The version assertion is the part that keeps the note honest: while the lock holds a version the
 * advisory names, the note is current. Upgrading the driver past 7.8.0 fails this test, which is the
 * reminder to rewrite the note rather than leave a stale one in the deployment docs.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const NOTES = fs.readFileSync(path.join(ROOT, 'docs', 'reference', 'DEPLOYMENT.md'), 'utf8');
const ENV_EXAMPLE = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
const LOCK = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));

function compare(a, b) {
  const left = String(a).split('.').map(Number);
  const right = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff < 0 ? -1 : 1;
  }
  return 0;
}

test('the deployment notes record the advisory, its condition and its fix', () => {
  assert.match(NOTES, /GHSA-qmhq-mh7j-xr7c/, 'the advisory id');
  assert.match(NOTES, /CVE-2026-126837/, 'the CVE a reader can look up');
  assert.match(NOTES, /3\.3\.3/, 'the start of the affected range');
  assert.match(NOTES, /7\.8\.0/, 'the version that fixes it');
  assert.match(NOTES, /mongodb\+srv:\/\//, 'the connection-string form that is exposed');
  assert.match(NOTES, /Applications using `mongodb:\/\/` connection strings are not impacted/,
    'the advisory\'s own sentence about the form every configuration here uses');
});

test('the note is current: the locked driver is a version the advisory names', () => {
  const locked = LOCK.packages['node_modules/mongodb'] && LOCK.packages['node_modules/mongodb'].version;
  assert.ok(locked, 'package-lock.json holds a mongodb version');
  assert.match(NOTES, new RegExp(`holds ${locked.replace(/\./g, '\\.')}`),
    `the note names the locked version ${locked}; if the driver moved, rewrite the note`);
  assert.ok(compare(locked, '3.3.3') >= 0 && compare(locked, '7.8.0') < 0,
    `mongodb ${locked} is outside the affected range, so the note says something that is no longer true`);
});

test('.env.example points at the note beside MONGO_URI', () => {
  const at = ENV_EXAMPLE.indexOf('MONGO_URI=');
  assert.ok(at > 0, '.env.example sets MONGO_URI');
  const above = ENV_EXAMPLE.slice(Math.max(0, at - 400), at);
  assert.match(above, /GHSA-qmhq-mh7j-xr7c/, 'the advisory is named on the lines above MONGO_URI');
  assert.match(above, /DEPLOYMENT\.md/, 'and says where the detail is');
});

test('no shipped configuration uses the connection-string form the advisory exposes', () => {
  const files = ['.env.example', 'docker-compose.yml'];
  for (const dir of ['deploy/k8s']) {
    for (const name of fs.readdirSync(path.join(ROOT, dir))) files.push(path.join(dir, name));
  }
  /* A comment may name the form - the note in .env.example does - so only a line that sets a value
   * counts: a connection string assigned to something. */
  const exposed = files.filter((file) => {
    const full = path.join(ROOT, file);
    if (!fs.statSync(full).isFile()) return false;
    return fs.readFileSync(full, 'utf8').split('\n')
      .filter((line) => !/^\s*#/.test(line))
      .some((line) => line.includes('mongodb+srv://'));
  });
  assert.deepEqual(exposed, [],
    'a shipped configuration uses mongodb+srv://, which is exactly the case the note warns about');
});
