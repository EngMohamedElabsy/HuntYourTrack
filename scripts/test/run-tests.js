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

const ROOT = path.join(__dirname, '..', '..');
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

/**
 * The files one shard of the suite runs: every file lands in exactly one shard, round robin over the
 * list, so two shards together are the list and neither can lose a file by being asked for a half.
 *
 * WHY SHARDS AND NOT A LONGER TIMEOUT. The suite ran as one job with a ten-minute deadline and hit it
 * on 23 December. A longer deadline buys the growth a place to hide and adds its minutes to every
 * run's critical path; two shards make each half shorter than the deadline and the answer arrives
 * sooner. The deadline itself does not move.
 */
function shardOf(files, shard, total) {
  if (!Number.isInteger(shard) || !Number.isInteger(total) || total < 1 || shard < 1 || shard > total) {
    throw new Error(`a shard is <n>/<of> with 1 <= n <= of, not ${shard}/${total}`);
  }
  return files.filter((_, index) => index % total === shard - 1);
}

/** `--shard 2/3`, or null for the whole suite. */
function shardFrom(argv) {
  const at = argv.indexOf('--shard');
  if (at === -1) return null;
  const value = String(argv[at + 1] || '');
  const [shard, total] = value.split('/').map((part) => Number(part));
  if (!shard || !total) throw new Error(`--shard wants <n>/<of>, not "${value}"`);
  return { shard, total };
}

function steps(argv = process.argv.slice(2)) {
  const all = readList();
  if (!all.length) throw new Error('tests/test-list.txt names no test files');
  const shard = shardFrom(argv);
  const files = shard ? shardOf(all, shard.shard, shard.total) : all;
  if (!files.length) throw new Error(`shard ${shard.shard}/${shard.total} of tests/test-list.txt names no test files`);
  /* The data checks and the database-backed suite run once, in the first shard: they read the shipped
     files rather than the tests, so a second run would repeat the same answer, and the database suite
     skips itself when nothing answers. */
  if (shard && shard.shard !== 1) {
    return [['--test', '--test-force-exit', '--test-timeout=60000', ...files]];
  }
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
  for (const args of steps(process.argv.slice(2))) {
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

module.exports = { readList, steps, CI_STEPS, shardOf, shardFrom };
