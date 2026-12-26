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

## One value, two settings: the Mongo database name

A trap worth one sentence here, because it decides which store a writer's rows land in. Two places name
the Mongo database and the one that wins says so nowhere: `backend/config/env.js:61` reads
`MONGO_DB || MONGO_DB_NAME || 'huntyourtrack_catalog'`, and `backend/db/mongo.js:12` opens the client
with `client.db(env.mongo.db)` - so a database named in the path of `MONGO_URI` is ignored whenever
`MONGO_DB_NAME` is set. A reader who changes the URI expects a different database and gets the same one.
It is why the harvest seed's mirror landed in `huntyourtrack_catalog` rather than in a database of its
own; harmless in that case, because the seed writes only the shape the file holds, but the naming is
still a trap and it belongs beside the writers rather than in a footnote.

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
| `closed-postings.json` | `scripts/ci/opportunity-link-health.js`, `scripts/ci/restore-closed-postings.js` | the pass archives a closed row, the repair restores one and records it under `restored` |
| `company-logos.json` | `scripts/covers/harvest-company-logos.js` (candidate: write-call scan) |  |
| `constellation.json` | no writer found | authored content (export provenance map) |
| `country-courses.json` | `scripts/export/frontend-data.js` |  |
| `counts.json` | **MORE THAN ONE**: `scripts/build/write-counts.js`, `scripts/export/frontend-data.js`, `scripts/ingestion/reverse-api-ingestion.js` |  |
| `course-instructors.json` | `scripts/ingestion/coursera-instructors.js` | the script is ready; what it waits on is the Coursera API answer, parked since 22 December 2026, and not anything about itself |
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
| `opportunities.json` | **MORE THAN ONE**: `scripts/build/build-master-registry.js`, `scripts/export/frontend-data.js`, `scripts/ingestion/reverse-api-ingestion.js`, `scripts/ci/restore-closed-postings.js` | the repair restores a row the pass removed while its page still served it |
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
| `closed-postings.json` | `scripts/ci/opportunity-link-health.js`, `scripts/ci/restore-closed-postings.js` | the pass archives a closed row, the repair restores one and records it under `restored` |
| `company-logo-sources.json` | `scripts/covers/harvest-company-logos.js` (candidate: write-call scan) |  |
| `course-corrections.json` | `scripts/restore-collection-courses.js` (candidate: write-call scan) | a repair tool a person runs when a collection loses its courses, not a pipeline step |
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
| `opportunities.json` | **MORE THAN ONE**: `scripts/build/build-master-registry.js`, `scripts/export/frontend-data.js`, `scripts/ingestion/reverse-api-ingestion.js`, `scripts/ci/restore-closed-postings.js` | the repair restores a row the pass removed while its page still served it |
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

## Second pass: the 30 rows with no writer found

The table above says "no writer found" for 30 files. This is the pass that settles them: for each, the
only plausible producer was located and checked for a write, or the tree was shown to contain none.
Read at `origin/main` on 25 December 2026. The first table's wording is unchanged.

Four verdicts, and they mean different things:

- **PRODUCED BY** - a script writes it, with the line that writes it.
- **DECLARED ONLY** - a provenance table in `backend/lib/data-pipeline.js` names a writer, and no write
  call was found. The declaration is not evidence; it is a claim to check.
- **NOTHING WRITES IT** - the file is an input: a hand-maintained list, an authored fixture or a
  reference document that scripts read. It will go stale silently, and nothing will notice.
- **STILL UNKNOWN** - neither a write nor a reader was found. Either something outside the repository
  produces it, or it is dead weight.

