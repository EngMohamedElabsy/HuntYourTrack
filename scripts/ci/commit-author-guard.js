'use strict';
/**
 * Check only the commits introduced by the current pull request or push.
 *
 * The author identifies who wrote a commit; the committer can be GitHub on a web merge. This gate
 * checks the author name and email of each new commit and deliberately does not check the
 * committer or scan earlier history.
 *
 * The repository has one owner identity, and it is checked as a pair rather than as an address:
 * a commit that carries the owner's noreply address under some other name is refused, because the
 * name is the part a reader of the repository sees. Two teammates who write and push their own
 * commits are approved by address alone.
 *
 * There is one exception, and it is a consequence rather than a decision: GitHub writes the
 * account's primary address as the AUTHOR of every merge made through the API, with
 * GitHub <noreply@github.com> as the committer. A guard that refused that would refuse the merge
 * that lands it, so the personal address is allowed as an author only on a MERGE whose committer is
 * GitHub's noreply. The committer alone used to be enough, and that was too wide: a commit relayed
 * through a push route whose committer is GitHub passed with the personal address on it, which is
 * how seven such commits reached a branch on 24 December and were corrected by hand instead of
 * refused here. A commit that is not a merge is a commit somebody made, whoever committed it.
 *
 *   node scripts/ci/commit-author-guard.js
 */
const { execFileSync } = require('node:child_process');

/* The owner's one identity, 23 December 2026: his account name and his account's noreply address,
 * which is the pair the rewritten history carries on all 5,315 commits. Before this the list
 * approved four owner addresses as bare emails, so a commit could reach main under a name nobody
 * chose - "Mohamed Elabsy", "EngMohamedelabsy", "Mohamed Yasser Elabsy" and the personal gmail
 * address all passed. The gmail address is not on this list: it appears on main only because GitHub
 * writes it as the author of an API merge, not because anyone commits with it. */
const CANONICAL_AUTHOR_NAME = 'EngMohamedElabsy';
const CANONICAL_AUTHOR_EMAIL = '251619937+EngMohamedElabsy@users.noreply.github.com';

/* Teammates who write and push their own commits. Their addresses are approved as addresses, since
 * their names are theirs to spell. */
/* GitHub's own committer identity on a web or API merge. */
const GITHUB_COMMITTER_EMAIL = 'noreply@github.com';

/* The owner's personal addresses: allowed as an author only on a merge GitHub committed. The second
   one has no commit on main (checked 24 December: 0 authored by it) and is kept in the same rule
   rather than dropped, because it is the same mailbox shape as the first - if it turns out to belong
   to somebody else, it comes out of here and is approved by name for that person instead. */
const OWNER_PRIMARY_EMAILS = new Set([
  'mohamedelabsy.biz@gmail.com',
  'eng.mohamedelabsy@gmail.com',
]);

const APPROVED_TEAMMATE_EMAILS = new Set([
  '112729729+hager678@users.noreply.github.com',
  'arh726002@gmail.com',
  'abdulrahman.masoud.work@gmail.com',
]);

/* THE CANONICAL PAIR IS COMPARED EXACTLY, CASE INCLUDED, because a near-miss is worse than a bot
   name: a bot name is obviously a bot, and "EngMohamedelabsy" looks like the owner getting his own
   name wrong. On 27 December a lane's patch carried exactly that spelling - lowercase e - and this
   guard passed it, because the name was compared case-insensitively and the canonical address was
   stored in lower case. Every variant a clone can produce is refused by the same exact comparison:
   a lowercase first letter, a missing capital E, a hyphen, a space. The refusal names the string,
   so the fix is to reset the author rather than to guess what is wrong. */
function isApprovedAuthor(authorName, authorEmail, committerEmail, isMerge) {
  if (authorEmail === CANONICAL_AUTHOR_EMAIL) {
    return authorName === CANONICAL_AUTHOR_NAME;
  }
  const email = authorEmail.toLowerCase();
  if (OWNER_PRIMARY_EMAILS.has(email)) {
    /* THE EXCEPTION IS FOR THE MERGE GITHUB MAKES, AND ONLY THAT MERGE.
       It used to be the committer alone, and that was too wide: a commit authored with the personal
       address and relayed through a push route whose committer is GitHub passed the guard, which is
       exactly how seven commits on 24 December reached a branch carrying an address this repository
       refuses - each corrected by hand, none of them caught here. A GitHub-committed MERGE is the
       one case that cannot be refused, because refusing it refuses the merge that lands it. A
       GitHub-committed commit that is not a merge is a commit somebody made, and it is refused. */
    return committerEmail.toLowerCase() === GITHUB_COMMITTER_EMAIL && isMerge === true;
  }
  return APPROVED_TEAMMATE_EMAILS.has(email);
}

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
      fields = git(['show', '--no-patch', '--format=%H%x00%an%x00%ae%x00%cn%x00%ce%x00%P', sha]).split('\0');
    } catch (error) {
      console.error(`commit author guard: could not read author metadata for ${sha}`);
      process.exitCode = 1;
      return;
    }
    const commit = clean(fields[0]).trim();
    const authorName = clean(fields[1]).trim();
    const authorEmail = clean(fields[2]).trim();
    const committerName = clean(fields[3]).trim();
    const committerEmail = clean(fields[4]).trim();
    const parents = clean(fields[5] || '').trim().split(/\s+/).filter(Boolean);
    if (!isApprovedAuthor(authorName, authorEmail, committerEmail, parents.length > 1)) {
      failures.push({ sha: commit || sha, authorName, authorEmail, committerName, committerEmail });
    }
  }

  if (!failures.length) {
    console.log(`commit author guard: ${commits.length} new commit(s) use an approved author identity`);
    return;
  }

  for (const failure of failures) {
    console.error(`AUTHOR_IDENTITY_REJECTED ${failure.sha}: ${failure.authorName} <${failure.authorEmail}> committed by ${failure.committerName} <${failure.committerEmail}>`);
  }
  if (event === 'pull_request') {
    console.error('Fix: set each affected PR commit to the canonical repository author (EngMohamedElabsy <251619937+EngMohamedElabsy@users.noreply.github.com>) or an approved teammate email, push the corrected PR branch, and rerun CI.');
  } else {
    console.error('This push is already on main. Do not rewrite main history. Tell the repository owner which new commit failed, and use an approved author email for future commits.');
  }
  process.exitCode = 1;
}

main();
