#!/usr/bin/env node
'use strict';
/**
 * Record the result of this pipeline run where the admin console can read it.
 *
 * The console's Test section lists the checks this repository runs and what each one
 * last answered. It cannot ask GitHub at page load: that needs a token on the server,
 * and a token is a credential to leak and a rate limit that makes the page lie at the
 * moment somebody is reading it. So the pipeline writes the answer down once, into
 * frontend/data/check-status.json, and the page reads the file.
 *
 * The file carries the time of the run it describes, and the page prints that time. A
 * stale file has to look stale: this is a page that must never say "all passing now".
 *
 * The ten checks are the nine numbered job groups in .github/workflows/ci.yml plus the
 * stack smoke in stack-smoke.yml. Nothing here is invented: if a job is renamed, this
 * file is renamed with it, and a check that did not run says so instead of passing.
 *
 *   CHECKS='[{"id":"node-tests","result":"success"}]' node scripts/ci/write-check-status.js
 *   node scripts/ci/write-check-status.js --check    # fails when the file is stale
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.dirname(path.dirname(__dirname));
const OUT = path.join(ROOT, 'frontend', 'data', 'check-status.json');

/* What each check verifies, in the words a reader of the console needs. */
const CHECKS = [
  { id: 'changes', name: 'Which paths changed', verifies: 'reads the diff and decides which of the other checks this run has to do' },
  { id: 'code-standards', name: 'Architecture & Asset Standards', verifies: 'the file layout, the asset sizes and the rendered diagrams' },
  { id: 'security-audit', name: 'Security & Zero-Contamination', verifies: 'no secret, no foreign host and no stray origin in the tree' },
  { id: 'browser-suites', name: 'Every page in a real browser', verifies: 'each page loads and draws in Chromium at desktop and phone widths' },
  { id: 'team-metrics', name: 'Team Velocity & Deadline Monitor', verifies: 'the sprint board, the deadlines and the velocity figures' },
  { id: 'quality-gate-signoff', name: 'Executive Quality Gate', verifies: 'the quality dashboard and the sign-off it produces' },
  { id: 'data-path', name: 'Data Path', verifies: 'the export from the database into frontend/data' },
  { id: 'node-tests', name: 'Node test suite', verifies: 'the unit and route tests that need no browser' },
  { id: 'full-mode-boot', name: 'Full-mode boot', verifies: 'a clean schema, seeded, serving pages against a real database' },
  { id: 'stack-smoke', name: 'Image, stack and numbers', verifies: 'the container image builds, the stack starts and the counts agree' }
];

/* A result GitHub did not report is not a pass. */
function normalise(result) {
  const value = String(result || '').trim().toLowerCase();
  if (value === 'success') return 'passed';
  if (value === 'failure' || value === 'timed_out' || value === 'startup_failure') return 'failed';
  if (value === 'cancelled') return 'cancelled';
  if (value === 'skipped') return 'skipped';
  return 'not recorded';
}

function build(now) {
  const reported = JSON.parse(process.env.CHECKS || '[]');
  const byId = {};
  for (const row of reported) byId[String(row.id)] = row.result;
  return {
    /* The run this describes, and when it finished. The page prints both. */
    runAt: now,
    runId: process.env.GITHUB_RUN_ID || null,
    runUrl: process.env.GITHUB_RUN_ID && process.env.GITHUB_REPOSITORY
      ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : null,
    commit: process.env.GITHUB_SHA || null,
    branch: process.env.GITHUB_REF_NAME || null,
    checks: CHECKS.map((check) => ({
      id: check.id,
      name: check.name,
      verifies: check.verifies,
      result: normalise(byId[check.id])
    }))
  };
}

function serialise(record) {
  return JSON.stringify(record, null, 2) + '\n';
}

function main() {
  const now = process.env.CHECK_STATUS_AT || new Date().toISOString();
  const text = serialise(build(now));
  if (process.argv.includes('--check')) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (current !== text) {
      console.error('frontend/data/check-status.json is stale: run node scripts/ci/write-check-status.js');
      return 1;
    }
    console.log(`check-status.json matches ${CHECKS.length} checks`);
    return 0;
  }
  fs.writeFileSync(OUT, text);
  const counts = build(now).checks.reduce((acc, c) => {
    acc[c.result] = (acc[c.result] || 0) + 1;
    return acc;
  }, {});
  console.log(`wrote ${OUT}: ${JSON.stringify(counts)}`);
  return 0;
}

if (require.main === module) process.exit(main());

module.exports = { CHECKS, build, normalise, serialise };
