#!/usr/bin/env node
'use strict';
/**
 * Turn a finished ci.yml run's jobs into the CHECKS array write-check-status.js records.
 *
 * This used to be a `needs.*` template inside ci.yml, which meant the job that wrote the record was
 * part of the run it was recording, and its push to main cancelled that run. The write now happens in
 * its own workflow, triggered by the run completing, so the conclusions have to be read back from the
 * API: one request for the run's jobs, then this maps each job to the check the console draws.
 *
 * A job is matched by a phrase of its display name rather than by its position, because the display
 * names carry the numbering the console shows and the API reports them, not the workflow keys. When a
 * job is renamed the phrase stops matching and the check records "not recorded" instead of a pass;
 * tests/check-status-from-run.test.js reads ci.yml and fails when a phrase matches no job, so a rename
 * is caught here rather than in a console that quietly stops updating.
 *
 * Sharded jobs are folded into one check: the worst conclusion wins, which is what a reader means by
 * "the browser suite failed" when one shard of fourteen did.
 */
const fs = require('node:fs');

const CHECKS = [
  { id: 'changes', match: 'Which paths changed' },
  { id: 'code-standards', match: 'Architecture & Asset Standards' },
  { id: 'security-audit', match: 'Security & Zero-Contamination Audit' },
  { id: 'browser-suites', match: 'Playwright Browser Smoke Suite' },
  { id: 'team-metrics', match: 'Team Velocity' },
  { id: 'quality-gate-signoff', match: 'Executive Quality Gate' },
  { id: 'data-path', match: 'Data Path' },
  { id: 'node-tests', match: 'Node test suite' },
  { id: 'full-mode-boot', match: 'Full-mode boot' },
];

const BAD = new Set(['failure', 'timed_out', 'cancelled', 'action_required']);

/* The worst conclusion of the jobs behind one check. A check with no job at all is the empty string:
 * "not recorded" is what the console prints, and it is not the same thing as a pass. */
function fold(conclusions) {
  if (!conclusions.length) return '';
  const bad = conclusions.find((result) => BAD.has(result));
  if (bad) return bad;
  if (conclusions.every((result) => result === 'skipped')) return 'skipped';
  if (conclusions.some((result) => result === 'success')) return 'success';
  return conclusions[0] || '';
}

function checksFromJobs(jobs) {
  const list = Array.isArray(jobs) ? jobs : [];
  return CHECKS.map((check) => {
    const found = list
      .filter((job) => job && String(job.name || '').includes(check.match))
      .map((job) => String(job.conclusion || ''));
    return { id: check.id, result: fold(found) };
  });
}

module.exports = { CHECKS, checksFromJobs, fold };

if (require.main === module) {
  const file = process.argv[2];
  let jobs = [];
  if (file) {
    try {
      jobs = (JSON.parse(fs.readFileSync(file, 'utf-8')) || {}).jobs || [];
    } catch (err) {
      console.error(`check-status-from-run: cannot read ${file} (${err.message}); every check records as not recorded`);
      jobs = [];
    }
  }
  const checks = checksFromJobs(jobs);
  console.error(`check-status-from-run: ${jobs.length} job(s) read, ${checks.filter((c) => c.result).length} of ${checks.length} checks answered`);
  process.stdout.write(`${JSON.stringify(checks)}\n`);
}
