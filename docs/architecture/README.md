# Architecture

HuntYourTrack is one static site, one Node process, and one nightly collector. The site is what a visitor
loads. The process serves the same site locally and answers `/api/v1` from MySQL and MongoDB, or from the
shipped dataset when no database is reachable. The collector writes the dataset that the site and the API
both read. The catalog pipeline makes no model call. The one endpoint that can is
`POST /api/v1/cv/generate`, which writes a two-sentence CV summary and calls Gemini when `GEMINI_API_KEY` is
set, falling back to a fixed template when it is not.

This document is the long version. The README is a short page that sends a reader here, with a diagram
of the five pieces and a row of badges naming the stack.

Every figure the site prints about its own data, the file each one is counted from and the command
that recomputes it are in [data-figures.md](data-figures.md).

## The map of the product

Five documents describe the product as the code behaves, each with file paths, routes and
measurements rather than intentions:

- [system-map.md](system-map.md): every route and page, the modules it loads, the endpoints it calls, the tables it reads, and the API/mirror split.
- [data-paths.md](data-paths.md): a course from the catalogue to a roadmap, and a student from a profile to a recommendation, hop by hop with every change of shape.
- [roles-and-permissions.md](roles-and-permissions.md): the four roles, what the API gates, what the page gate does, and the signed-in-admin defect that was fixed plus what is still inconsistent.
- [navigation-audit.md](navigation-audit.md): every destination, which surface offers it, and which ones no menu offers.
- [target-navigation.md](target-navigation.md): the navigation the site should have, per audience, with the surface and the name of every destination.
- [navigation-implementation-brief.md](navigation-implementation-brief.md): the shell lane's brief for building it - files, line ranges, what each step must not break, and what to measure in a browser.
- [server-page-gating-spec.md](server-page-gating-spec.md): the spec for closing client-side page gating at the server - which pages, what the server knows, three shapes of the fix and their trade-offs, and what to measure.
- [structural-problems.md](structural-problems.md) and [what-to-build-next.md](what-to-build-next.md): what the shape costs the person using it, and the six things worth building in order.

## Component view

![Component diagram](component.png)

[PlantUML source](component.puml) | [SVG](component.svg)

| Component | Folder | Responsibility |
| --- | --- | --- |
| Static site | `frontend/` | 18 pages, 58 JavaScript modules, 17 stylesheets, 31 data files plus three shard folders, logos and images. No build step: the files are the product. |
| API process | `backend/server.js`, `backend/app.js` | Express app: CORS, compression, request log, static files, `/api/v1`, the site's own 404 page, one error handler. |
| Mode resolver | `backend/mode.js` | `DATABASE_MODE=auto` probes MySQL and serves `full` when it answers, `lite` when it does not. `full` and `lite` pin the layer. |
| API routers | `backend/routes/*.api.routes.js` | health, auth, catalog, opportunities, social, messages, trust, admin, roadmap, cv, data, postings. |
| Legacy bridge | `backend/routes/legacy.bridge.js` | Anything the current routers do not answer falls through to the first-generation routers, unchanged. |
| Data access | `backend/db/mysql.js`, `backend/db/mongo.js`, `backend/lite/` | MySQL pool, MongoDB collections, and the file-backed dataset layer. All three produce the same row shapes, so the response mappers are shared. |
| CV engine | `backend/cv/` | Deterministic keyword match against the catalog's own skill vocabulary, so the same CV and the same catalog give the same score. The separate CV summary endpoint can call Gemini when a key is configured, and returns a fixed template when it is not. |
| Collector | `scripts/ingestion/`, `scripts/ci/`, `backend/sync/` | Fetch, normalize, gate, dedupe, publish, report, and the guard that fails a bad run. |
| Delivery | `.github/workflows/`, `Dockerfile`, `docker-compose.yml`, `k8s/` | Pages deploy, nightly cron, CI, the container stack, and manifests that have not been applied. |

## The four surfaces

