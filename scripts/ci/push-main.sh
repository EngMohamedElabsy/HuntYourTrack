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

# THE GENERATED ARTIFACTS ARE REBUILT HERE, BEFORE THE COMMIT LEAVES.
# layouts/inline/404.css and frontend/404.html are generated from the stylesheets they inline, so
# every change to system.css, landing.css or the 404 styles makes the copy stale, and the only
# instrument that noticed was the pipeline's --check, after the push. On 27 December that happened
# twice in one hour - a pen patch added tokens to system.css, then an admin stylesheet change - and
# each time it cost a red Page verification run and a round trip to rebuild what nobody owned.
# So the artifact is rebuilt here: it can never be older than the tree it ships with, and the
# pipeline's check becomes a confirmation rather than the discovery.
echo "[push] rebuilding the generated artifacts"
node scripts/ci/inline-404-styles.js >/dev/null
node scripts/build/pages.js >/dev/null
if ! git diff --quiet -- layouts/inline/404.css frontend/404.html; then
  echo "[push] the generated artifacts were stale; committing the rebuild"
  git add layouts/inline/404.css frontend/404.html
  git commit --quiet -m "Rebuild the inlined 404 copy and the page it fills

The inlined 404 stylesheet and frontend/404.html are generated from the stylesheets they inline, so they go stale whenever one of those changes. Rebuilt here by scripts/ci/push-main.sh, which now does this before every push: the artifact is never older than the tree that ships it, and the pipeline's --check confirms rather than discovers."
fi

echo "[push] fetching $remote"
git fetch "$remote" --quiet

if ! git merge-base --is-ancestor "$remote/$branch" HEAD; then
  echo "[push] rebasing onto $remote/$branch"
  git rebase "$remote/$branch"
fi

# The identities this repository refuses on a hand-made commit, in lower case. Kept in step with
# scripts/ci/commit-identity.js and scripts/ci/commit-author-guard.js by tests/commit-identity.test.js.
# EVERY COMMIT ABOUT TO BE PUSHED MUST CARRY THE CANONICAL PAIR EXACTLY. This used to reset a commit
# whose author was the image default or the owner's personal address, and to pass anything else - so a
# lane's patch carrying "EngMohamedelabsy", one letter's case away from his name, landed and looked
# right to everyone but him. A near-miss is worse than a bot name: a bot name is obviously a bot. The
# comparison is exact, so a lowercase first letter, a missing capital E, a hyphen or a space all fail
# here and the message names the sha, the string, and the one command that fixes it.
canonical='EngMohamedElabsy <251619937+EngMohamedElabsy@users.noreply.github.com>'
offenders=$(git log --format='%H|%an <%ae>' "$remote/$branch..HEAD" | while IFS='|' read -r sha ident; do
  [ "$ident" = "$canonical" ] || printf '%s\t%s\n' "$sha" "$ident"
done)

if [ -n "$offenders" ]; then
  echo "[push] refused: these commits do not carry the canonical author exactly:" >&2
  echo "$offenders" | while IFS="$(printf '\t')" read -r sha ident; do
    echo "  $sha  $ident" >&2
  done
  echo "[push] the canonical pair is: $canonical" >&2
  echo "[push] fix with: git rebase $remote/$branch --exec 'git commit --amend --no-edit --reset-author --quiet'" >&2
  echo "[push] (and pin the clone first: node scripts/ci/commit-identity.js)" >&2
  exit 1
fi

# ONE COMMIT, OR SAY SO. The rule is one push, one change, so that a red belongs to something. A
# reset that silently did not take, or a rebase that replayed two commits, can turn that into a
# discovery two minutes after the push instead of a refusal before it - which is what happened on
# 28 December, when a harvest patch and a change to this script went up together. So the count is
# checked here, the list is printed, and more than one commit needs HYT_PUSH_MULTIPLE=1 in so many
# words rather than a person remembering to look.
count=$(git rev-list --count "$remote/$branch..HEAD")
if [ "$count" -gt 1 ] && [ "${HYT_PUSH_MULTIPLE:-}" != "1" ]; then
  echo "[push] refused: this would push $count commits, and the rule is one push, one change so a red belongs to something:" >&2
  git log --format='  %h %s' "$remote/$branch..HEAD" >&2
  echo "[push] push them one at a time, or set HYT_PUSH_MULTIPLE=1 and say why in the report." >&2
  exit 1
fi


# A RED SUITE MAY NOT LEAVE. The node suite and the card-identity guard run here, on the tree about
# to be pushed, and a red refuses the push. On 27 December three checks went red on main at once -
# a failure code raised but not in the catalogue, a second 'Account' label where the test allows one
# guard, and messages.js growing its own initials rule - and every one of them would have been
# caught by this step in the minute before the push instead of by the pipeline after it.
# HYT_PUSH_SKIP_CHECKS=1 overrides the gate for the case where main must move while a known red is
# being fixed. The override prints its own line, so it is visible in the log rather than silent.
if [ "${HYT_PUSH_SKIP_CHECKS:-}" = "1" ]; then
  echo "[push] OVERRIDE: HYT_PUSH_SKIP_CHECKS=1 - the node suite and the card-identity guard did NOT run before this push"
