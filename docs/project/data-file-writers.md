# Which script writes which data file

Every file in `frontend/data/` and `database/registry/`, with the script that writes it, the
scripts that write it when there is more than one, and the files nothing in the repository writes.

Read at `origin/main` on 25 December 2026. Nothing in the tree was changed to produce this: every row
is derived from the code.

## How each row was established

Three enumerations in the code state their outputs, and they are the authority where they reach:

| Source | What it enumerates | Confidence |
| --- | --- | --- |
| `scripts/export/frontend-data.js`, its `FILES` table | the 13 files the export writes into `frontend/data/` | high: the table is what the writer iterates |
| `scripts/build/rebuild-derived.js`, its header list | the 10 outputs derived from the catalogue and who builds each | high: the step runs those builders in that order |
| `backend/lib/catalogue-copies.js`, its constants | the registry catalogue copy and the three records written beside it | high: one function writes them |
| a write-call scan of `scripts/`, `backend/`, `tools-roadmap/` | every file whose name appears inside a write call in a script that writes files | **candidate only** |

The scan is the weakest of the four and it is marked as such below, because a script that builds several
paths can attribute a file it only reads: a row whose only evidence is the scan says *candidate*, not
*writer*. Confirming those is the next pass, and this document does not pretend they are settled.

## What a row means

- **one writer**: one script writes it, and the source column says how that was established.
- **MORE THAN ONE**: two or more scripts write it. These are the rows where authority is undefined, and
  the two candidates are named rather than one being chosen.
- **no writer found**: no enumeration and no write call names it. It is either authored by hand or
  written by something outside this repository, and this list cannot tell which.
- **hand**: the file is an input an editor changes, or a record a person maintains, and the provenance
  map says so.

## What this list cannot tell you

A file-to-writer list sees writes. It cannot see **a value that two files both hold with neither being
derived from the other**. The internship count is the worked example: `counts.json` says 307, the demo
script says 318 (read off the deployed build on 15 December), and `run-report.json` says 301. Each has a
writer, each row here would look clean, and the disagreement lives between them. The same is true of
`counts.json` against `data-floor.json` against `run-report.json`, which hold overlapping figures with
three different producers.

So: this document answers "who writes this file", and it does not answer "which file is right". A reader
who needs the second question answered is looking for the register in
`docs/architecture/versions/v13-2026-12-24-whole-system/README.md` section 16, and for the numbers, at
the file each page actually reads.

## The files


### `frontend/data/`

