'use strict';
/**
 * Check only the commits introduced by the current pull request or push.
 *
 * The author identifies who wrote a commit; the committer can be GitHub on a web merge. This gate
 * checks the author email and deliberately does not check the committer or scan earlier history.
 *
 *   node scripts/ci/commit-author-guard.js
 */
const { execFileSync } = require('node:child_process');

const APPROVED_AUTHOR_EMAILS = new Set([
  '251619937+engmohamedelabsy@users.noreply.github.com',
  'mohamedelabsy.biz@gmail.com',
  /* The bot's two addresses were on this list until 22 December 2026, which is exactly why a commit
   * authored by github-actions[bot] reached main that night and passed the guard written to stop it:
   * the guard approved the thing it exists to catch. The workflow that made that commit now commits
   * under the owner's identity, so both addresses come out and a bot commit is refused from here on. */
  '112729729+hager678@users.noreply.github.com',
  'arh726002@gmail.com',
  'abdulrahman.masoud.work@gmail.com',
]);

function git(args) {
  return execFileSync('git', args, {
    cwd: process.cwd(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function clean(value) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ');
}

function validSha(value) {
  return /^[0-9a-f]{40}$/i.test(value || '');
}

function main() {
  const event = process.env.GITHUB_EVENT_NAME || '';
  let base;
  let head;

  if (event === 'pull_request') {
    base = process.env.PR_BASE_SHA;
    head = process.env.PR_HEAD_SHA;
  } else if (event === 'push') {
    base = process.env.PUSH_BEFORE_SHA;
    head = process.env.PUSH_AFTER_SHA;
  } else {
    console.log(`commit author guard: no added-commit range for ${event || 'this event'}; skipped`);
    return;
  }

  if (!validSha(base) || !validSha(head)) {
    console.error('commit author guard: missing or invalid base/head SHA; cannot identify only the new commits.');
    process.exitCode = 1;
    return;
  }
  if (/^0+$/.test(base)) {
    console.error('commit author guard: this push has no previous commit, so its added range cannot be bounded safely. Open a pull request for review.');
    process.exitCode = 1;
    return;
  }

  const range = `${base}..${head}`;
  let commits;
  try {
    commits = git(['rev-list', '--reverse', range]).trim().split(/\r?\n/).filter(Boolean);
  } catch (error) {
    console.error(`commit author guard: could not read the commit range ${range}. Ensure the base and head history are fetched, then rerun CI.`);
    process.exitCode = 1;
    return;
  }

  if (!commits.length) {
    console.log(`commit author guard: no new commits in ${range}`);
    return;
  }

  const failures = [];
  for (const sha of commits) {
    let fields;
    try {
      fields = git(['show', '--no-patch', '--format=%H%x00%an%x00%ae', sha]).split('\0');
    } catch (error) {
      console.error(`commit author guard: could not read author metadata for ${sha}`);
      process.exitCode = 1;
      return;
    }
    const commit = clean(fields[0]).trim();
    const authorName = clean(fields[1]).trim();
    const authorEmail = clean(fields[2]).trim();
    if (!APPROVED_AUTHOR_EMAILS.has(authorEmail.toLowerCase())) {
      failures.push({ sha: commit || sha, authorName, authorEmail });
    }
  }

  if (!failures.length) {
    console.log(`commit author guard: ${commits.length} new commit(s) use approved author email(s)`);
    return;
  }

  for (const failure of failures) {
    console.error(`AUTHOR_EMAIL_REJECTED ${failure.sha}: ${failure.authorName} <${failure.authorEmail}>`);
  }
  if (event === 'pull_request') {
    console.error('Fix: set each affected PR commit to the canonical repository author email or an approved bot/teammate email, push the corrected PR branch, and rerun CI.');
  } else {
    console.error('This push is already on main. Do not rewrite main history. Tell the repository owner which new commit failed, and use an approved author email for future commits.');
  }
  process.exitCode = 1;
}

main();
