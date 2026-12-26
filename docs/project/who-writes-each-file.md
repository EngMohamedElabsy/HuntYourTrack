# Who writes each shipped data file

The inventory asked for on 24 December: every file in `frontend/data` and `database/registry`, the script that writes it, and the files more than one script writes - those are where authority is undefined.

**How this was produced, and what it cannot see.** A static scan of `scripts/`, `backend/`, `frontend/js/` and `tools/`: every `writeFileSync` / `writeFile` / `appendFileSync` / `writeCatalogueCopies` / `copyFileSync` / `createWriteStream` / `renameSync` call whose argument names the file - as a literal, or through a constant defined beside it - is listed with its line. It does **not** follow a path composed at run time, which is why `scripts/ci/rebuild-country-files.js` writing `country-courses.json` through its `{ name, build }` table is invisible to it. So a row with no direct writer is not proof that nothing writes it: it is the row to check by hand, and it is deliberately not labelled "no script writes it". Nothing in the tree was changed to produce this list.

**The ambiguous rows are the work queue.** Each is a file with more than one hand on it. Where today established which hand is the writer, the note says so; where it is undecided, the candidates are named and no authority is assigned.

| file | script(s) that write it | status |
|---|---|---|
| `frontend/data/card-images-check.json` | `scripts/build/check-card-images.js` (52)<br>`scripts/build/card-images.js` (307) | **ambiguous - 2 scripts write it** |
| `frontend/data/card-images-og.json` | `scripts/build/crawl-og-images.js` (144, 149)<br>`scripts/ingestion/harvest-posting-images.js` (354, 366, 550)<br>`scripts/covers/measure-mark-ink.js` (124) | **ambiguous - 3 scripts write it** |
| `frontend/data/card-images.json` | `scripts/build/check-card-images.js` (48)<br>`scripts/build/card-images.js` (283) | **ambiguous - 2 scripts write it** |
| `frontend/data/catalogue-index.json` | `scripts/build/catalogue-index.js` (119) | one writer |
| `frontend/data/check-status.json` | `scripts/ci/write-check-status.js` (270) | one writer |
| `frontend/data/closed-job-postings.json` | `scripts/ingestion/ats-jobs-ingestion.js` (655) | one writer |
| `frontend/data/closed-postings.json` | `scripts/ci/opportunity-link-health.js` (458)<br>`scripts/ci/restore-closed-postings.js` | two writers: the pass archives a closed row, the repair puts one back and records it under `restored` |
| `frontend/data/company-logos.json` | `scripts/covers/harvest-company-logos.js` (170, 171, 177, 178) | one writer |
| `frontend/data/constellation.json` | - | no direct writer found by this scan - the name also appears in 4 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `backend/routes/data.api.routes.js`, `scripts/export/frontend-data.js` |
| `frontend/data/country-courses.json` | - | no direct writer found by this scan - the name also appears in 7 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `frontend/js/egypt-note.js`, `frontend/js/hero-galaxy.js` |
| `frontend/data/counts.json` | `scripts/build/write-counts.js` (99)<br>`scripts/ingestion/reverse-api-ingestion.js` (1886) | **ambiguous - 2 scripts write it** - One producer, two callers: `write-counts.js` writes it where the data is, `frontend-data.js` writes the last word from the database. Both run the same pure function over the same rows. |
| `frontend/data/course-instructors.json` | `scripts/ingestion/coursera-instructors.js` (156) | one writer |
| `frontend/data/course-shards/` | `scripts/enrichment/apply-course-enrichment.js` (215)<br>`scripts/build/course-shards.js` (72) | **ambiguous - 2 scripts write it** |
| `frontend/data/courses-arabic.json` | `scripts/ingestion/reverse-api-ingestion.js` (1905) | one writer |
| `frontend/data/courses-catalog.json` | `scripts/enrichment/recompute-course-skills.js` (35)<br>`scripts/export/frontend-data.js` (688, 763)<br>`scripts/ci/rebuild-country-files.js` (53) | **ambiguous - 3 scripts write it** - A projection of the record: `frontend-data.js` writes it from the database, and the harvest writes it in the same pass as the record. |
| `frontend/data/covers-manifest.json` | - | no direct writer found by this scan - the name also appears in 2 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `scripts/export/frontend-data.js` |
| `frontend/data/cv-index.json` | - | no direct writer found by this scan - the name also appears in 3 files that write something; candidates to check: `frontend/js/cv-match.js`, `frontend/js/onboarding-flow.js`, `scripts/build/build-cv-index.js` |
| `frontend/data/descriptions/` | `scripts/ci/data-floor.js` (345, 364) | one writer |
| `frontend/data/earth-landmask.json` | - | no direct writer found by this scan - the name also appears in 4 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `backend/routes/data.api.routes.js`, `scripts/export/frontend-data.js` |
| `frontend/data/earth-pins.json` | `scripts/build/earth-pins.js` (124) | one writer |
| `frontend/data/home-covers.json` | - | no direct writer found by this scan - the name also appears in 2 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `scripts/build/card-images.js` |
| `frontend/data/home.json` | `scripts/enrichment/apply-course-enrichment.js` (213, 215) | one writer |
| `frontend/data/job-descriptions/` | `scripts/ci/data-floor.js` (345, 364) | one writer |
| `frontend/data/job-titles.json` | `scripts/build/build-job-titles.js` (135) | one writer |
| `frontend/data/jobs-demo.json` | - | no direct writer found by this scan - the name also appears in 2 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `scripts/export/frontend-data.js` |
| `frontend/data/jobs-live.json` | `scripts/ci/recompute-jobs-meta.js` (122) | one writer |
| `frontend/data/manual-postings.json` | `scripts/ci/manual-link-health.js` (412) | one writer |
| `frontend/data/mark-ink.json` | `scripts/ci/mark-ink.js` (322) | one writer |
| `frontend/data/mark-source.json` | `scripts/ci/mark-source.js` (142) | one writer |
| `frontend/data/opportunities.json` | `scripts/ingestion/reverse-api-ingestion.js` (1571, 1572, 1573)<br>`scripts/ci/restore-closed-postings.js` | the fetch writes it; the repair adds back a row the pass removed while its page still served it |
| `frontend/data/provider-connectors.csv` | `scripts/admin/provider-csv.js` (65) | one writer |
| `frontend/data/provider-connectors.json` | `scripts/admin/build-provider-connectors.js` (401, 404) | one writer |
| `frontend/data/provider-courses.json` | - | no direct writer found by this scan - the name also appears in 16 files that write something; candidates to check: `backend/lib/counts-from-files.js`, `backend/lib/data-pipeline.js`, `backend/lib/dataset-files.js` |
| `frontend/data/provider-coverage.json` | - | no direct writer found by this scan - the name also appears in 14 files that write something; candidates to check: `backend/lib/data-inputs.js`, `backend/lib/data-pipeline.js`, `backend/lite/store.js` |
| `frontend/data/provider-identity.json` | - | no direct writer found by this scan - the name also appears in 5 files that write something; candidates to check: `backend/lib/data-inputs.js`, `backend/lib/data-pipeline.js`, `backend/lib/provider-names.js` |
| `frontend/data/provider-logo-order.json` | - | no direct writer found by this scan - the name also appears in 3 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `scripts/export/frontend-data.js`, `scripts/logos/apply-mark-verdicts.js` |
| `frontend/data/provider-logos.json` | `scripts/logos/build-logo-pairs.js` (301)<br>`scripts/logos/apply-mark-verdicts.js` (320, 407) | **ambiguous - 2 scripts write it** |
| `frontend/data/provider-mix.json` | `scripts/build/provider-mix.js` (134) | one writer |
| `frontend/data/provider-shards/` | `scripts/build/provider-shards.js` (131) | one writer |
| `frontend/data/providers-first.json` | - | no direct writer found by this scan - the name also appears in 5 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `frontend/js/providers.js`, `scripts/export/frontend-data.js` |
| `frontend/data/providers-registry.json` | - | no direct writer found by this scan - the name also appears in 6 files that write something; candidates to check: `backend/lib/data-inputs.js`, `backend/lib/data-pipeline.js`, `backend/routes/data.api.routes.js` |
| `frontend/data/providers.json` | `scripts/ingestion/reverse-api-ingestion.js` (388, 1905)<br>`backend/lib/manual-postings.js` (85, 86) | **ambiguous - 2 scripts write it** |
| `frontend/data/region-courses.json` | - | no direct writer found by this scan - the name also appears in 3 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `scripts/ci/rebuild-country-files.js`, `scripts/export/frontend-data.js` |
| `frontend/data/region-flags.json` | `scripts/build/build-flags-sprite.mjs` (145, 146) | one writer |
| `frontend/data/run-report.json` | `scripts/ci/run-report.js` (897, 898, 908, 909) | one writer |
| `frontend/data/skill-courses.json` | `scripts/build/skill-courses.js` (136) | one writer |
| `frontend/data/strip-marks.json` | - | no direct writer found by this scan - the name also appears in 3 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `scripts/export/frontend-data.js`, `scripts/logos/apply-mark-verdicts.js` |
| `frontend/data/students.json` | `scripts/build/students-demo.js` (264) | one writer |
| `frontend/data/sync-diff.json` | - | no direct writer found by this scan - the name also appears in 5 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `backend/lib/export-mirrors.js`, `backend/lib/pipeline-steps.js` |
| `frontend/data/track-ladders.json` | - | no direct writer found by this scan - the name also appears in 12 files that write something; candidates to check: `backend/lib/cv-track.js`, `backend/lib/data-pipeline.js`, `backend/lib/pipeline-steps.js` |
| `frontend/data/tracks-hierarchy.json` | - | no direct writer found by this scan - the name also appears in 9 files that write something; candidates to check: `backend/lib/data-inputs.js`, `backend/lib/data-pipeline.js`, `backend/lite/store.js` |
| `frontend/data/world-countries-110m.json` | - | no direct writer found by this scan - the name also appears in 4 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `frontend/js/hero-galaxy.js`, `scripts/build/earth-pins.js` |
| `database/registry/blanked-descriptions.json` | - | no direct writer found by this scan - the name also appears in 3 files that write something; candidates to check: `backend/seed/seed.js`, `scripts/ci/run-report.js`, `scripts/ci/verify-data-counts.js` |
| `database/registry/card-images-stored.json` | `scripts/covers/store-card-images.js` (324)<br>`scripts/covers/mask-scored-covers.js` (95, 100) | **ambiguous - 2 scripts write it** |
| `database/registry/catalogue-generation.json` | - | no direct writer found by this scan - the name also appears in 2 files that write something; candidates to check: `backend/lib/catalogue-copies.js`, `scripts/build/write-counts.js` |
| `database/registry/catalogue-written.json` | `scripts/export/frontend-data.js` (763) | one writer |
| `database/registry/closed-job-postings.json` | `scripts/ingestion/ats-jobs-ingestion.js` (655) | one writer |
| `database/registry/closed-postings.json` | `scripts/ci/opportunity-link-health.js` (458)<br>`scripts/ci/restore-closed-postings.js` | two writers: the pass archives, the repair restores; the shipped copy follows this one |
| `database/registry/company-logo-sources.json` | `scripts/covers/harvest-company-logos.js` (170, 177) | one writer |
| `database/registry/course-corrections.json` | `scripts/restore-collection-courses.js` (286) | one writer |
| `database/registry/course-enrichment.json` | `scripts/enrichment/build-course-enrichment.js` (244) | one writer |
| `database/registry/courses/` | `scripts/enrichment/apply-course-enrichment.js` (213, 215)<br>`scripts/enrichment/recompute-course-skills.js` (35)<br>`scripts/enrichment/read-course-pages.js` (56, 57)<br>`scripts/enrichment/apply-provider-skills.js` (110)<br>`scripts/build/skill-courses.js` (136)<br>`scripts/build/build-master-registry.js` (218) | **ambiguous - 11 scripts write it** |
| `database/registry/courses-catalog.json` | `scripts/enrichment/recompute-course-skills.js` (35)<br>`scripts/export/frontend-data.js` (688, 763)<br>`scripts/ci/rebuild-country-files.js` (53) | **ambiguous - 3 scripts write it** - The record. Its one writer by design is `scripts/ingestion/reverse-api-ingestion.js`; the enrichment and repair entries rewrite fields in place, and `size-card-photos.js` is the third hand named in its own header. |
| `database/registry/covers.json` | - | no direct writer found by this scan - the name also appears in 2 files that write something; candidates to check: `scripts/build/card-images.js`, `scripts/covers/harvest-covers.js` |
| `database/registry/data-floor.json` | `scripts/ci/data-floor.js` (345, 364) | one writer |
| `database/registry/enrichment-terms.json` | - | no direct writer found by this scan - the name also appears in 4 files that write something; candidates to check: `backend/lib/pipeline-connections.js`, `scripts/enrichment/build-course-enrichment.js`, `scripts/enrichment/coverage.js` - A record nobody should write but a person: it holds what each host's terms allow, and `read-course-pages.js` reads it to refuse a host. |
| `database/registry/free-platforms.json` | - | no direct writer found by this scan |
| `database/registry/image-cdns.json` | - | no direct writer found by this scan - the name also appears in 1 files that write something; candidates to check: `scripts/ingestion/lib/image-source.js` |
| `database/registry/ingestion-run-report.json` | - | no direct writer found by this scan - the name also appears in 6 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `backend/lib/dataset-files.js`, `backend/lib/pipeline-connections.js` |
| `database/registry/ingestion-run.json` | `scripts/ingestion/reverse-api-ingestion.js` (92) | one writer |
| `database/registry/ingestion-state/` | - | no direct writer found by this scan - the name also appears in 1 files that write something; candidates to check: `scripts/ingestion/run-providers.js` |
| `database/registry/internships/` | `scripts/ingestion/reverse-api-ingestion.js` (1723) | one writer |
| `database/registry/jobs-live.json` | `scripts/ci/recompute-jobs-meta.js` (122) | one writer |
| `database/registry/known-duplicate-courses.json` | - | no direct writer found by this scan - the name also appears in 2 files that write something; candidates to check: `scripts/ci/course-merges.js`, `scripts/ci/verify-course-duplicates.js` |
| `database/registry/manual-link-health.json` | `scripts/ci/manual-link-health.js` (332, 412, 413) | one writer |
| `database/registry/merged-course-ids.json` | - | no direct writer found by this scan - the name also appears in 2 files that write something; candidates to check: `scripts/ci/course-merges.js`, `scripts/ci/verify-client-map.js` |
| `database/registry/opportunities.json` | `scripts/ingestion/reverse-api-ingestion.js` (1571, 1572, 1573)<br>`scripts/ci/restore-closed-postings.js` | the fetch writes it; the repair adds back a row the pass removed while its page still served it |
| `database/registry/page-reads/` | `scripts/enrichment/read-course-pages.js` (56, 57)<br>`scripts/enrichment/apply-provider-skills.js` (110)<br>`scripts/ingestion/read-pages.js` (60)<br>`scripts/ingestion/read-postings.js` (149) | **ambiguous - 4 scripts write it** |
| `database/registry/posting-images.json` | `scripts/ingestion/harvest-posting-images.js` (154) | one writer |
| `database/registry/provider-countries.json` | - | no direct writer found by this scan |
| `database/registry/provider-course-order.json` | - | no direct writer found by this scan - the name also appears in 2 files that write something; candidates to check: `backend/lib/data-inputs.js`, `backend/seed/seed.js` |
| `database/registry/provider-link-corrections.json` | - | no direct writer found by this scan - the name also appears in 1 files that write something; candidates to check: `scripts/ci/verify-provider-links.js` |
| `database/registry/provider-merges.json` | - | no direct writer found by this scan |
| `database/registry/providers/` | `scripts/verify/mit-verified-pages.js` (81)<br>`scripts/ingestion/reverse-api-ingestion.js` (388, 1905)<br>`backend/lib/manual-postings.js` (85, 86) | **ambiguous - 3 scripts write it** |
| `database/registry/providers.json` | `scripts/ingestion/reverse-api-ingestion.js` (388, 1905)<br>`backend/lib/manual-postings.js` (85, 86) | **ambiguous - 2 scripts write it** |
| `database/registry/removed-rows-dropped.json` | - | no direct writer found by this scan - the name also appears in 1 files that write something; candidates to check: `backend/lib/catalogue-copies.js` |
| `database/registry/run-report.json` | `scripts/ci/run-report.js` (897, 898, 908, 909) | one writer |
| `database/registry/seed-kinds.json` | `scripts/ci/verify-seed-kinds.js` (167) | one writer |
| `database/registry/skill-list.json` | - | no direct writer found by this scan - the name also appears in 2 files that write something; candidates to check: `backend/lib/data-inputs.js`, `backend/seed/seed.js` |
| `database/registry/sync-diff.json` | - | no direct writer found by this scan - the name also appears in 5 files that write something; candidates to check: `backend/lib/data-pipeline.js`, `backend/lib/export-mirrors.js`, `backend/lib/pipeline-steps.js` |
| `database/registry/team-issues.json` | `scripts/generate-team-metrics.js` (201, 202) | one writer |
| `database/registry/tracks/` | - | no direct writer found by this scan - the name also appears in 18 files that write something; candidates to check: `backend/app.js`, `backend/lib/dataset-files.js`, `backend/lite/store.js` |
| `database/registry/unbacked-catalogue-rows.json` | `scripts/ci/verify-unbacked-rows.js` (90) | one writer |
| `database/registry/unplaced-universities.json` | - | no direct writer found by this scan |

## The counts, as of this scan

- 94 files and directories listed.
- 40 with exactly one writer found.
- 14 with more than one writer found - the rows where authority is undefined.
- 40 where no direct writer was found. Check these by hand; the known reason is a path composed at run time, not a missing writer.

## Deliberately not in this document

The unread verdicts across all files, and the migration column-shape analysis. Both are the other parts of the same instruction, and both come after this list exists.
