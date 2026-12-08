# Architecture

HuntYourTrack is one static site, one Node process, and one nightly collector. The site is what a
visitor loads from GitHub Pages. The process serves the same site locally and answers `/api/v1` from
MySQL and MongoDB, or from the shipped dataset when no database is reachable. The collector writes the
dataset the site and the API both read.

The three diagrams below are generated from the sources in this folder. Each `.puml` is the source of
truth; the `.png` and `.svg` next to it are renders committed so the images display on GitHub without a
PlantUML server.

## Component view

![Component diagram](component.png)

[PlantUML source](component.puml) | [SVG](component.svg)

What the picture says, in words:

| Component | Folder | Responsibility |
| --- | --- | --- |
| Static site | `frontend/` | 17 pages, 45 JS modules, 9 stylesheets, the shipped dataset, logos and images. No build step: the files are the product. |
| API process | `backend/server.js` -> `backend/app.js` | Express app: CORS, compression, request log, static files, `/api/v1`, the site's own 404 page, one error handler. |
| Mode resolver | `backend/mode.js` | `DATABASE_MODE=auto` probes MySQL and serves `full` when it answers, `lite` when it does not. `full` and `lite` pin the layer. |
| API routers | `backend/routes/*.api.routes.js` | health, auth, catalog, opportunities, social, messages, trust, admin, roadmap, cv, data, postings. |
| Legacy bridge | `backend/routes/legacy.bridge.js` | Hands anything the new routers do not answer to the first-generation routers (`auth`, `courses`, `opportunities`, `cv`, `registry`), unchanged, with the original 16 KB body limit and rate limiter. |
| Data access | `backend/db/mysql.js`, `backend/db/mongo.js`, `backend/lite/` | MySQL pool, MongoDB collections, and the in-memory dataset layer. All three produce the same row shapes, so the response mappers are shared. |
| CV engine | `backend/cv/` | Deterministic keyword match against the catalogue's own skill vocabulary. No model call. |
| Collector | `scripts/ingestion/`, `scripts/ci/`, `backend/sync/` | Fetch, normalise, gate, dedupe, publish, report, and the guard that fails a bad run. |
| Delivery | `.github/workflows/`, `Dockerfile.app`, `docker-compose.yml`, `k8s/` | Pages deploy, nightly cron, CI, the container stack, and manifests that have not been applied. |

### API surface

`/api/v1` answers: `health`, `auth/*` (sign in, sign up, profile, logout), `courses`, `providers`,
`tracks`, `search`, `meta/facets`, `internships`, `jobs`, `applications`, `follows`, `saves`,
`saved-searches`, `notifications`, `threads`, `messages`, `reports`, `moderation`, `roadmap`,
`admin/*`, `cv/analyze`, `cv/sample`, `cv/parse-keywords`, `cv/ats-keywords`, `cv/generate`,
`data/<file>.json`, `opportunities` (employer postings), `approvals`, and `/api/health` as an alias.

## Deployment view

![Deployment diagram](deployment.png)

[PlantUML source](deployment.puml) | [SVG](deployment.svg)

Three shapes ship, and the first two are in use:

1. **GitHub Pages** serves `frontend/` (and the data files the site reads) as a static artifact.
   `.github/workflows/deploy.yml` verifies the data counts, stamps asset versions, uploads the artifact
   and deploys.
2. **docker compose** runs three containers: `app` from `Dockerfile.app` on port 3000, `mysql:8.0.36`
   published on 3307, `mongo:7.0.14` published on 27018, on one bridge network, with health checks that
   gate the app's start. One process serves the site and the API, so there is no nginx and no separate
   frontend service. `docker-compose.legacy.yml` keeps the earlier five-service stack unchanged.
