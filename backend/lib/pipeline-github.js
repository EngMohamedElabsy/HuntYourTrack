'use strict';

/**
 * The GitHub runner: what the workflow did, read back from GitHub itself.
 *
 * The nightly workflow is the other way to run this pipeline. This module asks GitHub for the
 * recent runs of that workflow, the jobs inside the newest one, and the shipped counts recorded at
 * each run's own commit, so the page can show a real history rather than a drawn line.
 *
 * Nothing here is a stub: with a token it returns GitHub's own answer from a token's allowance, and
 * without one it reads the same public endpoints on GitHub's anonymous allowance, saying which
 * variable to set when that allowance is spent. It never invents a run, a date or a count.
 */

const fs = require('fs');
const path = require('path');
const failures = require('./failures');

const WORKFLOW_FILE = 'daily-catalog-sync.yml';
/* HOW LONG A READ IS KEPT, AND WHY IT IS THE WINDOW AND NOT THE VIEW.
 *
 * The workflow fires about once a day, so a fifteen-minute window is generous for the two reads that
 * can change (the page of runs, and the jobs inside the newest one) and costs an idle console two
 * requests a quarter of an hour. A run's counts file is different: it is the file at a commit, and a
 * commit does not change, so it is kept for good and fetched once per run rather than once per
 * fill. Without both of those, a console view cost ten requests - a page of runs, a page of jobs and
 * a counts file per run - which is a sixth of GitHub's anonymous 60-an-hour allowance per view. */
const VIEW_MS = 15 * 60 * 1000;
const CACHE_LIMIT = 400;
const cache = new Map();

/* The config of the checkout, whether it is a clone or a linked worktree.
 *
 * In a linked worktree .git is a file holding "gitdir: <path>", not a directory, so the old read
 * of .git/config threw and this returned nothing - which made the runner's own test red for anyone
 * working in a worktree while green in CI, the one place that matters least. The remote lives in the
 * main repository's config, reached through commondir. */
function gitConfig(root) {
  const dotGit = path.join(root, '.git');
  try {
    const stat = fs.statSync(dotGit);
    if (stat.isDirectory()) return fs.readFileSync(path.join(dotGit, 'config'), 'utf8');
    const pointer = fs.readFileSync(dotGit, 'utf8').match(/^gitdir:\s*(.+)$/m);
    if (!pointer) return null;
    let gitDir = path.resolve(root, pointer[1].trim());
    try {
      const common = fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim();
      if (common) gitDir = path.resolve(gitDir, common);
    } catch (e) { /* not a linked worktree, or no commondir */ }
    return fs.readFileSync(path.join(gitDir, 'config'), 'utf8');
  } catch (e) {
    return null;
  }
}

