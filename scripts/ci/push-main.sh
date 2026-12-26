#!/bin/sh
# Land the commits on this branch onto main, with the identity this repository requires.
#
# WHY THIS EXISTS. The identity was corrected by hand on every landing tonight: a lane's clone was
# configured with the owner's personal address, a cherry-pick preserved it, and each commit was fixed
# with `git commit --amend --reset-author` before the push. A reset that happens every time is not a
# safeguard - it hides the fault from the guard, because a commit corrected before the push is a
# commit the guard never refuses. scripts/ci/commit-identity.js pins the clone, but it is wired to
# `npm run prepare`, which only runs where dependencies are installed, and the clone making the
# commits is not necessarily that clone.
#
# So the pin and the check live here, at the moment the commits leave:
#   1. pin the clone's identity (no-op when it is already right, and it never overwrites an approved
#      teammate's address);
#   2. fetch and rebase onto origin/main, so the push is a fast-forward over the recorder's commits;
#   3. if any commit about to be pushed carries an identity this repository refuses - the image's
#      agent@instinct.com default, or the owner's personal address on a commit somebody made - reset
#      those commits' authors to the canonical pair. This is safe here and only here: the commits are
#      not on main yet, so nothing public is rewritten;
#   4. push.
#
# ONE PUSH AT A TIME, AND WAIT FOR ITS RUN TO START, NOT MERELY TO EXIST. GitHub keeps one pending
# run per concurrency group: cancel-in-progress false stops a newer run cancelling a RUNNING job, but
# a newer PENDING run still replaces an older PENDING one. On 26 December three pushes inside two
# minutes cancelled the queued CI runs for b2167d0e7e and d55bea95e8 - both heads got a deploy
# verdict and will never get a CI verdict. So after this script returns: wait until the run for the
# new head shows a job in progress, and only then consider the next push.
#
# Usage: sh scripts/ci/push-main.sh [remote] [branch]
#   GIT_ASKPASS must be set by the caller where the remote needs credentials.
set -e

remote=${1:-origin}
branch=${2:-main}
root=$(git rev-parse --show-toplevel)
cd "$root"

echo "[push] pinning the clone's identity"
node scripts/ci/commit-identity.js

echo "[push] fetching $remote"
git fetch "$remote" --quiet

if ! git merge-base --is-ancestor "$remote/$branch" HEAD; then
  echo "[push] rebasing onto $remote/$branch"
  git rebase "$remote/$branch"
fi

# The identities this repository refuses on a hand-made commit, in lower case. Kept in step with
# scripts/ci/commit-identity.js and scripts/ci/commit-author-guard.js by tests/commit-identity.test.js.
wrong=$(git log --format='%H %ae' "$remote/$branch..HEAD" | awk '{
  e = tolower($2);
  if (e == "agent@instinct.com" || e == "mohamedelabsy.biz@gmail.com") print $1;
}')

if [ -n "$wrong" ]; then
  echo "[push] resetting the author of $(echo "$wrong" | wc -l | tr -d ' ') commit(s) that carry a refused identity"
  git rebase "$remote/$branch" --exec 'git commit --amend --no-edit --reset-author --quiet'
fi

echo "[push] pushing to $remote/$branch"
git push "$remote" "$branch"
