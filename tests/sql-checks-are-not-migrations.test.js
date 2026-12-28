'use strict';
/**
 * database/mysql/checks holds diagnostics, and the cascade guard has to know the difference.
 *
 * The guard's rule is that every .sql under database/mysql is named in the replay order, because a
 * replay that covers part of the schema is a wrong answer rather than a weaker one. checks/
 * duplicate-threads.sql is not schema - it is a query that answers whether the doubling it
 * describes is a conversation created twice or one conversation holding the same words twice - so
 * the rule as written called a correct tree a schema nobody runs, and the node job went red on a
 * step that had nothing to do with the tests in it.
 *
 * The exemption is narrow in both directions on purpose, and this test holds both of them against
 * a checkout of its own, because an exemption that only says "checks/ may be absent from the order"
 * is a place a real migration can hide: a checks/ file that IS in the order would be replayed as
 * schema on every database built from scratch.
 *
 * What is asserted, on a copy of the real tree:
 *   - the tree as it ships passes;
 *   - naming checks/duplicate-threads.sql in the manifest FAILS, and says why;
 *   - dropping a real migration from the manifest still FAILS, so the exemption did not turn the
 *     rule it belongs to into a formality.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join('scripts', 'ci', 'verify-cascade-bindings.js');

/* A checkout with the three things the guard reads and nothing else: the script, the SQL tree it
   replays, and the route whose bindings it checks. Copying the whole repository would make this
   test slow and would let an unrelated file decide its answer. */
const checkout = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-sql-checks-'));
  fs.mkdirSync(path.join(root, 'scripts', 'ci'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, SCRIPT), path.join(root, SCRIPT));
  fs.cpSync(path.join(ROOT, 'database', 'mysql'), path.join(root, 'database', 'mysql'), { recursive: true });
  fs.mkdirSync(path.join(root, 'backend', 'routes'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'backend', 'routes', 'auth.api.routes.js'), path.join(root, 'backend', 'routes', 'auth.api.routes.js'));
  return root;
};

const run = (root) => spawnSync(process.execPath, [SCRIPT], { cwd: root, encoding: 'utf8' });

const manifestPath = (root) => path.join(root, 'database', 'mysql', 'manifest.json');
const readManifest = (root) => JSON.parse(fs.readFileSync(manifestPath(root), 'utf8'));
const writeManifest = (root, manifest) => fs.writeFileSync(manifestPath(root), JSON.stringify(manifest, null, 2) + '\n');

test('the tree as it ships passes: a diagnostic under checks/ is not a missing migration', () => {
  const root = checkout();
  try {
    assert.ok(fs.existsSync(path.join(root, 'database', 'mysql', 'checks', 'duplicate-threads.sql')),
      'the diagnostic this rule exists for is still in the tree');
    const r = run(root);
    assert.strictEqual(r.status, 0, `the guard failed on the tree it ships with: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /^OK: \d+ bindings/m);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a diagnostic named in the replay order fails, because the migrator would run it as schema', () => {
  const root = checkout();
  try {
    const manifest = readManifest(root);
    const next = manifest.migrations.reduce((max, m) => Math.max(max, m.seq || 0), 0) + 1;
    manifest.migrations.push({ seq: next, folder: 'checks', file: 'duplicate-threads.sql' });
    writeManifest(root, manifest);

    const r = run(root);
    assert.notStrictEqual(r.status, 0, 'a checks/ file in the replay order has to be refused');
    const said = `${r.stdout}${r.stderr}`;
    assert.match(said, /diagnostic/i, `the refusal names what the file is: ${said}`);
    assert.match(said, /database\/mysql\/checks\/duplicate-threads\.sql/, `the refusal names the file: ${said}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a real migration missing from the order still fails, so the exemption did not weaken the rule', () => {
  const root = checkout();
  try {
    const manifest = readManifest(root);
    const dropped = manifest.migrations.pop();
    writeManifest(root, manifest);

    const r = run(root);
    assert.notStrictEqual(r.status, 0, 'a schema file the order does not name is still a failure');
    const said = `${r.stdout}${r.stderr}`;
    assert.match(said, /missing:/, `the refusal is the missing-schema one: ${said}`);
    assert.ok(said.includes(dropped.file), `the refusal names the file that went missing: ${said}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
