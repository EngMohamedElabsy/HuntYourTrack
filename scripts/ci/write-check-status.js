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
 * Each check carries more than its verdict, because the console draws a state rather than
 * explaining one: the time it finished, how long it took, the address of its job log, and
 * the last twenty verdicts. The history is merged into what the file already held, so a
 * check that fails one run in five shows it without anyone reading a sentence about it.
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

/* Four states, and no more.
 *
 * The research behind this row looked at eight products that publish the same kind of thing -
 * GitHub's Actions and its status page, Vercel, Cloudflare, AWS Health, Datadog and a
 * statuspage.io example - and four is where they converge. GitHub's API can express eight; no
 * screen shows them, because a reader has to tell a state apart at a glance and eight colours is
 * a legend.
 *
 *   success                                    -> passed
 *   failure                                    -> failed
 *   in_progress, queued, waiting, requested    -> running   (queued is running that has not begun)
 *   cancelled, timed_out, skipped, stale, none -> skipped   (a run that did not decide anything)
 *
 * Nothing is invented: a value this file does not recognise folds to skipped, the state that
 * claims the least. It never folds to passed.
 */
function normalise(result) {
  const value = String(result || '').trim().toLowerCase();
  if (value === 'success') return 'passed';
  if (value === 'failure') return 'failed';
  if (value === 'in_progress' || value === 'queued' || value === 'waiting' || value === 'requested' || value === 'pending') return 'running';
  return 'skipped';
}

/* How many runs of each check the strip keeps. Twenty reads as a trend at a glance and still
   fits on one row; fewer looks like a coincidence and more turns into noise. */
const HISTORY_LIMIT = 20;

/* The job names in ci.yml are numbered, and the number is the order the gate reads them in.
   The console lists the checks in that same order, so the number is what maps one to the other.
   Nothing is matched on a job's wording, which changes; only on the digit it is filed under. */
const BY_NUMBER = ['changes', 'code-standards', 'security-audit', 'browser-suites', 'team-metrics',
  'quality-gate-signoff', 'data-path', 'node-tests', 'full-mode-boot'];

/* A run has several jobs under "3." - one per shard - so the aggregate is the one whose log a
   reader wants; the shards are steps inside it. */
function jobFor(id, jobs) {
  const matches = jobs.filter((job) => {
    const m = /^\D*?(\d)\./.exec(String(job.name || ''));
    return m && BY_NUMBER[Number(m[1])] === id;
  });
  if (!matches.length) return null;
  if (id === 'browser-suites') {
    const aggregate = matches.find((job) => /Smoke Suite/i.test(String(job.name || '')));
    if (aggregate) return aggregate;
  }
  return matches[0];
}

function millisBetween(from, to) {
  const a = Date.parse(from || '');
  const b = Date.parse(to || '');
  if (isNaN(a) || isNaN(b) || b < a) return null;
  return b - a;
}

/* One entry for the strip. It carries the verdict and when it was decided, which is everything
   a tick has to say; the log address stays on the newest result rather than twenty deep. */
function entry(at, result) {
  return { at: at || null, result };
}

function build(now, previous, jobs, smoke) {
  const reported = JSON.parse(process.env.CHECKS || '[]');
  const byId = {};
  for (const row of reported) byId[String(row.id)] = row.result;
  const jobList = Array.isArray(jobs) ? jobs : [];
  const prior = {};
  if (previous && Array.isArray(previous.checks)) {
    for (const check of previous.checks) prior[String(check.id)] = check;
  }
  const smokeRun = smoke && typeof smoke === 'object' ? smoke : null;

  return {
    /* The run this describes, and when it finished. The page prints both. */
    runAt: now,
    runId: process.env.GITHUB_RUN_ID || null,
    runUrl: process.env.GITHUB_RUN_ID && process.env.GITHUB_REPOSITORY
      ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : null,
    commit: process.env.GITHUB_SHA || null,
    branch: process.env.GITHUB_REF_NAME || null,
    historyLimit: HISTORY_LIMIT,
    checks: CHECKS.map((check) => {
      const result = normalise(byId[check.id]);
      const job = jobFor(check.id, jobList);
      const fromSmoke = check.id === 'stack-smoke' && smokeRun ? smokeRun : null;
      const durationMs = job ? millisBetween(job.started_at, job.completed_at)
        : (fromSmoke ? millisBetween(fromSmoke.started_at, fromSmoke.completed_at) : null);
      const logUrl = job ? (job.html_url || null) : (fromSmoke ? (fromSmoke.html_url || null) : null);
      /* When it finished, from the job itself. A check this run did not report has no time of its
         own, and the strip says so rather than borrowing the run's. */
      const at = job && job.completed_at ? job.completed_at
        : (fromSmoke && fromSmoke.completed_at ? fromSmoke.completed_at : null);
      /* The strip is merged, not rebuilt: a fresh file would only ever hold one tick. A run that
         reported nothing for this check adds no tick - an absence is not a verdict. */
      /* The browser check is the aggregate job, and the aggregate only summarises: its own log
         says a shard failed, never what broke. So the excerpt is taken from the first shard that
         failed, and the record says how many others did too - the row still reports the check's
         state from the aggregate, because that is the check; only the excerpt's source moves. */
      let excerptSource = null;
      if (check.id === 'browser-suites' && result === 'failed') {
        const shards = jobList.filter((j) => /shard \d+ of \d+/i.test(String(j.name || '')) && normalise(j.conclusion) === 'failed');
        if (shards.length) {
          const first = shards[0];
          excerptSource = {
            name: first.name || null,
            url: first.html_url || null,
            others: shards.length - 1
          };
        }
      }
      const before = prior[check.id] && Array.isArray(prior[check.id].history) ? prior[check.id].history : [];
      /* Written twice for one run - a re-run of this job, or a hand-run of the script - must not
         draw the same run twice: the newest entry is compared before anything is added. */
      const last = before.length ? before[before.length - 1] : null;
      const already = last && last.at && at && last.at === at;
      /* A running check has not decided anything yet, so it draws no tick: the row's own mark
         carries "running", and the strip carries only what a run answered. */
      const history = (result === 'running' || already ? before.slice() : before.concat([entry(at, result)]))
        .slice(-HISTORY_LIMIT);
      return {
        id: check.id,
        name: check.name,
        /* The job this check is, as the pipeline names it, and when it started: the panel a
           reader opens under the row says which job it was. */
        jobName: job ? (job.name || null) : (check.id === 'stack-smoke' ? 'Stack smoke' : null),
        startedAt: job ? (job.started_at || null) : (fromSmoke ? (fromSmoke.started_at || null) : null),
        result,
        ranAt: at,
        durationMs,
        logUrl,
        excerptSource,
        history
      };
    })
  };
}

