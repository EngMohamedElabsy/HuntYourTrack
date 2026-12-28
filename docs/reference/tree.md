# What lives where

Three things share this repository: the product (`backend/` and `frontend/`), the data it serves
(`database/`), and the pipeline that keeps the data current (`scripts/`, with the record of what
each run did in `database/registry/`). Read a folder by which of the three it belongs to.

| top level | its job |
| --- | --- |
| `backend/` | the server: routes, controllers, the SQL and Mongo layers, the seed, lite mode, the CV engine. |
| `frontend/` | the site, and the only folder GitHub Pages serves. Nothing that is not served belongs in it. |
| `database/` | the data, named by the store it is for: `mysql/` the migrations in role folders, the manifest that orders them and the seed rows that go with them, `mongodb/` the JSON the API falls back to when Mongo is unreachable, `registry/` the harvest record and the hand-kept inputs, `checks/` the evidence files a check reads. |
| `scripts/` | everything run from a command line, grouped by the job it does. |
| `tests/` | the tests, enumerated by `tests/test-list.txt` and run by `scripts/test/run-tests.js`. |
| `docs/` | the written record: architecture by schema version, design, project log, reference. |
| `layouts/` | the page shell the build expands. It is source for `scripts/build/pages.js` and it must not ship, which is why it is not under `frontend/`. |
| `scripts/roadmap/` | the Python generator for the roadmap data. |
| `deploy/k8s/` | the deployment manifests. They are not how the stack is run (that is `docker-compose.yml`), which is what the folder's own README says. |
| `.github/` | the workflows. |
| root files | `package.json` and its lock, `Dockerfile`, `docker-compose.yml`, `playwright.config.ts`, `README.md`, and the four dotfiles git and the toolchain read. |

## The root of `scripts/`

Nothing sits at the root of `scripts/`. A script is in a folder named for the job it does, and the
four that are called from outside the folder tree are in one too: `docker/` holds the entrypoint and
the four steps it calls on every boot, `test/` holds the suite runner and the list tool.

A reader who opens `scripts/` sees what the pipeline does, not what happened to be run last.

## The fifteen folders in `scripts/`

A new script belongs in the folder whose sentence it fits. If it fits none of them, the folder is
wrong, not the script.

| folder | what belongs in it |
| --- | --- |
| `docker/` | the image's entrypoint and the steps it calls on every boot: wait for both databases, apply the migrations, check the schema is complete, seed once, report what accounts exist. |
| `test/` | the suite runner `npm test` calls and the tool that keeps `tests/test-list.txt` sorted. |
| `reports/` | the team metrics the metrics workflow publishes. |
| `admin/` | commands an operator runs against a live database: backfills, connector builds, the manual admin, the provider CSV. |
| `build/` | generators that write a shipped file from the record: pages, course and provider shards, card images, the flags sprite, the CV index, job titles, the master registry, the derived data. |
| `ci/` | the checks and gates CI runs, and the one-shot repairs used during an incident, kept beside the check that now holds the rule. |
| `covers/` | the cover-image harvest: harvesting, masking, measuring the mark's ink, storing, retrying, the rating band. |
| `enrichment/` | course enrichment: reading a course's own pages and turning them into skills, with its extractors in `lib/`. |
| `export/` | the one export that writes `frontend/data/` from the database. |
| `ingestion/` | the collectors: providers, postings, page reads, ATS jobs, instructor names, and the description helpers in `lib/`. |
| `lib/` | code shared between scripts that is not a script itself. |
| `local/` | what only makes sense on someone's machine: bringing the stack up, gating the databases, the test accounts, the loopback, the refresh. |
| `logos/` | the logo pipeline: pairs, marks, the recorded verdicts, symbol cuts, wordmark halves. |
| `maintenance/` | housekeeping against the data that no run depends on: purging orphan publications, putting back the courses a collection blurb took out. |
| `verify/` | proofs that a seeded database matches the record: the records check, the connector seed proof, the verified pages. |

## Where data lives, and the three places it looks like it does not

`frontend/data/` is the one folder for data a page reads, and its four subdirectories
(`course-shards/`, `descriptions/`, `job-descriptions/`, `provider-shards/`) are written and read by
computed paths. Measured on 25 December 2026: 48 files sit at its top level and every one of them is
named by a reader; the computed directory constants point at `frontend/data/`, `frontend/assets/logos/`
for images, `database/checks/` for the link-check records and `database/registry/ingestion-state/` for
run state, and nowhere else.

Three things look stray and are not:

- `frontend/assets/logos/crop-map.json` and `manifest.json` are the logo assets' own metadata. They sit
  beside the images they describe rather than in `frontend/data/`, because a reader of the logo
  pipeline opens that folder and expects the record of what it holds to be in it.
- `frontend/assets/card-images/` is a retired path. `scripts/covers/store-card-images.js` clears it if
  it is ever present; it is absent today.
- `database/checks/` holds the dated link-check files. They are evidence a run reads, not data a page
  serves, which is why they are beside the registry rather than in `frontend/data/`.

## What is deliberately not grouped

- **`tests/` is flat on purpose.** 385 test files sit at its root rather than in folders by area.
  Splitting them touches every `require`, `tests/test-list.txt` and the wiring test, and it buys a
  reader less than the folder map above does. Left as it is, on purpose, not by accident.
- **`database/checks/` holds one file.** It is the evidence a check compares against, and two
  scripts read it by name; a folder of one is honest about that.
- **`layouts/` stays at the root.** It is build input that must not be served, so it can be in
  neither `frontend/` nor `scripts/`.