| Surface | Pages | Data it needs |
| --- | --- | --- |
| Public catalog | `index.html`, `courses`, `internships`, `jobs`, `providers`, `provider`, `details`, `search`, `explore`, `roadmap` | the dataset only. Works with no API, which is why the hosted site is browsable. |
| Sign in and account recovery | `auth`, `reset` | the API. These are the first surfaces that stop working on a static host. |
| Student workspace | `student`, `onboarding` | the dataset plus an account: saves, follows, applications, CV checks, roadmaps |
| Employer workspace | `employer` | an employer account: postings, applicants, approval state |
| Admin console | `admin` | an administrator account and one or more of the seven console permissions |

Everything that needs an account goes through `frontend/js/api-config.js` and
`frontend/js/api-required.js`. On a page served by this process the API is the same origin and is used
directly. From `file://` there is no API on that origin, so `useServer` stays false and
every read comes from the shipped JSON. The account surfaces then render in read-only mode: the real
panels are drawn from the export, a bar at the top of the page says "Read-only: shipped data, no server.
Writes are off.", and each control that would write is disabled and answers with the reason instead of
pretending. A `?api=` query parameter or `HYT_API.use()` points a page at a backend without editing any
file, which is how the deployed site can be demonstrated against a local server.

## The API

One process, one port, one prefix. `/api/v1` answers health, auth (sign in, sign up, profile, password
reset, logout), courses, providers, tracks, search, facets, internships, jobs, applications, follows,
saves, saved searches, notifications, message threads, reports and moderation, roadmap, the CV endpoints,
employer opportunities and approvals, the admin routes, and `data/<file>.json`. There are 198 route
registrations across the routers and the lite layer, counted by grepping `router.get|post|put|patch|delete`
in `backend/routes/*.api.routes.js` and `backend/lite/routes.js`.

Authentication is a bearer token signed with `TOKEN_SECRET`, valid for `TOKEN_TTL_SECONDS` (seven days by
default). The token names a session row, and the session row is what actually authenticates a request, so
revoking a session ends the token. Passwords are hashed with bcrypt at `BCRYPT_ROUNDS` (10 by default).

Authorisation has two levels. A route needs an account, or it needs an administrator. Inside the console
each of the thirteen sections maps to one of seven permissions (`view_numbers`, `manage_users`,
`manage_catalogue`, `approve_posts`, `moderate_reports`, `answer_support`, `manage_settings`), and the
console hides every section an account does not hold. That is where the section permissions are enforced:
they decide what an administrator is shown and offered. They do not yet decide what every API route
accepts.

## Data stores

This is the whole schema as a shape: fifty-one tables and their relationships, zoomed out. Zoom in, or
open the domain you want from [mermaid/](mermaid/) - that is where the keys and the relationship columns
are, and where a table can be read without hunting across the page.

`accounts` draws here as a box with no columns. That is a known gap in `tools/make-erd.py`, which does not
emit it as an entity even though `database/sql/core/016_accounts.sql` creates it; it is not a broken
schema, and it shows the same way in all twelve version diagrams.

The same schema cut into seven domains, each with its keys and the columns its relationships are built on,
is in [mermaid/](mermaid/). The PNG, the SVG and the PDF stay for printing, and `erd.puml` is still the
source every one of them is rendered from.

