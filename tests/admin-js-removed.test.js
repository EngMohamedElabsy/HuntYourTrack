/* frontend/js/admin.js is gone, and nothing names it - not even by a string built at run time.
 *
 * The file was a 372-line prototype from before the console existed: it opened with "Admin Control
 * Panel Logic (US04 & US05)" and an "Initial Mock Database" of invented users, and no page, test or
 * script loaded it. A prototype nothing loads is worse than dead code, because the next person to
 * open it believes it: it looks like the admin console's logic and it is not.
 *
 * Deleting it is only safe if nothing reaches it, so this holds the whole of that claim:
 *   1. the file is not there;
 *   2. no page, script or data file names it - the check reads every file the browser is served,
 *      because a reference can sit in an inline block as easily as in a module;
 *   3. nothing builds the name instead of writing it, which is how a deleted module comes back:
 *      'admin' + '.js', `admin${'.js'}`, an array of module names that happens to hold it.
 *
 * Run: node --test tests/admin-js-removed.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');

/** Every file under frontend/ that the browser can be served, as a path relative to it. */
function servedFiles(dir = FRONTEND) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...servedFiles(p));
    else if (/\.(html|js|json|css)$/.test(entry.name)) out.push(p);
  }
  return out;
}

/* The name, and the shapes that build it. `admin-accounts.js` and friends are a different family
 * and must not match: the lookarounds keep a hyphenated module from reading as this one. */
const STATIC = /(^|[^a-z0-9-])admin\.js\b/i;
const BUILT = [/'admin'\s*\+\s*['"]\.js/, /"admin"\s*\+\s*['"]\.js/, /`admin\$\{/, /admin\.js['"]\s*\+/];

test('the prototype is not in the tree', () => {
  assert.equal(fs.existsSync(path.join(FRONTEND, 'js', 'admin.js')), false,
    'frontend/js/admin.js is back; if the console needs it, it is not this file it needs');
});

test('no served file names admin.js', () => {
  const hits = [];
  for (const file of servedFiles()) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(FRONTEND, file).split(path.sep).join('/');
    src.split('\n').forEach((line, i) => {
      if (STATIC.test(line)) hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(hits, [],
    'a file still names frontend/js/admin.js. Either the reference is real - then the module is needed and the deletion was wrong - or the line is stale, and stale is what this check exists to catch');
});

test('nothing builds the name instead of writing it', () => {
  const hits = [];
  for (const file of servedFiles()) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(FRONTEND, file).split(path.sep).join('/');
    src.split('\n').forEach((line, i) => {
      if (BUILT.some((re) => re.test(line))) hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(hits, [],
    'something assembles the name admin.js at run time; a module that is loaded by a built string is a module this check cannot see by reading the source, so it is refused here instead');
});