| File | Verdict | Evidence |
| --- | --- | --- |
| `frontend/data/closed-postings.json` | PRODUCED BY `scripts/ci/opportunity-link-health.js` and `scripts/ci/restore-closed-postings.js` | `SHIPPED_ARCHIVE` at :48, written at :205; the repair writes it with the registry copy so the pair stays in step |
| `database/registry/closed-postings.json` | PRODUCED BY `scripts/ci/opportunity-link-health.js` and `scripts/ci/restore-closed-postings.js` | `ARCHIVE` at :45, same writer |
| `frontend/data/descriptions/` | PRODUCED BY `scripts/export/frontend-data.js` | the export writes it from the database, :747; declared the same in `data-pipeline.js` |
| `database/registry/catalogue-generation.json` | PRODUCED BY `backend/lib/catalogue-copies.js` | `GENERATION_RECORD` :67, written :511-521 |
| `database/registry/removed-rows-dropped.json` | PRODUCED BY `backend/lib/catalogue-copies.js` | `DROPPED_RECORD` :66, written :424-500 |
| `database/registry/known-duplicate-courses.json` | PRODUCED BY `scripts/ci/course-merges.js` | `KNOWN` :57, `writeJson(KNOWN, ...)` :389 |
| `database/registry/ingestion-run-report.json` | PRODUCED BY `scripts/ingestion/run-providers.js` | `REPORT_FILE` :40 |
| `database/registry/ingestion-state/` | PRODUCED BY `scripts/ingestion/run-providers.js` | `STATE_DIR` :41 |
| `frontend/data/provider-coverage.json` | DECLARED ONLY: `scripts/admin/build-provider-connectors.js` | declared in `data-pipeline.js`; the scan finds reads in `provider-shards.js` and the export, no write |
| `frontend/data/sync-diff.json`, `database/registry/sync-diff.json` | DECLARED ONLY: "the sync comparison (backend/sync)" | declared in `data-pipeline.js` and `export-mirrors.js`; no write call found in `backend/sync/` |
| `frontend/data/strip-marks.json` | AMBIGUOUS: `scripts/logos/apply-mark-verdicts.js` or the export | `STRIP_MARKS` :343 and a write at :367, while the export's own note says the export writes it; `data-pipeline.js` calls it authored content |
| `frontend/data/provider-logo-order.json` | AMBIGUOUS: `scripts/logos/apply-mark-verdicts.js` or nobody | `data-pipeline.js` says no script writes it; the scan finds it in `apply-mark-verdicts.js` :372 |
| `frontend/data/constellation.json` | NOTHING WRITES IT (authored) | declared authored in `data-pipeline.js`; read by the export and the self-test |
| `frontend/data/earth-landmask.json` | NOTHING WRITES IT (authored) | declared authored; read by the export |
| `frontend/data/world-countries-110m.json` | NOTHING WRITES IT (authored) | declared authored; read by `earth-pins.js` |
| `frontend/data/jobs-demo.json` | NOTHING WRITES IT (fixture) | declared "no script in this repository writes it" |
| `frontend/data/covers-manifest.json` | NOTHING WRITES IT | declared "no script in this repository writes it"; read by the export |
| `frontend/data/provider-identity.json` | NOTHING WRITES IT | declared "no script writes it"; read by the export and the count check |
| `database/registry/blanked-descriptions.json` | NOTHING WRITES IT (hand-maintained list) | read by the seed, the count check and the run report; no write anywhere |
| `database/registry/enrichment-terms.json` | NOTHING WRITES IT (hand-maintained list) | read by three enrichment scripts as the terms of use |
| `database/registry/image-cdns.json` | NOTHING WRITES IT (hand-maintained list) | read by `image-source.js` and `card-images.js` |
| `database/registry/skill-list.json` | NOTHING WRITES IT (hand-maintained list) | read by the seed |
| `database/registry/provider-course-order.json` | NOTHING WRITES IT (hand-maintained order) | read by the seed and `data-inputs.js` |
| `database/registry/provider-link-corrections.json` | NOTHING WRITES IT (hand-maintained list) | read by `verify-provider-links.js` |
| `database/registry/provider-merges.json` | STILL UNKNOWN | no write found; the data floor's note cites it as the record of merged providers |
| `database/registry/merged-course-ids.json` | STILL UNKNOWN | `MAP` in `course-merges.js` :55 is read at :278 and written nowhere in that file |
| `database/registry/provider-countries.json` | STILL UNKNOWN, and nothing reads it either | no reference in `scripts/`, `backend/` or `tools-roadmap/` |
| `database/registry/unplaced-universities.json` | STILL UNKNOWN, and nothing reads it either | no reference anywhere in the tree |
| `database/registry/free-platforms.json` | STILL UNKNOWN, and only a test reads it | no writer anywhere; read by `tests/free-claims.test.js` (:26) and named in a comment in `frontend/js/labels.js` (:430), so the shipped page itself does not read it |

Three of those are worth acting on separately, and this document does not act on them. `provider-countries.json`
is named by nothing and read by nothing, and so is `unplaced-universities.json`; `free-platforms.json` is
read only by `tests/free-claims.test.js`, so a test holds a shipped list that no page reads. A file in that
state is either a fixture waiting for a reader or a file that should go, and only the owner can say which.
This paragraph said all three were read by nothing; the free-platforms row was wrong, corrected on 26
December 2026 by reading `tests/free-claims.test.js` rather than the absence of a hit in the first scan.