```mermaid
erDiagram
  account_media {
  }
  accounts {
  }
  admin_head_transfers {
  }
  admin_scopes {
  }
  app_password_resets {
  }
  app_sessions {
  }
  app_users {
  }
  applications {
  }
  arabic_courses {
  }
  completion_verifications {
  }
  connector_sources {
  }
  course_attributes {
  }
  course_completions {
  }
  course_listings {
  }
  course_skills {
  }
  courses {
  }
  courses_catalog {
  }
  cv_files {
  }
  employer_invitations {
  }
  employer_members {
  }
  employer_postings {
  }
  follows {
  }
  internship_skills {
  }
  internships {
  }
  job_skills {
  }
  jobs {
  }
  message_reactions {
  }
  message_threads {
  }
  messages {
  }
  moderation_queue {
  }
  notifications {
  }
  opportunity_applications {
  }
  profile_publications {
  }
  provider_connector_runs {
  }
  provider_connectors {
  }
  providers {
  }
  record_verifications {
  }
  reports {
  }
  roles {
  }
  saved_items {
  }
  schema_migrations {
  }
  seed_runs {
  }
  service_actions {
  }
  sessions {
  }
  skill_index {
  }
  student_achievements {
  }
  student_course_enrollments {
  }
  student_profiles {
  }
  user_roadmaps {
  }
  users {
  }
  verification_runs {
  }
  users }o--|| roles : "role_id"
  student_profiles }o--|| accounts : "account_id"
  sessions }o--|| accounts : "account_id"
  opportunity_applications }o--|| accounts : "account_id"
  student_course_enrollments }o--|| accounts : "account_id"
  completion_verifications }o--|| accounts : "account_id"
  admin_scopes }o--|| accounts : "account_id"
  admin_scopes }o--|| app_users : "granted_by"
  app_sessions }o--|| app_users : "user_id"
  courses }o--|| providers : "provider_id"
  course_skills }o--|| courses : "course_id"
  course_completions }o--|| app_users : "user_id"
  course_completions }o--|| courses : "course_id"
  internships }o--|| providers : "provider_id"
  internship_skills }o--|| internships : "internship_id"
  jobs }o--|| providers : "provider_id"
  job_skills }o--|| jobs : "job_id"
  applications }o--|| app_users : "user_id"
  applications }o--|| courses : "course_id"
  applications }o--|| internships : "internship_id"
  applications }o--|| jobs : "job_id"
  applications }o--|| accounts : "decided_by_user_id"
  follows }o--|| app_users : "user_id"
  follows }o--|| providers : "provider_id"
  saved_items }o--|| app_users : "user_id"
  saved_items }o--|| courses : "course_id"
  saved_items }o--|| internships : "internship_id"
  saved_items }o--|| jobs : "job_id"
  saved_items }o--|| providers : "provider_id"
  message_threads }o--|| app_users : "created_by"
  message_threads }o--|| app_users : "participant_a"
  message_threads }o--|| app_users : "participant_b"
  messages }o--|| message_threads : "thread_id"
  messages }o--|| app_users : "sender_id"
  messages }o--|| messages : "reply_to_id"
  reports }o--|| app_users : "reporter_id"
  reports }o--|| app_users : "resolved_by"
  moderation_queue }o--|| reports : "report_id"
  moderation_queue }o--|| app_users : "assigned_to"
  notifications }o--|| app_users : "user_id"
  user_roadmaps }o--|| app_users : "user_id"
  employer_postings }o--|| accounts : "created_by_user_id"
  provider_connectors }o--|| providers : "provider_id"
  provider_connector_runs }o--|| provider_connectors : "connector_id"
  record_verifications }o--|| verification_runs : "run_id"
  course_attributes }o--|| courses : "course_id"
  course_listings }o--|| courses : "course_id"
  message_reactions }o--|| messages : "message_id"
  message_reactions }o--|| accounts : "reactor_id"
  profile_publications }o--|| accounts : "account_id"
  student_achievements }o--|| accounts : "account_id"
  employer_members }o--|| accounts : "employer_user_id"
  employer_members }o--|| accounts : "member_user_id"
  employer_members }o--|| accounts : "invited_by"
  employer_members }o--|| accounts : "removed_by"
  employer_invitations }o--|| accounts : "employer_user_id"
  employer_invitations }o--|| accounts : "invited_by"
  employer_invitations }o--|| accounts : "accepted_by"
  cv_files }o--|| accounts : "account_id"
```

Print and source: [ERD.png](erd.png) | [ERD.svg](erd.svg) | [PlantUML source](erd.puml) |
[generator](tools/make-erd.py) | [per-domain Mermaid](mermaid/)

[PlantUML source](erd.puml) | [SVG](erd.svg) | [generator](tools/make-erd.py)

