'use strict';
/**
 * `npm test`: the whole suite, from one list.
 *
 * WHY THIS IS A SCRIPT AND NOT ONE LONG LINE IN package.json. The list of test files used to live
 * inside the `test` script in package.json, as a single line of 152 space-separated paths. Two
 * branches that each added a test file both edited that one line, so every rebase conflicted in the
 * same place, and one merge resolved it by dropping an entry: tests/one-deploy.test.js sat on disk
 * for a day never running, which cost every lane a red wiring check. One path per line in
 * tests/test-list.txt means two branches touch different lines and merge cleanly.
 *
 * The list is the only source: tests/test-suite-wiring.test.js reads the same file, so a name here
 * is a name that runs, and a file on disk that is missing from it is a failure rather than silence.
 *
 * The steps are the same ones the old line ran, in the same order, with the same flags.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const LIST_FILE = path.join(ROOT, 'tests', 'test-list.txt');

/** Every path in the list, in file order. Blank lines and `#` comments are ignored. */
function readList(file = LIST_FILE) {
  return fs.readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

const CI_STEPS = [
  ['scripts/ci/verify-data-counts.js'],
  ['scripts/ci/verify-provider-links.js'],
  ['scripts/ci/data-floor.js', '--check'],
  ['scripts/ci/recompute-jobs-meta.js', '--check'],
  ['scripts/ci/verify-course-shards.js'],
  ['scripts/ci/verify-course-duplicates.js'],
  ['scripts/ci/verify-track-ladders.js'],
  ['scripts/ci/verify-unbacked-rows.js'],
  ['scripts/ci/verify-cascade-bindings.js'],
  ['scripts/ci/verify-flag-grid.js'],
  ['scripts/ci/verify-registry-ids.js'],
  ['scripts/ci/verify-ladder-build.js'],
  // A closed test is not a gate. tests/auth-security-test.js drove a real server over HTTP and
  // asserted eight security behaviours, and nothing ran it: it was named in no list and no
  // workflow, so it could not fail. It runs in lite mode on its own state file, which is why it
  // needs no service, and it exits non-zero on the first failed assertion.
  ['tests/auth-security-test.js'],
];

function steps() {
  const files = readList();
  if (!files.length) throw new Error('tests/test-list.txt names no test files');
  return [
    // tests/backend-modular-api.test.js used to run here, as its own process before the suite.
    // It asserts a health check returns 200, which needs a server and a database, so in a node job
    // with neither it failed the build before a single test file ran. It runs from
    // tests/run-api-if-databases.js now, next to the other database-backed suites, and the
    // assertion is unchanged.
    ['--test', '--test-force-exit', '--test-timeout=60000', ...files],
    ...CI_STEPS,
    ['tests/run-api-if-databases.js'],
  ];
}

function main() {
  for (const args of steps()) {
    const result = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      const label = args[0] === '--test' ? `the node:test suite (${args.length - 3} files)` : args.join(' ');
      console.error(`\n[test] ${label} failed with exit code ${result.status}`);
      process.exit(result.status || 1);
    }
  }
}

if (require.main === module) main();

module.exports = { readList, steps, CI_STEPS };