Two more files are read by nothing, and the reason is different from the three above: they are records of
providers that no longer exist. `database/registry/ingestion-state/mit-learn.json` and
`openlearn-dataset.json` sit in a directory that `scripts/ingestion/run-providers.js` scans (:41), but
neither slug is in `frontend/data/providers.json` any more, so the state is kept for a source that is gone.
`database/registry/provider-merges.json` is read by nothing either: the only mention of it in the tree is
inside the prose of the `providers` floor's `why`, which cites it as the record of seven merged rows. A
record nothing reads is not a record a check can trust; if the merge list matters, something has to read it.

The twelve files under NOTHING WRITES IT are **inputs, not outputs**, and that distinction is the
whole of what a reader needs from this list. They are read by scripts and by checks, so they matter, and
no script can refresh them. A green check that reads one of them says *the checked-in copy is
consistent* - with the catalogue, with the seed, with whatever it is compared against - and it does not
say the data is current. A hand-maintained list that a check trusts is a list that goes stale without a
failure, which is the shape the catalogue's removal list had before the corrections file was given a
writer.

If one of them is later given a writer, the row moves from this table to the one above, and the check
that reads it starts meaning something stronger.

## Two numbers for one word, found on 26 December 2026

This list answers who writes a file. It cannot see the same quantity written twice, and this section is
what that failure looks like when it is measured. Each entry was found by running the producers and
comparing their output, not by reading the files.

### Jobs: 2,266 rows, 2,264 postings, and a guard watching the wrong one

- `frontend/data/jobs-live.json` holds **2,266** rows and 2,266 distinct addresses.
- `frontend/data/counts.json` says **2,264**, because its producer (`backend/lib/counts-from-files.js`)
  keeps the distinct live postings, the rule the jobs page itself lists by.
- `frontend/data/provider-mix.json` said 2,266: it counted rows, with no live rule.
- `database/registry/data-floor.json` recorded a floor of **2,266**, measured from the file's rows, so
  `node scripts/ci/data-floor.js --no-loss` printed `ok no-loss jobs: 2266 >= 2266` while the page
  printed 2,264. Both files' own `--check` passed. The two rows that separate the numbers are
  "AI Evaluation Product Manager" (its board landed off the posting on 16 December) and "Growth Marketing
  Manager" (HTTP 404 on 16 December).

What changed, and the rule behind it:

- **One function decides what a page lists.** `listedPostings` in `frontend/js/posting-live.js` is
  distinct addresses that are still live; counts.json's producer and the provider-mix build both call it,
  so the two files cannot answer one question two ways again.
- **The floor keeps counting rows, and now says so.** Its entry is named `jobRows`, not `jobs`. The floor
  exists to notice a file losing rows, and a dead posting stays in the file until the harvest removes it;
  measuring the live rule there would go red on a night that correctly dropped one. The name carries the
  quantity, so a reader does not have to know which file a bare `jobs` meant.
- **The rule this produced, and it belongs beside the guard rather than in a commit message:** a guard
  must assert the quantity the user sees, or say in its own name which other quantity it asserts. This
  guard was green at a number no page printed, and only a person comparing two files would have found it.

### Providers and courses: three totals nobody read, and one that looked like a conflict

- `frontend/data/provider-coverage.json` carried `total_providers` 5,300, `total_courses` 7,876 and
  `with_courses` 1,117, written once by the harvest and dated 2026-12-08, while `counts.json` said 5,476,
  33,102 and 1,262 on 2026-12-25. Only `via_platform_partner` and `own_course_pages` are rewritten by a
  writer (`scripts/admin/build-provider-connectors.js`). Nothing in the tree read the other three, so they
  are **removed** rather than derived: a derived figure with no consumer is a producer to maintain for a
  number nobody prints. A reader who wants providers and courses reads `counts.json`.
- **Courses are not a conflict, and this is the trap.** The floor's `courses` is 32,645 because it measures
  `courses-catalog.json`; `counts.json` says 33,102 because it is `catalogueCourses` 32,645 plus
  `handAddedCourses` 457. Two numbers, one word, no disagreement: the difference is the hand-added rows,
  and `node scripts/build/write-counts.js --check` says counts.json is what the files produce. Said once
  here so it is not re-derived as a bug.

### The 670 files a filename scan calls unread

A scan for a data file's own name in the code reports **670** files in `frontend/data` and `database/` with
no reader. 665 of them are the shard directories, and they are read: `course-shard.js:68`,
`provider-shard.js:70`, `catalog-store.js:2003` and `description-shards.js:47` build the path from an id,
and the job description shards are reached the same way. A filename scan cannot see a constructed path, so
it reports the shards as dead and would have someone delete a catalogue. Read the loader before the scan.