function repoOf(root) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const raw = pkg.repository && (pkg.repository.url || pkg.repository);
    const m = String(raw || '').match(/github\.com[/:]([^/]+)\/([^/.#]+)/);
    if (m) return m[1] + '/' + m[2];
  } catch (e) { /* no package.json, or no repository field */ }
  const config = gitConfig(root);
  if (config) {
    const m = config.match(/url\s*=\s*\S*github\.com[/:]([^/\s]+)\/([^/.\s]+)/);
    if (m) return m[1] + '/' + m[2];
  }
  return null;
}

function token() {
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || process.env.GITHUB_API_TOKEN || '';
}

/* A SPENT ANONYMOUS ALLOWANCE ON A SERVER WITH NO CREDENTIAL IS A STATE, NOT A PAYMENT ERROR.
 *
 * Without a token the reads come from GitHub's anonymous allowance: 60 requests an hour for the
 * whole deployment, shared with anything else on that address. The card is worth reading without a
 * token, so the runner does read anonymously - but a view used to cost ten requests, which spent an
 * hour's allowance within minutes and left every view answering 402 for the rest of the hour. 402
 * says the caller must pay, and this product has no plan, no credit and no paid tier: the reader was
 * told to pay for something that cannot be paid for, on a server that was missing a variable.
 *
 * Two things keep that from happening. The reads are cached by the view window above rather than per
 * view, and a commit's counts file is kept for good because it cannot change, so an idle console
 * costs a couple of requests a quarter of an hour instead of ten a view. And when the anonymous
 * allowance is spent anyway, the answer is the state this codebase already uses for an optional
 * integration with no credential, the one the job log has always given: `configured: false` and a
 * reason naming the variable, in a 200, with the repository named so the console can say what a
 * token would turn on. A token whose own allowance is spent is still a 402: that one has a reset
 * time, and waiting for it is a real answer. */
const MISSING_TOKEN = 'This server has no GITHUB_TOKEN, so the GitHub runner is reading GitHub\'s public API on the anonymous allowance of 60 requests an hour, and that allowance is spent. Setting GITHUB_TOKEN in the server environment reads this card from a token instead: the workflow\'s runs, their jobs and their logs. Nothing is owed for it.';

/* The raw job log is the one read GitHub will not serve without a token, allowance or no allowance. */
const LOG_NEEDS_TOKEN = 'The raw job log is the one thing GitHub will not serve without a token. Setting GITHUB_TOKEN in the server environment reads it. Runs, their state and their jobs are public and are read without one.';

/* A read with no deadline is how a gate becomes a wall. This is the only call the test suite makes
 * to a host outside the machine, and undici's own defaults leave it open for minutes: a stall in
 * CI then burns the job's whole budget and the browser suite never runs, with nothing named.
 * 10s is far longer than a healthy answer from this API (measured at ~1s) and short enough that a
 * stall is a sentence on the run page instead of a cancelled job. */
const DEFAULT_TIMEOUT_MS = 10000;
function requestTimeoutMs() {
  const set = Number(process.env.GITHUB_API_TIMEOUT_MS);
  return Number.isFinite(set) && set > 0 ? set : DEFAULT_TIMEOUT_MS;
}

async function ask(url, accept) {
  const headers = { Accept: accept || 'application/vnd.github+json', 'User-Agent': 'hunt-yourtrack-admin' };
  const t = token();
  if (t) headers.Authorization = 'Bearer ' + t;
  const ms = requestTimeoutMs();
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(ms)
    : undefined;
  let res;
  try {
    res = await fetch(url, { headers, signal });
  } catch (e) {
    const timedOut = Boolean(e && (e.name === 'TimeoutError' || e.name === 'AbortError'));
    const err = new Error(timedOut
      ? 'GitHub did not answer within ' + ms + 'ms, so nothing was read.'
      : 'GitHub could not be reached: ' + ((e && e.message) || String(e)));
    err.timedOut = timedOut;
    err.status = 0;
    throw err;
  }
  const text = await res.text();
  if (!res.ok) {
    const where = url.replace('https://api.github.com', '');
    const err = new Error('GitHub answered ' + res.status + ' for ' + where + (text ? ': ' + text.slice(0, 200) : ''));
    err.status = res.status;
    /* WHICH FAILURE THIS IS. GitHub reports a spent allowance two ways: 429 for the secondary
     * limit, and 403 with a body that says the rate limit was exceeded for the primary one. Both
     * are the allowance (402 in this API's catalogue, with the reset time and the token to set as
     * the fix); anything else GitHub answers is the other service failing (502). Without this the
     * two arrived as the same sentence with a number in it, and the person reading it could not
     * tell "wait an hour" from "GitHub is broken". */
    err.code = failures.upstreamCode(res.status, text);
    throw err;
  }
  return { text, json: (() => { try { return JSON.parse(text); } catch (e) { return null; } })() };
}

/* The status a caller answers with, given what the reads returned: 200 when they worked, 402 when
 * GitHub's allowance for a configured token is spent, 502 when GitHub itself failed. One function so
 * the three admin routes and the test that proves them cannot disagree about it.
 *
 * A spent anonymous allowance on a server with no credential never reaches this: refused() answers
 * the state MISSING_TOKEN describes, with no `ok: false`, so it is a 200 the console renders rather
 * than a status that accuses the reader of not paying. */
function statusFor(...parts) {
  const failed = parts.find((part) => part && part.ok === false);
  if (!failed) return { status: 200, failed: null };
  return { status: failed.code === 'ALLOWANCE_EXHAUSTED' ? 402 : 502, failed };
}

/* A read that failed, said in the catalogue's words rather than as a sentence with a number in it.
 * The object keeps the shape the console renders (runs, jobs or text plus the reason) and adds the
 * code and the fix, so the caller can answer with a status and the page can still show what it has.
 * It is not `ok: false` in a 200 body for its own sake: the routes that return it answer 402 or 502
 * (backend/routes/admin.api.routes.js). */
function refused(error, shape) {
  const code = failures.isCode(error && error.code) ? error.code : 'UPSTREAM_FAILED';
  /* An allowance that ran out while no credential was configured is not a payment problem: the fix
   * is a variable, not money, and the card can still be read the moment one is set. So it answers
   * the state the console renders (MISSING_TOKEN) instead of the failure envelope, and carries
   * GitHub's own sentence so the reader can see what it said. */
  if (!token() && code === 'ALLOWANCE_EXHAUSTED') {
    return {
      ...shape,
      configured: false,
      reason: MISSING_TOKEN + ' GitHub answered: ' + String((error && error.message) || error || ''),
    };
  }
  return {
    ...shape,
    ok: false,
    code,
    error: String((error && error.message) || error || 'the read failed'),
    fix: failures.CODES[code].fix,
    source: 'backend/lib/pipeline-github.js',
  };
}

/* A read kept for `ttl`; a key that cannot change passes Infinity. Only a read that returned is
 * kept, so a failure is asked again next time rather than cached into a state the page cannot leave. */
async function cached(key, fn, ttl) {
  const keep = ttl === undefined ? VIEW_MS : ttl;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < keep) return hit.value;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > CACHE_LIMIT) {
    /* the oldest key goes first: the counts files are the only entries that never expire, and the
     * newest runs are the ones a console asks about */
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return value;
}