| File | Writer | Note |
| --- | --- | --- |
| `card-images-check.json` | `scripts/build/check-card-images.js` (candidate: write-call scan) |  |
| `card-images-og.json` | **MORE THAN ONE**: `scripts/build/crawl-og-images.js`, `scripts/covers/measure-mark-ink.js`, `scripts/ingestion/harvest-posting-images.js` |  |
| `card-images.json` | `scripts/build/card-images.js` (candidate: write-call scan) |  |
| `catalogue-index.json` | `scripts/build/catalogue-index.js` (candidate: write-call scan) |  |
| `check-status.json` | `scripts/ci/write-check-status.js` (candidate: write-call scan) |  |
| `closed-job-postings.json` | `scripts/ingestion/ats-jobs-ingestion.js` (candidate: write-call scan) |  |
| `closed-postings.json` | no writer found | no script writes it; not established whether hand-authored |
| `company-logos.json` | `scripts/covers/harvest-company-logos.js` (candidate: write-call scan) |  |
| `constellation.json` | no writer found | authored content (export provenance map) |
| `country-courses.json` | `scripts/export/frontend-data.js` |  |
| `counts.json` | **MORE THAN ONE**: `scripts/build/write-counts.js`, `scripts/export/frontend-data.js`, `scripts/ingestion/reverse-api-ingestion.js` |  |
| `course-instructors.json` | `scripts/ingestion/coursera-instructors.js` |  |
| `course-shards/` | `scripts/build/course-shards.js` (candidate: write-call scan) |  |
| `courses-arabic.json` | `scripts/export/frontend-data.js` |  |
| `courses-catalog.json` | **MORE THAN ONE**: `scripts/build/build-master-registry.js`, `scripts/export/frontend-data.js` |  |
| `covers-manifest.json` | no writer found | a build artefact of the cover pipeline (export provenance map) |
| `cv-index.json` | `scripts/build/build-cv-index.js` |  |
| `descriptions/` | no writer found | written by the export from the database (section 9 of V13) |
| `earth-landmask.json` | no writer found | authored geometry (export provenance map) |
| `earth-pins.json` | `scripts/build/earth-pins.js` |  |
| `home-covers.json` | `scripts/build/card-images.js` (candidate: write-call scan) |  |
| `home.json` | **MORE THAN ONE**: `scripts/enrichment/apply-course-enrichment.js`, `scripts/export/frontend-data.js` |  |
| `job-descriptions/` | `scripts/ci/data-floor.js` (candidate: write-call scan) |  |
| `job-titles.json` | `scripts/build/build-job-titles.js` |  |
| `jobs-demo.json` | no writer found | a demo fixture (export provenance map) |
| `jobs-live.json` | **MORE THAN ONE**: `scripts/ci/recompute-jobs-meta.js`, `scripts/export/frontend-data.js` |  |
| `manual-postings.json` | `scripts/ci/manual-link-health.js` (candidate: write-call scan) | edited by hand in the admin tool (export provenance map) |
| `mark-ink.json` | `scripts/ci/mark-ink.js` (candidate: write-call scan) |  |
| `mark-source.json` | `scripts/ci/mark-source.js` (candidate: write-call scan) |  |
| `opportunities.json` | **MORE THAN ONE**: `scripts/build/build-master-registry.js`, `scripts/export/frontend-data.js`, `scripts/ingestion/reverse-api-ingestion.js` |  |
| `provider-connectors.csv` | `scripts/admin/provider-csv.js` (candidate: write-call scan) |  |
| `provider-connectors.json` | `scripts/admin/build-provider-connectors.js` (candidate: write-call scan) |  |
| `provider-courses.json` | `scripts/export/frontend-data.js` |  |
| `provider-coverage.json` | no writer found | the coverage reference document (export provenance map) |
| `provider-identity.json` | no writer found | the harvest identity map (export provenance map) |
| `provider-logo-order.json` | no writer found | an editorial choice (export provenance map) |
| `provider-logos.json` | **MORE THAN ONE**: `scripts/export/frontend-data.js`, `scripts/logos/apply-mark-verdicts.js`, `scripts/logos/build-logo-pairs.js` |  |
| `provider-mix.json` | `scripts/build/provider-mix.js` (candidate: write-call scan) |  |
| `provider-shards/` | `scripts/build/provider-shards.js` (candidate: write-call scan) |  |
| `providers-first.json` | `scripts/export/frontend-data.js` |  |
| `providers-registry.json` | `scripts/build/build-master-registry.js` (candidate: write-call scan) |  |
| `providers.json` | **MORE THAN ONE**: `scripts/build/build-master-registry.js`, `scripts/export/frontend-data.js` |  |
| `region-courses.json` | `scripts/export/frontend-data.js` |  |
| `region-flags.json` | `scripts/build/build-flags-sprite.mjs` (candidate: write-call scan) |  |
| `run-report.json` | `scripts/ci/run-report.js` (candidate: write-call scan) |  |
| `skill-courses.json` | `scripts/build/skill-courses.js` |  |
| `strip-marks.json` | no writer found | authored content (export provenance map) |
| `students.json` | `scripts/build/students-demo.js` (candidate: write-call scan) |  |
| `sync-diff.json` | no writer found | the output of the sync comparison (export provenance map) |
| `track-ladders.json` | `scripts/roadmap/build.py` | written by scripts/roadmap/build.py (derived list) |
| `tracks-hierarchy.json` | **MORE THAN ONE**: `scripts/build/build-master-registry.js`, `scripts/export/frontend-data.js` |  |
| `world-countries-110m.json` | no writer found | no script writes it; not established whether hand-authored |

### `database/registry/`

