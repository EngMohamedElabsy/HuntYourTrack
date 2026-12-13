/* The 404 page carries its styles inlined, and the inlined block is generated from the current
 * stylesheets by scripts/ci/inline-404-styles.js. A change to any stylesheet the page draws from
 * leaves that copy stale until somebody runs the script, and the only place that noticed was the
 * page-verify workflow, which is the slowest gate and runs last: #2121 changed one narrow media
 * query in frontend/css/screens.css and every lane's page gate went red behind it.
 *
 * This runs the same check in the node suite, so the drift is caught by `npm test` before a push.
 * The generator drives a real browser, so where none is installed the test skips with the reason
 * and the page gate still holds the rule.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

function browserAvailable() {
  try {
    const { chromium } = require('playwright');
    const fs = require('node:fs');
    const candidates = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);
    if (candidates.some((p) => { try { return fs.existsSync(p); } catch { return false; } })) return true;
    try { return !!chromium.executablePath(); } catch { return false; }
  } catch {
    return false;
  }
}

test('the inlined 404 styles match the stylesheets they were cut from', (t) => {
  if (!browserAvailable()) {
    t.skip('no browser here; scripts/ci/inline-404-styles.js needs one, and page-verify.yml holds the rule');
    return;
  }
  const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts/ci/inline-404-styles.js'), '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(run.status, 0,
    'the 404 page carries a stale copy of the stylesheets: run `node scripts/ci/inline-404-styles.js` and commit frontend/404.html\n'
    + (run.stdout || '') + (run.stderr || ''));
});