**MySQL** holds the relational side, and it comes from two generations of schema that both still answer.
The migrations live in one folder per role, and `database/sql/manifest.json` is the order they run in:

- `database/sql/core/` — what no role owns: `accounts` and the two views over it, sessions, password
  resets, conversations and messages, notifications, the run log. `core/001_schema.sql` is the shared
  spine that creates the base table for every role.
- `database/sql/provider/` — the catalogue and the people who publish it: providers, the connector
  registry, courses and everything hanging off a course, the Arabic mirror, the skill index.
- `database/sql/employer/` — `jobs`, `internships`, the skills on both, and `employer_postings`.
- `database/sql/student/` — profile, applications, saves, follows, roadmaps, achievements, the public
  profile link, enrolments and completion verifications.
- `database/sql/admin/` — admin scopes and hierarchy, moderation queue, reports, verification runs and
  their records, service actions.

`database/sql/tables.json` says which folder owns each table, including the ones born in
`core/001_schema.sql`. `016_accounts.sql` reconciles the two generations: it renames the old `users` table
aside, creates `accounts` as the one account table, and exposes `app_users` and `users` as views over it,
so both generations keep reading the names they know. `schema_migrations` is written by
`backend/db/migrate.js` itself, one row per applied file, keyed on the file name — which is why a
migration may move between folders but is never renamed.

Replaying the `CREATE TABLE`, `DROP TABLE` and `RENAME TABLE` statements across the 47 migration files
leaves 44 tables, and the two views above are drawn over them, so a live database holds 46 objects and
`npm run migrate` reports that number. The count is reproducible with the files; a hand-written total in
a document is not, which is why this paragraph says how it was counted.

**MongoDB** holds what is not relational: course details, course localizations, message threads, the event
log, saved searches, taxonomies, and the collector's own `courses`, `opportunities`, `sync_log` and
`ingestion_logs`. MySQL also has a `courses` table and a `message_threads` table; the relational copy is the
one the API reads in full mode, and the Mongo copies are the collector's record and the log.

**The shipped dataset** in `frontend/data` is the third store and the one the site reads directly. It is
written by the collector and served as static files, which is why the catalog works on Pages with no API
at all. It is 31 files at the top level plus three shard folders (`descriptions/`, `course-shards/`,
`job-descriptions/`): the course catalog, jobs, internships, providers, provider coverage, logos, Arabic
catalogue, track ladders, skill courses, and `counts.json`.

## The ingestion pipeline

![Ingestion sequence](ingestion-sequence.png)

[PlantUML source](ingestion-sequence.puml) | [SVG](ingestion-sequence.svg)

One run, as `.github/workflows/daily-catalog-sync.yml` executes it:

**registry -> connectors -> normalizer -> gate -> dedupe -> publish -> report -> guard**

| Stage | Where it lives | What it does |
| --- | --- | --- |
| Source registry | `database/registry/providers/providers.json`, the lists at the top of the two collectors | Which providers and boards are read, and which are paused |
| Connectors | `scripts/ingestion/reverse-api-ingestion.js`, `scripts/ingestion/ats-jobs-ingestion.js` | One function per source family, each with its own paging and its own failure mode |
| Normalizer | `backend/lib/shapes.js`, `toRow()`, `makeRow()` | One row shape for every source; nothing invented |
| Gate | the HTTP 200 and image checks, `isSoft404()`, `isGenuineInternshipTitle()`, `scripts/ci/verify-data-counts.js` | A record that fails is counted and dropped, never published |
| Dedupe | `normaliseUrl()`, `slugOfUrl()`, `backend/lib/job-identity.js` | One posting, one canonical URL, one row |
| Publish | the write block in `reverse-api-ingestion.js`, then `npm run data:export` | All catalog copies in one run; `counts.json` is written by the export, not by the fetch, so the numbers and the rows have one producer |
| Report | `meta.boards` in `jobs-live.json`, `ingestion_logs`, `sync_log`, `.data/sync-log.json` | Per-source run history, so a broken source is visible the morning after |
| MySQL sync | `backend/sync/run.js`, `live.js`, `reconcile.js` | Insert, update, mark `stale = 1`; never delete |

