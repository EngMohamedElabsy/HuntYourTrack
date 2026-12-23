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
  ['scripts/ci/data-floor.js', '--no-loss'],
  ['scripts/ci/data-floor.js', '--exact'],
  ['scripts/ci/recompute-jobs-meta.js', '--check'],
  ['scripts/ci/verify-course-shards.js'],
  ['scripts/ci/verify-provider-shards.js'],
  ['scripts/ci/verify-course-duplicates.js'],
  ['scripts/ci/verify-track-ladders.js'],
  ['scripts/ci/verify-unbacked-rows.js'],
  ['scripts/ci/verify-cascade-bindings.js'],
  ['scripts/ci/verify-flag-grid.js'],
  // The file every local run starts by copying. Nothing read it before: CI sets its own MYSQL_PORT and
  // MONGO_URI, so .env.example could name the compose ports under a header that said it named an
  // install on the machine, and a laptop with MySQL on 3306 was told to start Docker.
  ['scripts/ci/verify-env-example.js'],
  ['scripts/ci/verify-registry-ids.js'],
  ['scripts/ci/verify-ladder-build.js'],
  // The three generated files whose source moves without them. Each one had a builder and no check,
  // so each was right on the day it was written and wrong later, with every lane green: the
  // dropdown's posting index (365 ids that were gone, 332 live postings hidden), the roadmap page
  // (389 steps where the ladders hold 403), and the data run report page (a JSON pair held in step,
  // a page held to nothing). The checks read the shipped file against the file it was built from
  // and write nothing.
  ['scripts/build/build-job-titles.js', '--check'],
  ['scripts/ci/roadmap-tree-doc.js', '--check'],
  ['scripts/ci/run-report.js', '--check'],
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

/**
 * The label a step is known by, in the log and in the failure.
 *
 * `npm test` is a chain of five commands, and its exit code names only the last one that failed.
 * On 22 December a green node:test suite printed "# tests 1709, pass 1708, fail 0" and the step
 * still exited 1, because the command after it - verify-data-counts - had failed: the suite's own
 * output was the loudest thing in the log and the failing command was one line at the bottom. So
 * every step now says it is starting, and the one that fails says so in the same shape.
 */
function labelOf(args) {
  return args[0] === '--test' ? `the node:test suite (${args.length - 3} files)` : args.join(' ');
}

function main() {
  for (const args of steps()) {
    const label = labelOf(args);
    console.log(`[test] running ${label}`);
    const result = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      console.error(`\n[test] ${label} failed with exit code ${result.status}`);
      console.error(`[test] the command was: node ${args.join(' ')}`);
      process.exit(result.status || 1);
    }
    console.log(`[test] ok ${label}`);
  }
}

if (require.main === module) main();

module.exports = { readList, steps, CI_STEPS };