3. **k8s/** holds manifests for the same stack: namespace, ConfigMap, Secret template, MySQL and MongoDB
   Deployments with PVCs, the app Deployment (2 replicas) and Service, an Ingress, an ingestion CronJob
   and a migrate Job. Nothing here has been applied to a cluster; `k8s/README.md` says so and gives the
   apply order.

The fourth way to run it is a plain machine: `npm start` (auto), `npm run start:full`, or
`npm run start:lite` with no database at all.

## Data stores

![ERD](erd.png)

[PlantUML source](erd.puml) | [SVG](erd.svg) | [generator](tools/make-erd.py)

**MySQL** (`huntyourtrack`) holds 31 tables, and they come from two generations of schema that both
still answer:

- `database/sql/001..005` create 8 tables (`roles`, `users`, `student_profiles`, `sessions`,
  `opportunity_applications`, `courses_catalog`, `student_course_enrollments`,
  `completion_verifications`). The first-generation routers behind `legacy.bridge.js` query these, so a
  full-mode install needs them.
- `database/sql/core/001_schema.sql` creates 20 tables (`app_users`, `admin_scopes`, `app_sessions`,
  `providers`, `courses`, `course_skills`, `course_completions`, `internships`, `internship_skills`,
  `jobs`, `job_skills`, `applications`, `follows`, `saved_items`, `message_threads`, `messages`,
  `reports`, `moderation_queue`, `notifications`, `seed_runs`), and `007_user_roadmaps.sql` and
  `010_employer_postings.sql` add two more.
- `schema_migrations` is written by `backend/db/migrate.js` itself: one row per applied file.

That is 31. The ERD is generated from those files, in the order the migrator applies them, so it cannot
drift from the schema unless someone forgets to rerun the generator.

**MongoDB** (`huntyourtrack_catalog`) holds what is not relational: `course_details`,
`course_localizations`, `message_threads`, `event_log`, `saved_searches`, `taxonomies`, plus the
collector's `courses`, `opportunities`, `sync_log` and `ingestion_logs`. Note the overlap: MySQL also has
a `message_threads` table and a `courses` table. The relational copy is the one the API reads in full
mode; the Mongo copies are the collector's own record and the log.

**The shipped dataset** in `frontend/data` is the third store and the one the site reads directly. It is
written by the collector and served as static files, which is why the site works on Pages with no API at
all.

## The ingestion pipeline

![Ingestion sequence](ingestion-sequence.png)

[PlantUML source](ingestion-sequence.puml) | [SVG](ingestion-sequence.svg)

One run, as `daily-catalog-sync.yml` executes it: **registry -> connectors -> normaliser -> gate ->
dedupe -> publish -> report -> guard**. The stages map onto files like this:

| Stage | Where it lives | What it does |
| --- | --- | --- |
| Source registry | `database/registry/providers/providers.json`, the lists at the top of the two collectors | Which providers and boards are read, and which are paused |
| Connectors | `scripts/ingestion/reverse-api-ingestion.js`, `scripts/ingestion/ats-jobs-ingestion.js` | One function per source family, each with its own paging and its own failure mode |
| Normaliser | `backend/lib/shapes.js`, `toRow()`, `makeRow()` | One row shape for every source; nothing invented |
| Gate | `isSoft404()`, the HTTP 200 and `og:image` checks, `isGenuineInternshipTitle()`, `scripts/ci/verify-data-counts.js` | A record that fails is counted and dropped, never published |
| Dedupe | `normaliseUrl()`, `slugOfUrl()`, `backend/lib/job-identity.js` | One posting, one canonical URL, one row |
| Publish | the write block in `reverse-api-ingestion.js`, then `npm run data:export` from the database | All three catalogue copies in one run; `counts.json` is written by the export, not by the fetch, so the numbers and the rows have one producer |
| Report | `meta.boards` in `jobs-live.json`, `ingestion_logs`, `sync_log`, `.data/sync-log.json` | Per-source run history, so a broken source is visible the morning after |
| MySQL sync | `backend/sync/run.js` -> `live.js` -> `reconcile.js` | Insert, update, mark `stale = 1`; never delete |

### Connector contract

The contract we want is Airbyte's four verbs, `spec` / `discover` / `read` / `state`: each connector
declares the fields it can produce, pages with its own cursor, and keeps its own incremental state. This
is what exists today against that contract:

| Connector | Read with | Emits | State kept |
| --- | --- | --- | --- |
| Coursera `courses.v1` | `start`/`limit` paging, 100 per page, up to `--max-pages`, 250 ms between calls | Course rows (`toRow`) | No cursor between runs; the merge key against the shipped file is what stops duplicate work |
| Coursera `partners.v1` | Ids in batches of 40 | Partner names only; a missing name never drops a course | None |
| Canonical open courses | Fixed list in code, each page fetched | Verified course rows with `og:image` | The list itself |
| Internship boards | Fixed list in code, plus expiry pruning | Internship rows | Rows are pruned when the deadline has passed |
| ATS boards (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Amazon.jobs) | Per board slug, capped per board | Job rows (`makeRow`) | Per-board `returned` / `included` / `outcome` in `meta.boards`; a failed board keeps the rows it contributed last time |

Two parts of the contract are not implemented yet, and are listed under known gaps below: a persisted
per-source cursor, and a machine-readable `spec` per connector.

### Two decisions the diagrams encode

- **No orchestrator service.** The schedule is the cron in `.github/workflows/daily-catalog-sync.yml`.
  There is also an optional `k8s/07-ingestion-cronjob.yaml` and the collector's own `--daemon` interval.
  No queue, no scheduler daemon, no worker pool service is deployed.
- **No model in the nightly path.** Nothing in the collector, the normaliser, the gate or the publish
  step calls a model provider. The CV feature is a deterministic keyword match. The tooling survey in
  [references.md](references.md) is explicit that a model in the nightly path would mean paying to
  re-derive the same result every night.

## Known gaps

These are true today and are recorded rather than papered over:

- **No per-source cursor.** Each run re-reads the first N pages of the Coursera catalogue. The merge
  against the shipped file prevents damage but not wasted work.
- **No `spec` declaration.** A connector's field coverage is implicit in its row builder, not declared.
- **Three catalogue copies.** `frontend/data`, `database/nosql` and `database/registry` hold the same
  rows. The collector writes all three in one run and `verify-data-counts.js` compares them, which is
  what keeps them honest, but it is still three files.
- **Two schema generations.** 8 legacy tables exist only for the first-generation routers. They cannot
  be removed until those routers are.
- **k8s manifests are unapplied.** They parse and reference only names the repository defines, but no
  cluster has run them.
- **`message_threads` and `courses` exist in both stores.** The relational copy is authoritative in full
  mode; the Mongo copies are the collector's record.

## Regenerating the diagrams

PlantUML and Graphviz are needed once, locally. The jar is not committed.

```bash
# PlantUML 1.2024.7 or newer; Graphviz `dot` must be on PATH for the ERD
curl -sSLo plantuml.jar https://repo1.maven.org/maven2/net/sourceforge/plantuml/plantuml/1.2024.7/plantuml-1.2024.7.jar

# ERD first: it is generated from the migrations
python3 docs/architecture/tools/make-erd.py

cd docs/architecture
java -DPLANTUML_LIMIT_SIZE=20000 -jar ../../plantuml.jar -tpng -Sdpi=110 *.puml
java -DPLANTUML_LIMIT_SIZE=20000 -jar ../../plantuml.jar -tsvg *.puml
```

`make-erd.py --check` fails when `erd.puml` no longer matches `database/sql`, so it can be wired into CI
as-is.