else
  echo "[push] running the card-identity guard and the node suite"
  if ! node scripts/ci/card-identity.js; then
    echo "[push] refused: the card-identity guard is red. Fix it, or push with HYT_PUSH_SKIP_CHECKS=1 and say why." >&2
    exit 1
  fi
  # A FAST SUBSET ON PURPOSE, BECAUSE CI RUNS THE FULL SUITE. The gate first ran all 380 test files
  # and could not finish inside this box's command limit, so it was overridden on its first real use -
  # and a gate that is always overridden is worse than no gate, because the log then says something
  # was checked. So it runs what fits in about a minute and what actually catches the faults that
  # reached main on 27 December: the guards, the catalogue test, and the test files that name a file
  # the diff touches. That last set is derived from the diff rather than hand-listed, because a
  # hand-written list is the fault tests/catalogue-third-copy-retired.test.js exists to catch.
  # CI's two node jobs remain the full suite; this is the fast door, not the proof.
  touched=$(git diff --name-only "$remote/$branch..HEAD" | grep -vE '^$')
  related=$(for f in $touched; do b=$(basename "$f"); grep -rlF --include='*.test.js' --include='*.test.ts' "$b" tests/ 2>/dev/null; done | sort -u)
  set -- tests/failure-catalogue.test.js tests/test-suite-wiring.test.js $related
  # WHAT THIS MACHINE CANNOT RUN IS SKIPPED WITH ITS REASON, NOT PUSHED PAST WITH AN OVERRIDE.
  # A test that needs MySQL or MongoDB cannot pass where neither answers, and asking a person to
  # type HYT_PUSH_SKIP_CHECKS=1 makes the exception the normal path - which is how a real red gets
  # ignored. So the machine is asked first: a port that does not answer skips the files that need
  # it, the skip is printed with the reason it was skipped, and it is never counted as a pass. The
  # capability check is about this machine and never about the change: a test that needs a database
  # is skipped because there is no database, not because the diff looked small.
  db_suites=$(sed -n "s/.*const suites = \[\(.*\)\]\.map.*/\1/p" tests/run-api-if-databases.js | tr ',' '\n' | sed "s/.*'\(.*\)'.*/\1/" | tr -d ' ')
  answers() {
    node -e "const net=require('node:net');const s=net.connect($1,'127.0.0.1');s.setTimeout(700);s.on('connect',()=>{s.destroy();process.exit(0)});s.on('error',()=>process.exit(1));s.on('timeout',()=>{s.destroy();process.exit(1)});" >/dev/null 2>&1
  }
  mysql_up=0
  mongo_up=0
  answers 3306 && mysql_up=1
  answers 27017 && mongo_up=1
  run_list=""
  skip_list=""
  for f in "$@"; do
    base=$(basename "$f")
    if [ "$mysql_up$mongo_up" != "11" ] && printf '%s\n' "$db_suites" | grep -qx "$base"; then
      reason="needs MySQL and MongoDB, and this machine answers on neither 3306 nor 27017"
      [ "$mysql_up" = "1" ] && reason="needs MongoDB, and this machine does not answer on 27017"
      [ "$mongo_up" = "1" ] && reason="needs MySQL, and this machine does not answer on 3306"
      skip_list="$skip_list$f|$reason
"
      continue
    fi
    run_list="$run_list $f"
  done
  skipped=$(printf '%s' "$skip_list" | grep -c '|' 2>/dev/null || true)
  [ -z "$skipped" ] && skipped=0
  if [ -n "$skip_list" ]; then
    echo "[push] SKIPPED WITH REASON - this machine cannot run these, and a skip is never a pass:"
    printf '%s' "$skip_list" | while IFS='|' read -r file reason; do
      [ -n "$file" ] && echo "[push]   $file - $reason"
    done
  fi
  echo "[push] running the guards and $(echo $run_list | wc -w | tr -d ' ') related test file(s), $skipped skipped for want of a service"
  if ! node scripts/ci/card-identity.js; then
    echo "[push] refused: the card-identity guard is red. Fix it, or push with HYT_PUSH_SKIP_CHECKS=1 and say why." >&2
    exit 1
  fi
  if ! node scripts/ci/style-guard.js >/dev/null; then
    echo "[push] refused: style-guard is red. Fix it, or push with HYT_PUSH_SKIP_CHECKS=1 and say why." >&2
    exit 1
  fi
  if ! node scripts/ci/inline-404-styles.js --check >/dev/null; then
    echo "[push] refused: the inlined 404 copy is stale. Fix it, or push with HYT_PUSH_SKIP_CHECKS=1 and say why." >&2
    exit 1
  fi
  if ! node scripts/build/pages.js --check >/dev/null; then
    echo "[push] refused: a page is out of date with its layout. Fix it, or push with HYT_PUSH_SKIP_CHECKS=1 and say why." >&2
    exit 1
  fi
  if [ -z "$(echo $run_list | tr -d ' ')" ]; then
    echo "[push] every related test file needed a service this machine does not have; nothing was run"
  elif ! node --test $run_list; then
    echo "[push] refused: a test that names a file this push touches is red. Fix it, or push with HYT_PUSH_SKIP_CHECKS=1 and say why." >&2
    exit 1
  fi
fi

echo "[push] pushing $count commit(s) to $remote/$branch"
git push "$remote" "$branch"
# THE LOG SAYS WHAT LANDED, EVEN IF THIS PROCESS IS KILLED A SECOND LATER. The push is the one
# irreversible step in this script; a killed run whose output stops at the tests cannot tell a
# reader whether it pushed, and on 28 December exactly that left two commits on main that nobody
# had decided to send together.
echo "[push] pushed $(git rev-parse --short HEAD) to $remote/$branch (remote now $(git rev-parse --short "$remote/$branch" 2>/dev/null || echo unknown))"