function serialise(record) {
  return JSON.stringify(record, null, 2) + '\n';
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    return null;
  }
}

/* The tail of a failing job's log, fetched here rather than in the browser: the page has no
 * token and must never need one, and this job already runs inside Actions with its own. Forty
 * lines or four kilobytes, whichever comes first, for the most recent failing run only - enough
 * to see what broke, bounded so the file does not grow with every bad night. */
const EXCERPT_LINES = 40;
const EXCERPT_BYTES = 4096;

async function logTail(repo, logUrl, token) {
  /* The job page's address is /actions/runs/<run>/job/<id> - job, singular. */
  const match = /\/jobs?\/(\d+)/.exec(String(logUrl || ''));
  if (!repo || !match || !token) return null;
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/actions/jobs/${match[1]}/logs`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
      redirect: 'follow'
    });
    if (!res.ok) return null;
    const text = await res.text();
    const all = text.split(/\r?\n/).map((line) => line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z\s?/, ''));
    /* The failing step, not the job. A job log is mostly setup: the runner image, the caches, the
       checkout. The step that failed is the part with the answer, and it is the section that ends
       at the first ##[error] - so the excerpt runs from the ##[group]Run that opened that section
       to the error line, and then keeps the last of it. If there is no such section the whole log
       is used, which is what a job that died before running a step looks like. */
    const errorAt = all.findIndex((line) => /##\[error\]/.test(line));
    let start = 0;
    if (errorAt >= 0) {
      for (let i = errorAt; i >= 0; i -= 1) {
        if (/##\[group\]Run /.test(all[i])) { start = i; break; }
      }
    }
    const section = all.slice(start, errorAt >= 0 ? errorAt + 1 : all.length).filter((line) => line.trim());
    let tail = section.slice(-EXCERPT_LINES).join('\n');
    if (tail.length > EXCERPT_BYTES) tail = tail.slice(-EXCERPT_BYTES);
    return tail || null;
  } catch (error) {
    return null;
  }
}

async function attachExcerpts(record) {
  const repo = process.env.GITHUB_REPOSITORY || '';
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
  await Promise.all(record.checks.map(async (check) => {
    /* A passing check has nothing to excerpt; a failing one gets the tail, or null when the fetch
       did not answer - the panel says the excerpt is unavailable rather than that nothing failed. */
    const url = (check.excerptSource && check.excerptSource.url) || check.logUrl;
    check.excerpt = check.result === 'failed' ? await logTail(repo, url, token) : null;
  }));
  return record;
}

function main() {
  return run();
}

async function run() {
  const now = process.env.CHECK_STATUS_AT || new Date().toISOString();
  const previous = fs.existsSync(OUT) ? readJson(OUT) : null;
  const jobs = process.env.CHECK_JOBS_FILE ? (readJson(process.env.CHECK_JOBS_FILE) || {}).jobs : [];
  const smoke = process.env.CHECK_SMOKE_JSON ? JSON.parse(process.env.CHECK_SMOKE_JSON) : null;
  const record = await attachExcerpts(build(now, previous, jobs, smoke));
  const text = serialise(record);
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
  const counts = record.checks.reduce((acc, c) => {
    acc[c.result] = (acc[c.result] || 0) + 1;
    return acc;
  }, {});
  console.log(`wrote ${OUT}: ${JSON.stringify(counts)}`);
  return 0;
}

if (require.main === module) main().then((code) => process.exit(code));

module.exports = { CHECKS, build, normalise, serialise, logTail };