| File | Writer | Note |
| --- | --- | --- |
| `blanked-descriptions.json` | no writer found | no script writes it; not established whether hand-authored |
| `card-images-stored.json` | **MORE THAN ONE**: `scripts/covers/mask-scored-covers.js`, `scripts/covers/store-card-images.js` |  |
| `catalogue-duplicates-folded.json` | `scripts/ci/fold-declaration.js` (candidate: write-call scan) | written by backend/lib/catalogue-copies.js (its own constant) |
| `catalogue-generation.json` | no writer found | written by backend/lib/catalogue-copies.js (its own constant) |
| `catalogue-written.json` | **MORE THAN ONE**: `backend/lib/catalogue-copies.js`, `scripts/export/frontend-data.js` |  |
| `closed-job-postings.json` | `scripts/ingestion/ats-jobs-ingestion.js` (candidate: write-call scan) |  |
| `closed-postings.json` | no writer found | no script writes it; not established whether hand-authored |
| `company-logo-sources.json` | `scripts/covers/harvest-company-logos.js` (candidate: write-call scan) |  |
| `course-corrections.json` | `scripts/restore-collection-courses.js` (candidate: write-call scan) |  |
| `course-enrichment.json` | `scripts/enrichment/build-course-enrichment.js` (candidate: write-call scan) |  |
| `courses/` | **MORE THAN ONE**: `scripts/build/build-master-registry.js`, `scripts/build/skill-courses.js`, `scripts/ci/coursera-linkcheck.js`, `scripts/export/frontend-data.js`, `scripts/ingestion/reverse-api-ingestion.js` |  |
| `courses-catalog.json` | **MORE THAN ONE**: `scripts/build/build-master-registry.js`, `scripts/export/frontend-data.js` |  |
| `covers.json` | `scripts/build/card-images.js` (candidate: write-call scan) |  |
| `data-floor.json` | `scripts/ci/data-floor.js` (candidate: write-call scan) |  |
| `enrichment-terms.json` | no writer found | no script writes it; not established whether hand-authored |
| `free-platforms.json` | no writer found | no script writes it; not established whether hand-authored |
| `image-cdns.json` | no writer found | no script writes it; not established whether hand-authored |
| `ingestion-run-report.json` | no writer found | no script writes it; not established whether hand-authored |
| `ingestion-run.json` | `scripts/ingestion/reverse-api-ingestion.js` (candidate: write-call scan) |  |
| `ingestion-state/` | no writer found | no script writes it; not established whether hand-authored |
| `internships/` | `scripts/build/build-master-registry.js` (candidate: write-call scan) |  |
| `jobs-live.json` | **MORE THAN ONE**: `scripts/ci/recompute-jobs-meta.js`, `scripts/export/frontend-data.js` |  |
| `known-duplicate-courses.json` | no writer found | no script writes it; not established whether hand-authored |
| `manual-link-health.json` | `scripts/ci/manual-link-health.js` (candidate: write-call scan) |  |
| `merged-course-ids.json` | no writer found | no script writes it; not established whether hand-authored |
| `opportunities.json` | **MORE THAN ONE**: `scripts/build/build-master-registry.js`, `scripts/export/frontend-data.js`, `scripts/ingestion/reverse-api-ingestion.js` |  |
| `page-reads/` | **MORE THAN ONE**: `scripts/enrichment/read-course-pages.js`, `scripts/ingestion/read-pages.js`, `scripts/ingestion/read-postings.js` |  |
| `posting-images.json` | `scripts/ingestion/harvest-posting-images.js` (candidate: write-call scan) |  |
| `provider-countries.json` | no writer found | no script writes it; not established whether hand-authored |
| `provider-course-order.json` | no writer found | no script writes it; not established whether hand-authored |
| `provider-link-corrections.json` | no writer found | no script writes it; not established whether hand-authored |
| `provider-merges.json` | no writer found | no script writes it; not established whether hand-authored |
| `providers/` | **MORE THAN ONE**: `backend/lib/manual-postings.js`, `scripts/build/build-master-registry.js`, `scripts/ingestion/reverse-api-ingestion.js`, `scripts/verify/mit-verified-pages.js` |  |
| `providers.json` | **MORE THAN ONE**: `scripts/build/build-master-registry.js`, `scripts/export/frontend-data.js` |  |
| `removed-rows-dropped.json` | no writer found | written by backend/lib/catalogue-copies.js (its own constant) |
| `run-report.json` | `scripts/ci/run-report.js` (candidate: write-call scan) |  |
| `seed-kinds.json` | `scripts/ci/verify-seed-kinds.js` (candidate: write-call scan) |  |
| `skill-list.json` | no writer found | no script writes it; not established whether hand-authored |
| `sync-diff.json` | no writer found | no script writes it; not established whether hand-authored |
| `team-issues.json` | `scripts/generate-team-metrics.js` (candidate: write-call scan) |  |
| `tracks/` | `scripts/build/build-master-registry.js` (candidate: write-call scan) |  |
| `unbacked-catalogue-rows.json` | `scripts/ci/verify-unbacked-rows.js` (candidate: write-call scan) |  |
| `unplaced-universities.json` | no writer found | no script writes it; not established whether hand-authored |
## The four cases worth reading first

| File | What the rows above show | Why it matters |
| --- | --- | --- |
| `counts.json` | the export is the producer; `scripts/build/write-counts.js` rewrites the same file when it runs without `--check`, and CI runs it with `--check` | one producer and a checker that can become a second writer if it is ever run bare |
| `database/registry/courses-catalog.json` | `backend/lib/catalogue-copies.js` writes it, and a test fails if another file calls that writer | the one place in this list where authority is enforced by a check rather than by convention |
| the copy comparison | it now compares descriptions as well as ids | ids alone could not see a copy whose text had drifted, which is how the shipped copy and the registry copy came to disagree without either count moving |
| `frontend/data/descriptions/` | written by the export from the database, not by the harvest that writes the catalogue copies | two producers for one course's text, split by stage, and the reason a fix applied to a copy is not a fix applied to the shard |