The numbers from the run shipped in this repository, read from `meta` in `jobs-live.json`: 57 boards across
7 ATS systems listed 13,896 postings, the run fetched 2,479 of them, and the per-board cap left the other
11,417 out of the request. The published file holds 2,500 rows because a posting not fetched that night
keeps the copy it had. 769 of those rows state a salary and 2,138 carry skills taken from the posting's own
words.

The connector registry (`backend/seed/connectors.js`, tables `provider_connectors` and
`provider_connector_runs`) records, for every provider, how its data can be read or why it cannot: one row
per provider, classified from `frontend/data/provider-coverage.json`. The ATS board a provider also runs
sits on that row. `secret_ref` holds the name of a secret, never the secret; every feed behind these
connectors is public, so it is empty today. `GET /api/v1/admin/connectors` lists them and is admin-only.

## Deployment shapes

![Deployment diagram](deployment.png)

[PlantUML source](deployment.puml) | [SVG](deployment.svg)

Three shapes ship.

1. **One deploy**: the app process serves `frontend/` and the API on one origin.
   counts, stamps asset versions, uploads the artifact and deploys. There is no API on that origin, so the
   site is read-only there: the catalog and the three dashboards render from the shipped export behind
   the read-only bar, and nothing can be written. This is a deliberate shape, not a broken deployment, and
   this document says so before it offers the link.
2. **docker compose** runs three containers on one bridge network: the app from `Dockerfile` on 3000,
   `mysql:8.0.36` published on 3307, `mongo:7.0.14` published on 27018, with health checks that gate the
   app's start. The app container waits for both, runs the migrations, seeds on first boot, then serves the
   site and `/api/v1`. `.github/workflows/stack-smoke.yml` runs the same command on GitHub's runners and
   fails unless health reports both databases connected and the seeded counts answer.
3. **k8s/** holds manifests for the same stack: namespace, ConfigMap, Secret template, MySQL and MongoDB
   deployments with persistent volume claims, the app deployment, an ingress, an ingestion CronJob and a
   migrate Job. Nothing here has been applied to a cluster, and `k8s/README.md` says so and gives the apply
   order.

The fourth way is a plain machine: `npm start` in auto mode, `npm run start:full`, or `npm run start:lite`
with no database at all.

## Cross-cutting decisions

**Three data layers, one shape.** Every response mapper is shared, so a page cannot tell whether MySQL,
MongoDB or the shipped JSON answered. That is what lets the same frontend run on a laptop with no database,
on a container stack, and on Pages as a static catalog.

**A card shows only what the record carries.** A missing field is left blank rather than filled with a
plausible value. A course whose provider forbids republication carries facts only: title, provider,
language, level, subject and the link out, with no description and no image from that provider.

**Hand-added rows are counted separately.** A row an administrator adds is marked `source: "manual"`, badged
on its card, and excluded from `counts.json`. The count verifier fails the build if a manual marker appears
inside a collected file or if a count ever includes the manual rows.

**The guard runs before the commit.** A nightly run that breaches a data floor, drops past the
no-regression ratchet, or fails the count comparison commits nothing, so the site keeps the last good data.

**What is not automated.** Nothing is scraped behind a login, and no source is read through a browser. If a
board starts requiring authentication, its postings stop arriving rather than being worked around.

## Regenerating the diagrams

Each `.puml` file in this folder is the source of truth; the `.png` and `.svg` next to it are committed
renders so the images display on GitHub without a PlantUML server. Regenerate them after editing a source:

```bash
# with PlantUML on the classpath, from this folder
java -jar plantuml.jar component.puml deployment.puml ingestion-sequence.puml
```

The ERD is generated from the migration files in the order the migrator applies them, so it cannot drift
from the schema unless someone forgets to rerun the generator: `python3 tools/make-erd.py`.

`references.md` in this folder lists the sources behind the shapes chosen here.