/** The last few runs of the workflow, newest first. */
async function runs(root, limit) {
  const repo = repoOf(root);
  if (!repo) return { configured: false, reason: 'This checkout names no GitHub repository in package.json, so there is nothing to ask.', runs: [] };
  const want = Math.min(Math.max(limit || 8, 1), 20);
  try {
    const body = await cached('runs:' + repo + ':' + want, async () => {
      const out = await ask(`https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW_FILE}/runs?per_page=${want}`);
      return out.json;
    });
    const list = body && Array.isArray(body.workflow_runs) ? body.workflow_runs : [];
    return {
      configured: true,
      repo,
      workflow: WORKFLOW_FILE,
      runs: list.map((r) => ({
        id: r.id,
        number: r.run_number,
        event: r.event,
        status: r.status,
        conclusion: r.conclusion,
        branch: r.head_branch,
        sha: r.head_sha,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        url: r.html_url,
      })),
      token: Boolean(token()),
      ok: true,
      note: (list.length ? `Read from GitHub, ${list.length} run(s) of ${WORKFLOW_FILE}.` : `GitHub has no run of ${WORKFLOW_FILE} yet.`)
        + (token() ? '' : ' Read without a token, on the anonymous allowance; a token reads the raw job log as well.'),
    };
  } catch (e) {
    return refused(e, { configured: true, repo, runs: [] });
  }
}

/** The jobs and their steps inside one run. */
async function jobs(root, runId) {
  const repo = repoOf(root);
  if (!repo || !runId) return { configured: false, jobs: [], reason: 'This needs a GitHub repository and a run id.' };
  try {
    const body = await cached('jobs:' + repo + ':' + runId, async () => {
      const out = await ask(`https://api.github.com/repos/${repo}/actions/runs/${runId}/jobs?per_page=20`);
      return out.json;
    });
    const list = body && Array.isArray(body.jobs) ? body.jobs : [];
    return {
      configured: true,
      ok: true,
      jobs: list.map((j) => ({
        id: j.id,
        name: j.name,
        status: j.status,
        conclusion: j.conclusion,
        startedAt: j.started_at,
        completedAt: j.completed_at,
        url: j.html_url,
        steps: (j.steps || []).map((s) => ({ number: s.number, name: s.name, status: s.status, conclusion: s.conclusion })),
      })),
    };
  } catch (e) {
    return refused(e, { configured: true, jobs: [] });
  }
}

/** One job's log, as GitHub serves it: plain text. */
async function jobLog(root, jobId) {
  const repo = repoOf(root);
  if (!repo || !jobId) return { configured: false, text: '', reason: 'This needs a GitHub repository and a job id.' };
  if (!token()) return { configured: false, repo, text: '', reason: LOG_NEEDS_TOKEN };
  try {
    const out = await ask(`https://api.github.com/repos/${repo}/actions/jobs/${jobId}/logs`, 'application/vnd.github+json');
    return { configured: true, ok: true, text: String(out.text || '').slice(-40000) };
  } catch (e) {
    return refused(e, { configured: true, text: '' });
  }
}

/**
 * The counts recorded at each run's own commit.
 *
 * The run commits the projection it produced, so the counts file at that commit is what the site
 * served after that run. Reading it back gives a real history: one reading per run, with the date
 * GitHub recorded for that run. A run whose commit has no counts file is left out rather than
 * filled in.
 */
async function history(root, limit) {
  const list = await runs(root, limit || 8);
  if (!list.configured || !list.runs.length) return Object.assign({}, list, { history: [] });
  const repo = list.repo;
  const out = [];
  for (const run of list.runs) {
    if (!run.sha) continue;
    try {
      // eslint-disable-next-line no-await-in-loop
      const body = await cached('counts:' + repo + ':' + run.sha, async () => {
        const res = await ask(`https://api.github.com/repos/${repo}/contents/frontend/data/counts.json?ref=${run.sha}`);
        if (!res.json || !res.json.content) return null;
        return JSON.parse(Buffer.from(res.json.content, 'base64').toString('utf8'));
      }, Infinity);
      if (!body) continue;
      out.push({
        runId: run.id,
        number: run.number,
        at: run.createdAt,
        conclusion: run.conclusion,
        counts: { courses: body.courses, providers: body.providers, internships: body.internships, jobs: body.jobs, localisations: body.localisations, trackFamilies: body.trackFamilies },
        generated: body.generated || null,
      });
    } catch (e) {
      // a commit without the file is not a reading; say nothing rather than a zero
    }
  }
  return Object.assign({}, list, { history: out.sort((a, b) => (a.at < b.at ? -1 : 1)) });
}

module.exports = { statusFor, runs, jobs, jobLog, history, repoOf, token, ask, VIEW_MS };
