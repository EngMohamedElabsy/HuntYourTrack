# Branch audit

Every branch that has been deleted, why it was deleted, and the tag that still holds its commits. A tag is not a branch: `git ls-remote --tags origin 'refs/tags/kept-archive/*'` lists everything preserved here, and `git show kept-archive/<branch>` reads it back.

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

## Open, and why

Branches that carry work main does not have, and are not yet landed. Filled in as they settle.
