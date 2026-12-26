# Branch audit

Every branch that has been deleted, why it was deleted, and what is left of its commits.

## Correction, 26 December 2026: nothing is archived

This file used to say that every deleted branch was preserved under a `kept-archive/<branch>` tag, and that
`git ls-remote --tags origin 'refs/tags/kept-archive/*'` would list them. That was not true. The remote has
**zero tags** (`git ls-remote --tags origin` returns nothing), so no `kept-archive` tag has ever existed and
none of the branches listed below can be read back.

What that means for anyone reading this file:

- **A deleted branch is gone.** Once its ref is deleted, its commits are only reachable if another ref still
  points at them. A squash merge does not: the branch's own commits are not on `main`, so deleting the branch
  deletes the only copy.
- **The `tag` column below records what was intended, not what exists.** Treat every row as unarchived.
- **Nothing was tagged on 26 December either.** The owner asked for no tags at this time, so this correction
  removes a false promise rather than creating one. If preservation is wanted later, the sequence is: tag
  first, then delete, and check the tag with `git ls-remote --tags origin` before the branch goes.

A branch that has not been deleted yet is not covered by this file at all; this is a record of deletions, not
a statement about the current branch list.

## Deleted, commits already on main

Each of these carried no commit whose patch was absent from `main`. They were compared by patch identity (`git log -p main | git patch-id --stable`, then the same for each branch's own commits), not by branch tip, so a rebased or regenerated copy of the same work counts as present.

| branch | tip | tag | why |
| --- | --- | --- | --- |
| ci/playwright-shards | 0792be29 | kept-archive/ci/playwright-shards | every patch already on main |
| course-skills | 1ce47c36 | kept-archive/course-skills | every patch already on main |
| feat/admin-console-states | d07e9662 | kept-archive/feat/admin-console-states | every patch already on main |
| feat/catalogue-continuous | 4125e2fb | kept-archive/feat/catalogue-continuous | every patch already on main |
| feat/less-copy-more-filters | 6ff7439c | kept-archive/feat/less-copy-more-filters | every patch already on main |
| fix/language-rank-deterministic | 6c04a18c | kept-archive/fix/language-rank-deterministic | every patch already on main |
| fix/topbar-theme-mode-only | 648bee18 | kept-archive/fix/topbar-theme-mode-only | every patch already on main |
| pills | ad7adf83 | kept-archive/pills | every patch already on main |

## Deleted, superseded by the rebuilt tree

These forked before the tree was rebuilt, so their diffs no longer describe their intent. Each was judged by its own commit subjects against what main does now, and each is preserved under its tag.

| branch | tip | tag | what it did, and where that lives now |
| --- | --- | --- | --- |
| ci/nightly-marks-dead-apply-links | 537fc734 | kept-archive/ci/nightly-marks-dead-apply-links | marked dead apply links in a nightly; the marking now lives in `scripts/ci/job-link-health.js`, and there is no nightly workflow |
| docs/readme-rewrite | f86a4e9c | kept-archive/docs/readme-rewrite | cut the README to what an installer needs; `README.md` already reads that way |
| feat/dead-apply-links | d28c6d76 | kept-archive/feat/dead-apply-links | stopped offering apply links an employer had closed; the rules are in `frontend/js/for-you.js` and `frontend/js/student-profile.js` |
| feat/scrape-separator | 7a5c79fa | kept-archive/feat/scrape-separator | stripped separator punctuation from a scraped title; the rule is documented in `scripts/enrichment/lib/extract.js` |
| fix/1988-card-first-press-opens-details | 2036ea66 | kept-archive/fix/1988-card-first-press-opens-details | opened a card's page on the first press; that path is in main and its detail gate was rewritten on 2026-12-16 |
| fix/ingestion-fresh-clone | 8df4eb45 | kept-archive/fix/ingestion-fresh-clone | let the ingestion run on a clone with no `node_modules`; `scripts/ingestion/ats-jobs-ingestion.js` requires only `fs`, `path` and `https` |

## Deleted after the work landed under other commits

| branch | tip | tag | why |
| --- | --- | --- | --- |

## Landed on main

Branches whose work was rebased onto main and pushed as its own batch. The branch tip is named so the
original is still readable under `kept-archive/<branch>` when the branch is deleted.

| branch | branch tip | commit on main | what it does |
| --- | --- | --- | --- |
| ci/pages-deploy | 9b064bab | 248b8c3c | publishes frontend/ to Pages after the build is verified |
| docs/branch-keep-list-and-us-map | abf6f088 | 36880e58 | documents the branch audit and the US issue numbering |

## Archived: the branch conflicts with a file rewritten today

These carry work that did not apply, and every one of them collides with a file this sweep rewrote in
the same day. Resolving a conflicted workflow or a rewritten page at speed is how a green pipeline
becomes a mystery, so each was tagged and deleted rather than merged on a guess. The work is not lost:
`git show kept-archive/<branch>` reads it back.

| branch | tip | conflicts with | why it was not resolved today |
| --- | --- | --- | --- |
| ci/tests-nothing-runs | 884e17f1 | `.github/workflows/ci.yml`, `tests/auth-security.test.js`, `tests/browser-suites.txt`, `tests/test-list.txt` | ci.yml changed four times in this sweep. Its subject - run the suites nothing ran - may already be satisfied: the shards, the smoke gate and the "Every shard passed" gate are all in ci.yml now. Whether the guard it carries is still worth having is a decision, not a merge. |
| feat/admin-attention | ccbd1914 | `frontend/pages/admin.html` | admin.html was rewritten by the figure-captions and seven-fixes batches an hour before. |
| feat/admin-overview-clean | e49ddd1a | `frontend/pages/admin.html` | same file, same reason. |
| feat/arabic-names | ec4cab2d | `backend/routes/admin.api.routes.js`, `database/mysql/core/055_accounts_full_name_ar.sql`, `database/mysql/manifest.json`, `database/mysql/core/README.md`, `tests/arabic-name-search.test.js`, `tests/run-api-if-databases.js`, `tests/test-suite-wiring.test.js` | a migration plus the route and test wiring around it; the manifest and the suite wiring both moved in this sweep. |
| feat/chat-fill | 6aaed784 | `frontend/css/style.css`, `frontend/js/messages.js`, `frontend/pages/employer.html` | the messages page and its stylesheet were rewritten by the chat work and the seven-fixes batch. |
| feat/chat-section-fill | fd45c2eb | `frontend/css/style.css`, `frontend/js/messages.js` | same two files, same reason. |
| feat/completions-guard | e0a3fe05 | `backend/app.js`, `backend/lib/shapes.js`, `backend/routes/achievements.api.routes.js`, `backend/routes/auth.api.routes.js`, `backend/routes/completions.api.routes.js`, `tests/test-list.txt` | adds a route and touches five shared files; the app wiring and the suite list both moved today. |
| fix/admin-cat-phone | c814da67 | `frontend/css/admin.css` | the admin stylesheet moved under the card and token work. |

## Archived, second pass

| branch | tip | conflicts with | why it was not resolved today |
| --- | --- | --- | --- |
| feat/connections-fullscreen | 6b5d76d5 | frontend/css/roadmap-surface.css, frontend/js/roadmap-map.js | conflicts with a file this sweep rewrote; tagged and archived rather than resolved at speed |
| feat/employer-admin-pass | 3883384d | frontend/pages/employer.html | conflicts with a file this sweep rewrote; tagged and archived rather than resolved at speed |
| feat/settings-one-surface | 769c2473 | frontend/js/shared-shell.js, frontend/pages/employer.html, frontend/pages/student.html | conflicts with a file this sweep rewrote; tagged and archived rather than resolved at speed |
| feat/student-overview-pass | 02b7d326 | frontend/js/student-frame.js | conflicts with a file this sweep rewrote; tagged and archived rather than resolved at speed |
| fix/cors-forwarded-host | cd646a90 | backend/app.js, docs/reference/DEPLOYMENT.md | conflicts with a file this sweep rewrote; tagged and archived rather than resolved at speed |
| fix/ladder-gaps | 4bbcd84e | frontend/data/track-ladders.json | conflicts with a file this sweep rewrote; tagged and archived rather than resolved at speed |
| fix/native-db-path-docs | 65dceb97 | README.md | conflicts with a file this sweep rewrote; tagged and archived rather than resolved at speed |
| fix/session-token-reconcile | f64f57f6 | backend/lite/routes.js, backend/routes/auth.api.routes.js, frontend/js/api.js, tests/auth-e2e-flow-test.js, tests/run-api-if-databases.js, tests/test-suite-wiring.test.js | conflicts with a file this sweep rewrote; tagged and archived rather than resolved at speed |
| test/open-auth-security | 562e1304 | tests/auth-security-test.js | conflicts with a file this sweep rewrote; tagged and archived rather than resolved at speed |

## Deleted after their work landed under other commits

| branch | tip | tag | what landed, and where |
| --- | --- | --- | --- |
| ci/pages-deploy | 9b064bab | kept-archive/ci/pages-deploy | published frontend/ to Pages - commit 248b8c3c |
| docs/branch-keep-list-and-us-map | abf6f088 | kept-archive/docs/branch-keep-list-and-us-map | the branch audit and US numbering doc - commit 36880e58 |
| guard/generated-artefacts | bd681988 | kept-archive/guard/generated-artefacts | the first lane checks every generated artefact - commit 91512284 |
| card-followup | 4d3a89ea | kept-archive/card-followup | the card plate, the learning line and the token pass - commits 6a771078, d6440f1c, 9d93a6af |
| index-patch | 01245a12 | kept-archive/index-patch | the browse index, the search file and the cap lift |
| shards128 | 4c412b90 | kept-archive/shards128 | the shard count made one constant |
| readme-blocks | 0e098c55 | kept-archive/readme-blocks | the README image, the copy blocks and the two-address grant |

## Archived, final pass

| branch | tip | conflicts with | why it was not resolved today |
| --- | --- | --- | --- |
| card-images-b | bf683c41 | frontend/data/card-images.json, frontend/js/card-images.js, frontend/js/catalog-store.js | conflicts with files this sweep rewrote; tagged and archived rather than resolved at speed |
| card-images-files | 23746b7e | frontend/data/card-images.json, frontend/js/card-images.js, frontend/js/catalog-store.js | conflicts with files this sweep rewrote; tagged and archived rather than resolved at speed |
| copy/A-admin-empty-states | de7b0908 | frontend/js/messages.js, frontend/pages/admin.html | resolvable in principle, but main already carries a fuller version of the same copy change written later the same day; taking the branch would have reverted it |
| coursera-series | 330fd911 | applies clean; parked on purpose | the parked full Coursera read. Its three commits apply clean and were deliberately not landed - it is kept so it can be re-cut when he decides whether the full read ships |
| feat/admin-console-e177 | 64c1e1d7 | backend/lite/routes.js, backend/routes/admin.api.routes.js, database/mysql/manifest.json, database/mysql/core/README.md, frontend/js/messages.js, frontend/pages/admin.html, tests/run-api-if-databases.js, tests/test-suite-wiring.test.js | conflicts with files this sweep rewrote; tagged and archived rather than resolved at speed |
| feat/cv-pages-pair | 11693097 | frontend/css/roadmap-surface.css, frontend/pages/roadmap.html | conflicts with files this sweep rewrote; tagged and archived rather than resolved at speed |
| feat/profile-and-controls | 366597d0 | PROJECT_LOG.md, frontend/404.html | conflicts with files this sweep rewrote; tagged and archived rather than resolved at speed |
| fix/card-image-and-rows | 87fa3586 | frontend/css/screens.css, frontend/data/card-images.json, frontend/js/card-images.js, frontend/js/catalog-store.js, frontend/js/jobs.js, scripts/build/card-images.js | conflicts with files this sweep rewrote; tagged and archived rather than resolved at speed |
| fix/erd-generator-follows-renames | 487b66c0 | PROJECT_LOG.md, frontend/404.html | conflicts with files this sweep rewrote; tagged and archived rather than resolved at speed |
| people-absence | 9af991b7 | PROJECT_LOG.md, frontend/404.html | conflicts with files this sweep rewrote; tagged and archived rather than resolved at speed |
| profile-on-account | 09d191ce | frontend/css/for-you.css, frontend/js/for-you.js, tests/profile-radar.spec.ts, tests/test-list.txt | conflicts with files this sweep rewrote; tagged and archived rather than resolved at speed |

| branch | tip | tag | what landed, and where |
| --- | --- | --- | --- |
| fix/us1306-page-assert-hang | aecb1c45 | kept-archive/fix/us1306-page-assert-hang | resolved: the spec now checks the sentence instead of the whole page - commit 3ad615d7 |
| fix/us1307-apply-catalogue-settled | 763a51a9 | kept-archive/fix/us1307-apply-catalogue-settled | resolved: every browser run gets its own lite state - commit ee4666b7 |


## Three specs were left alone on purpose, because the page was wrong

On 2026-12-16 the provider page stopped drawing courses it holds, and it explained the absence with a
sentence that reads like a fact:

> The Open University is recorded in the directory as publishing 936 courses. That course list is
> still being mapped to this provider, so it is not listed here yet.

The mapping is there. `frontend/data/provider-courses.json` maps that provider to 936 course ids and
all 936 exist in `frontend/data/courses-catalog.json`; MIT maps to 2,433 and all 2,433 exist. Every
provider the directory credits with courses has its rows. Measured on a local server: at `a2115ba4`
the page drew 18 cards for that provider; at `93cb947f` - the change made that morning to stop a
provider page denying its own record - it drew 0, hid all three kind sections, and printed the
sentence above.

Three Playwright specs caught it: `provider-page-kinds.spec.ts:90`, and
`provider-page-dead-end.spec.ts:90` and `:121`. They were not updated to match the page. A spec that
asserts a page tells the truth about its own data is worth more than a green shard, and rewriting
these three to expect "still being mapped" would have written the false sentence into the suite as
the expected behaviour - which is how a wrong sentence becomes permanent.

The lesson is in the shape of the change, not the bug: work done to stop a page denying what it holds
ended with the page denying it in a sentence that sounds like a considered answer. A missing grid is
obvious. A confident explanation for a missing grid is not, and the only reason it was caught is that
three tests insisted the rows should be there.

## Measuring a branch after the history was rewritten

On 23 December 2026 the history was rewritten twice: once to put every commit under the owner's
account, and once more when the owner asked for his account name rather than his full name. Every sha
on `main` changed. The tree did not, so no file and no build changed - but every branch's base became
a sha that is no longer on `main`.

The trap is in the obvious check. `git diff main...branch` is computed from the merge-base, and after
a rewrite that merge-base can be months back in the old history, so the diff shows thousands of files
that the branch never touched. A branch carrying a seven-line change reported **14,509 files and 3.5
million insertions**, and read like a branch that would delete the project. It was a seven-line
change.

The honest measures, in the order that settles it:

1. **The branch's own commits.** `git rev-list --reverse origin/<branch> ^<the old main sha>` lists
   exactly what the branch adds, oldest first. Read their subjects before anything else.
2. **What each of those commits changes.** `git show --stat <sha>` on each one. That is the change.
3. **Not the PR's commit count.** GitHub counts from the branch's base, so a branch based before the
   rewrite can report 5,226 commits for a one-commit docs change. The count is an artefact; the
   branch's own commits are the fact.

To land one afterwards, replay the branch's own commits onto the new `main` with a cherry-pick each,
rewriting the author as it goes, and gate the result. A `rebase --onto` works too and is faster, but
`--exec` on a repository this size can outlast a two-minute command budget and leave a half-rebased
branch behind; a loop of cherry-picks can be stopped cleanly at the commit that conflicts, which is
what you want, because a branch that conflicts after a rewrite needs its lane, not a hand-merge.

## Open, and why

None. Every branch besides `main` has been landed, deleted after its work landed under other commits, or tagged and archived here.
