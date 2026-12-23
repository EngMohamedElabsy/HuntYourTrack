/* The browser suite begins each run with a state file it owns, and this holds that wiring in place.
 *
 * WHY. The lite server keeps everything a spec writes in one JSON file: accounts, sessions, saves,
 * follows, applications, postings, notifications, threads, reports. One server answers every spec in
 * a run and the file survives the process, so before this a run on a machine that had already run
 * the suite started with rows no spec in it had created. CI could not show it - each of its four
 * shards is a fresh machine with no state file - so the same commit could answer differently on a
 * developer's machine and in CI, and the local answer described the previous run.
 *
 * Three things have to stay true for the fix to keep working, and none of them is visible from the
 * spec files that depend on it:
 *
 *   1. the lite webServer in playwright.config.ts starts the wrapper, not backend/server.js;
 *   2. the wrapper clears the file before it requires the server, because the lite layer seeds and
 *      reads the state file while it is being required - a clear after that point deletes a file
 *      the process already holds and changes nothing;
 *   3. the file the suite clears is the suite's own. .data/lite-state.json is what a lite demo on
 *      this machine writes (README's `npm run start:lite`, scripts/local/demo-up.sh); a suite that cleared
 *      that would delete a demo somebody is using.
 *
 * All three are asserted here, in the same spirit as tests/test-suite-wiring.test.js: a comment
 * cannot fail a build, and the thing this guard protects is a line in a config file that is easy to
 * delete while tidying.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CONFIG = fs.readFileSync(path.join(ROOT, 'playwright.config.ts'), 'utf8');
const WRAPPER = fs.readFileSync(path.join(ROOT, 'tests', 'support', 'lite-server.js'), 'utf8');
const { clear } = require('./support/lite-state');

/* The lite server is the webServer whose command starts the backend; the other one is python's
   http.server for the static frontend. Read the command the suite actually uses. */
function liteCommand() {
  const commands = Array.from(CONFIG.matchAll(/command:\s*`([^`]+)`/g), (m) => m[1]);
  const found = commands.find((c) => /server/i.test(c) && !/http\.server/.test(c));
  assert.ok(found, 'the config names a command that starts the backend');
  return found;
}

test('clearing the state file removes it, and says whether there was one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-lite-state-'));
  const file = path.join(dir, 'lite-state.test.json');
  try {
    fs.writeFileSync(file, JSON.stringify({ users: [{ email: 'left.over@example.com' }] }));
    const first = clear(file);
    assert.equal(first.removed, true, 'a file left by an earlier run is reported as removed');
    assert.equal(fs.existsSync(file), false, 'and it is gone before the server reads it');

    const second = clear(file);
    assert.equal(second.removed, false, 'a run on a clean machine says so instead of claiming a clear');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the lite webServer starts the wrapper that clears the state, not the bare server', () => {
  const command = liteCommand();
  assert.match(command, /tests\/support\/lite-server\.js/,
    'the lite server starts from tests/support/lite-server.js, which clears the state file first: ' + command);
  assert.doesNotMatch(command, /^node backend\/server\.js$/,
    'the bare server entry point does not clear anything');
});

test('the state file the suite clears is its own, not the one a demo on this machine writes', () => {
  /* .data/lite-state.json is the demo's: README's no-database path and scripts/local/demo-up.sh both point
     a server at it. The suite must name a different file, and hand it to its own server. */
  const passed = CONFIG.match(/LITE_STATE_FILE:\s*LITE_STATE_FILE|LITE_STATE_FILE,\s*\n/);
  assert.ok(passed, 'the lite webServer passes LITE_STATE_FILE, so the suite does not inherit the default');

  const declaration = CONFIG.match(/const LITE_STATE_FILE\s*=\s*([^;]+);/);
  assert.ok(declaration, 'the config names the file the suite owns');
  const value = declaration[1].trim();
  assert.match(value, /lite-state\.test\.json/, 'the suite names a state file of its own: ' + value);
  assert.doesNotMatch(value, /['"`]lite-state\.json['"`]/,
    'the suite must not point at .data/lite-state.json, which belongs to a running demo');
});

test('the wrapper clears the file before it loads the server', () => {
  /* backend/lite/routes.js seeds the demo accounts at require time and reads the state file then,
     so the order of these two statements is the difference between a clean run and a comment. */
  const clearAt = WRAPPER.indexOf("require('./lite-state')");
  const serverAt = WRAPPER.indexOf("require('../../backend/server')");
  assert.ok(clearAt !== -1, 'the wrapper requires the clearing module');
  assert.ok(serverAt !== -1, 'the wrapper starts the real server');
  assert.ok(clearAt < serverAt, 'the clear is set up before the server module is loaded');

  /* and the clear is actually called, not merely imported */
  const callAt = WRAPPER.indexOf('clear()');
  assert.ok(callAt !== -1 && callAt < serverAt, 'clear() runs before the server is required');
});
