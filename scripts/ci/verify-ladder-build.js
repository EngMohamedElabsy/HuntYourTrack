#!/usr/bin/env node
'use strict';
/**
 * The ladder file and the generator that writes it are one source of truth, checked.
 *
 * scripts/roadmap/build.py writes frontend/data/track-ladders.json. Nothing stopped the two drifting:
 * a hand edit to the file, or a change to the generator that was never re-run, would leave the
 * shipped plan and the tool that claims to produce it disagreeing, and the gate would still pass
 * because every course would still resolve. This runs the generator in --check mode and fails the
 * build when they differ, naming the family, layer and step.
 *
 *   node scripts/ci/verify-ladder-build.js
 *
 * Python 3 with the standard library is the only thing the generator needs. A machine without it
 * cannot run the check, and what that means depends on where the check is running: on a laptop it
 * is someone who has not installed python3 yet, and a skip is a kindness; on CI it is a green gate
 * that never ran, which is the hole this guard exists to close. So a missing interpreter skips on a
 * developer machine and fails on the runner, and the message says which branch it took.
 */
const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const build = path.join(ROOT, 'scripts/roadmap', 'build.py');

for (const bin of ['python3', 'python']) {
  const probe = spawnSync(bin, ['--version'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) continue;
  const run = spawnSync(bin, [build, '--check'], { encoding: 'utf8', cwd: ROOT });
  if (run.stdout) process.stdout.write(run.stdout);
  if (run.stderr) process.stderr.write(run.stderr);
  if (run.status !== 0) {
    console.error('ladder build check: FAILED');
    process.exit(run.status || 1);
  }
  process.exit(0);
}

/* CI=true is what the runner sets (GitHub Actions sets it for every step). Anything else that is
   not an explicit false is treated as CI too: a green gate is the failure mode worth avoiding, and
   an unknown value is not evidence that nobody is watching. */
const raw = String(process.env.CI == null ? '' : process.env.CI).trim().toLowerCase();
const inCi = raw !== '' && raw !== 'false' && raw !== '0' && raw !== 'no';

if (inCi) {
  console.error('ladder build check: FAILED - no python3 on this machine, and this is CI. Nothing '
    + 'compared frontend/data/track-ladders.json with scripts/roadmap/build.py, so the check the '
    + 'build depends on did not run. Install python3 on the runner.');
  process.exit(1);
}

console.error('ladder build check: SKIPPED - no python3 on this machine, not CI. Nothing compared '
  + 'frontend/data/track-ladders.json with scripts/roadmap/build.py. Install python3 or run '
  + '`python3 scripts/roadmap/build.py --check` yourself; on CI this would be a failure.');
process.exit(0);
