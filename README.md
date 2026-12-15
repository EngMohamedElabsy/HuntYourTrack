# HuntYourTrack

[![Frontend CI](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml/badge.svg)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml)
[![E2E Audits](https://img.shields.io/badge/Playwright%20E2E-suite-10B981?style=flat&logo=playwright)](tests/)
[![Node Runtime](https://img.shields.io/badge/Node.js-20-339933?style=flat&logo=node.js)](package.json)

[![Full stack smoke](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/stack-smoke.yml/badge.svg?branch=main)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/stack-smoke.yml)
[![Express 4](https://img.shields.io/badge/Express-4-000000?style=flat&logo=express)](https://expressjs.com/)
[![MySQL 8.0](https://img.shields.io/badge/MySQL-8.0-4479A1?style=flat&logo=mysql)](https://dev.mysql.com/doc/)
[![MongoDB 7.0](https://img.shields.io/badge/MongoDB-7.0-47A248?style=flat&logo=mongodb)](https://www.mongodb.com/docs/)
[![Courses](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FEngMohamedElabsy%2FHuntYourTrack%2Fmain%2Ffrontend%2Fdata%2Fcounts.json&query=%24.courses&label=courses&style=flat&color=2E7D32)](frontend/data/counts.json)

A catalog of real courses, internships and job postings for students in Egypt and the wider region.

**One deploy.** The app serves the site and the API from one origin: `backend/server.js` answers
`/api/v1/*` and serves `frontend/` on the same port, so there is one address to run, one place accounts
live, and nothing that has to be published separately. `docker compose up -d --build` is that deploy
(see [Run it](#run-it)): it builds the image, waits for MySQL and MongoDB, applies the migrations,
seeds on first boot, creates the administrator and serves the product.

There is no static-only deployment any more. There used to be one - `frontend/` published to GitHub
Pages with no API behind it - and it could not do the thing the site is for: signing in there created a
session in that browser, and an application was recorded and shown to the person who made it but never
sent to the employer. A deployment that cannot sign anybody in is a demo of the site rather than the
site, so it is gone. `npm run start:lite` is the way to show the dataset with no database at all.

## What it looks like

The landing page and the course catalogue, shot from this build on 13 December 2026.

![The landing page: one track as the answer, and the courses-by-country globe](docs/product/screenshots/01-landing.png)

![The course catalogue: filters down the side, one card per course, each opening its provider's own page](docs/product/screenshots/02-catalogue.png)

## The idea

**A track.** A track is a short ordered list of real courses, in the order to take them, that leads to a
job somebody is actually hiring for.

**A card.** One card is one record, taken from a provider's own page or an employer's own feed, and it
links back to the page it came from.

**Nothing invented.** A field the record does not carry is left blank, not filled in. The catalog is an
index of courses published elsewhere: every card links to the provider's own page, which is where the
course is taught and where its enrollment happens, and that page is the authoritative record of the
course.

<!-- still: one track drawn as its ordered ladder, with the course it puts at each step | path to come -->

## What the catalog holds

| What | Count | Where the number comes from |
| --- | --- | --- |
| Courses in the catalogue, free and paid, across 31 track families | 10,063 collected into counts.json + 457 added by an administrator = 10,520 total on the site | `frontend/data/counts.json` |
| A separate Arabic-language catalogue, from Arabic-first providers | 1,757 | same |
| Course providers | 5,347 | same |
| Internships and opportunities | 310 | same |
| Live postings read from employers' own ATS feeds | 2,500 | `frontend/data/jobs-live.json` |
| Employers' boards behind those postings | 57, over 7 ATS APIs | same file, counted from its rows |
| Courses an administrator added by hand, badged as such, and counted in the courses page's total | 457 | `frontend/data/manual-postings.json` |

`counts.json` is written by the export, and `npm run data:check` fails the deploy when a data file
disagrees with it. The table above is a copy of that file, not a second source: where the two differ,
`counts.json` is right, and `npm run data:check` fails on the disagreement rather than trusting this
table to be read carefully.

The Arabic-language catalogue is its own list on its own page -
`/pages/courses.html?catalog=ar` on whatever address serves the app - and none of its rows
are in the total below: 1,731 of the 1,757 come from providers the English catalogue does not carry at
all, so the two lists are added together nowhere.

The courses page pages over the catalogue and the hand-added rows as one list, so its total is the two
added: 10,520 today. The home page prints the same total under the same word, and names the two parts
in the sentence under it, because a reader who goes from one page to the other should not watch the
total change by the hand-added rows.

**The catalog is a snapshot, and each file dates itself**: the course, provider and internship rows are
as of the date in `counts.json`'s `generated` (11 December 2026), and the postings as of the date in
`jobs-live.json`'s `meta.generated` (11 December 2026). Those are two files and two dates, and a page
prints the date of the file it describes rather than one date standing for all of them. A row says the
collector found that course on the provider's site, not that it is still open for enrollment. No course
row carries a start date, an end date or any other state - 6,709 rows have `startDate` and `endDate`
present and empty, 3,354 have no such keys, and none carries a real value - so the site cannot know
whether a course is still running, and no label on it claims that it is.

Six documents ship in both `database/registry/` and `frontend/data/`: the course catalog, `providers.json`,
`jobs-live.json`, `provider-coverage.json`, `sync-diff.json` and `opportunities.json`. The registry copy is
the record and the shipped copy is what the site reads. Five of them are written to both sides by one
producer and have to stay byte-identical; `opportunities.json` is the hand-kept input, and its shipped copy
is the export's rendering of the internships table built from it. `backend/lib/export-mirrors.js` stops the
export when a pair has already drifted apart, and `tests/export-mirror-guard.test.js` proves the refusal.
The catalog's third copy, `database/nosql/courses-catalog.json`, is the one the API answers from when no
MongoDB is running.

The posting file is a sample with a fixed budget, not a census: its run found 13,932 postings on those 57
boards, returned 2,499 of them and left 11,433 outside the board cap. The file ships 2,500 rows, 2,485 of
them seen on the run's own date and the rest carried over from the days before. The `meta` block records
the rows dropped per board, so the number is auditable rather than asserted.

### The rows that no connector explains

1,711 of the catalogue's 10,063 rows have no named connector: neither the ingestion map nor the connector
registry names the platform the row came from, so nothing in this repository can re-read them. A row whose
platform either map names is sourced even when no collector is enabled for it today.

This section used to say 6,718, and that number was false: it was counted from the ingestion map alone,
which names two platforms, while the connector registry names twelve others, so 6,578 of the 6,718 rows had
a named connector and were being reported as unsourced. The number is recorded here rather than deleted
because the same mistake is easy to make again: one map is not the set of connectors.

The page check below ran on 10 December 2026 over the 6,718 rows that count covered, and its arithmetic is
about those pages, not about which rows lack a connector. We requested each row's own URL, followed
redirects and kept the address that answered, and compared the page's title with the row's title. A title
matches when it is the same words, or when the two share 0.8 of their words, which allows for a renamed
course. 6,405 of the 6,718 answered with their own title. We re-requested the 308 that did not, from a
browser that runs JavaScript, and 30 more answered with their title, for 6,435 of 6,718. 111 pages
answered 200 and did not carry the title. 167 could not be fetched at all. Five answered 404 on both
attempts. A source that refused the request, with 403, 429 or 503, or that timed out, is recorded once as a
refusing source rather than as a missing page, and no row was removed for a refusal or a timeout. The check
establishes that a page exists and names the course. It does not establish that the course is still open
for enrollment, that its price is unchanged, or that the rest of the page agrees with the rest of the row.

## The four surfaces

**The public catalog.** No account. Courses, internships, jobs and providers are separate pages over the
same data, each with search, filters, sort and a details page.

**The student workspace.** Saved courses, applications, a CV check against the catalog's own skill
vocabulary, and a roadmap that draws a track as an ordered ladder.

**The employer workspace.** Post a vacancy and review applicants ranked against it. Nothing goes live on
its own: it waits for an administrator holding the approve-posts permission.

**The admin console.** Its sections open only for an account holding their permission, from the seven
defined in `backend/lib/admin-scopes.js`.

<!-- still: a search and a filter narrowing the catalog, then one card's source link opening the page it came from | path to come -->

<!-- still: a resume dropped into the CV check, the score it returns, and the catalog skills it matched | path to come -->

<!-- still: an employer submits a posting, it waits in the queue, and an administrator accepts it | path to come -->

## How the project is built

| Layer | What runs | Where |
| --- | --- | --- |
| Site | static HTML, CSS and ES modules, no build step | `frontend/` |
| API | Node 20, Express 4, `/api/v1`, bearer tokens | `backend/` |
| Stores | MySQL 8.0, MongoDB 7.0, or the shipped JSON in lite mode, behind one set of response shapes | `backend/db/`, `backend/lite/` |
| Data | the JSON files the site and the API both read | `frontend/data/` |
| Tests | `node:test` suites and Playwright specs on Chromium | `tests/` |
| Delivery | GitHub Actions (CI, catalog sync), docker compose, the k8s manifests | `.github/workflows/`, `Dockerfile`, `docker-compose.yml`, `k8s/` |

Twenty units, each with one job.

| # | Unit | What it is | Where |
| --- | --- | --- | --- |
| 1 | The shipped dataset | the JSON the site and the API both read | `frontend/data/`, written by `scripts/export/frontend-data.js` |
| 2 | Course collection | pages Coursera's public catalog API and verifies each open course page over HTTP | `scripts/ingestion/reverse-api-ingestion.js` |
| 3 | Employer feeds | reads 57 employer boards over 7 ATS APIs, HTTP only | `scripts/ingestion/ats-jobs-ingestion.js` |
| 4 | Manual postings | a form for providers no collector can reach: the pipeline's own checks, one file out, rows badged and counted apart | `scripts/admin/manual-admin.js` |
| 5 | The data gate | compares the files with the recorded counts and with each other, and fails the run on a floor breach | `scripts/ci/verify-data-counts.js` |
| 6 | Tracks and roadmaps | the provider and track registry the roadmap pages read | `database/registry/`, `frontend/data/track-ladders.json` |
| 7 | The API | one Express process serving `/api/v1` and the site on one port | `backend/routes/`, `backend/controllers/` |
| 8 | Three interchangeable data layers | MySQL, MongoDB, or the shipped JSON, behind identical response shapes | `backend/db/`, `backend/lite/` |
| 9 | The schema | 47 migrations in role folders, run in the order `manifest.json` lists | `database/sql/` |
| 10 | The document copies | the JSON the API falls back to when MongoDB does not answer: the catalog, the opportunities, the Arabic-language catalogue, and the ATS keyword and skill lists | `database/nosql/` |
| 11 | The seeder | loads the registry into MySQL and MongoDB, and refuses to run without a file it needs | `backend/seed/` |
| 12 | Keeping the stores in step | inserts and updates MySQL against the shipped data, marks a row stale, never deletes | `backend/sync/` |
| 13 | Identity and permissions | bearer tokens, three roles, seven admin scopes | `backend/middleware/auth.js`, `backend/lib/admin-scopes.js` |
| 14 | Student workspace | saved courses, applications, the CV check, the roadmap | `frontend/pages/student.html`, `backend/cv/` |
| 15 | Employer workspace | postings, applicants, the approval queue | `frontend/pages/employer.html`, `backend/routes/postings.api.routes.js` |
| 16 | Admin console | accounts, catalog, approvals, reports, support, settings, each behind a scope | `frontend/pages/admin.html` |
| 17 | The static site | 18 application pages, 58 application modules, 17 application stylesheets, no build step | `frontend/pages/`, `frontend/js/`, `frontend/css/` |
| 18 | Tests | the Node suites and the Playwright specs | `tests/` |
| 19 | Delivery | CI, the sync workflow, compose, the manifests | `.github/workflows/`, `Dockerfile`, `docker-compose.yml`, `k8s/` |
| 20 | Documentation | architecture, requirements, UI/UX, the project log | `docs/` |

The units divide the work in four bands.

- **The data path (1 to 6) decides what is allowed to exist.** Nothing reaches the site except through a
  collector or the manual form, and the gate runs before the commit.
- **The API and stores (7 to 13) decide who may read and write it.** The response mappers are shared, so a
  surface cannot tell which layer answered; the schema, the document copies, the seeder and the sync are
  what make those layers hold the same rows.
- **The surface (14 to 17) decides what a student, an employer and an administrator see.**
- **Proof and delivery (18 to 20) decide that what shipped is what was verified.**

The three-person split follows the same shape: project lead and architect on the data path, the API and
delivery; student experience and authentication; employer experience and opportunities. Names are in
[Academic context](#academic-context).

## Run it

Three paths. The first needs nothing but Node.

Where a write lands: with MySQL, a saved course and a roadmap are rows against your account, so they
follow you to another device; in the no-database path they go to `.data/lite-state.json`. The done ticks
on a roadmap and the UI settings (theme, view mode, recent searches) live in your browser only, on every
path.

### 1. On your machine, no database

Node 18 or newer, and nothing else: no MySQL, no MongoDB, no Docker.

```bash
git clone https://github.com/EngMohamedElabsy/HuntYourTrack.git
cd HuntYourTrack
npm install
npm start
```

Open <http://127.0.0.1:3000>. One process serves the site and the API. With no database answering, it
serves the dataset that ships in `frontend/data`:

```
[mode] loaded in 419ms: 5347 providers, 10063 courses, 310 internships, 2500 jobs, 1757 course localizations
[startup] HuntYourTrack listening on http://0.0.0.0:3000 (development, lite mode)
```

Real output of the run this file was written against; the millisecond figure changes, the counts do not.

### 2. With Docker, the full stack

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
```

Three services: the app (`Dockerfile`, Node 20), MySQL 8.0.36 and MongoDB 7.0.14, all health checked,
and the app starts only once both databases answer. It migrates, seeds on first boot and serves on
<http://localhost:3000>. On the first boot the app may restart once or twice while the two databases
finish initialising. MySQL publishes on 3307 and MongoDB on 27018. `docker compose down` keeps the two
data volumes, `down -v` deletes them.

`.env.example` works as shipped for a local stack. The four values compose refuses to start without
(`MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`, `MONGO_INITDB_ROOT_PASSWORD`, `TOKEN_SECRET`) are set in it.

<!-- still: docker compose up, the three services reaching healthy, and /api/v1/health reporting both databases connected | path to come -->

### 3. Without Docker, with your own databases

MySQL 8 and MongoDB 7 installed locally, answering on `127.0.0.1:3306` and `127.0.0.1:27017`.

```bash
npm install
cp .env.example .env      # the local block at the top of the file
npm run migrate           # applies database/sql, once each, recorded in schema_migrations
npm run seed              # loads frontend/data into MySQL and MongoDB
npm run start:full        # DATABASE_MODE=full: fails loudly if either database is missing
```

`npm run migrate` connects to `MYSQL_DB` rather than creating it, so the database and the user come first.
The container creates that pair from `MYSQL_DB`, `MYSQL_USER` and `MYSQL_PASSWORD`; on a local install,
the same three values:

```sql
CREATE DATABASE huntyourtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'hyt_app'@'localhost' IDENTIFIED BY '<the MYSQL_PASSWORD from .env>';
GRANT ALL PRIVILEGES ON huntyourtrack.* TO 'hyt_app'@'localhost';
```

MongoDB needs a URI that matches the server you have. `.env.example` points at a MongoDB with a user
`hyt` and the password in `MONGO_INITDB_ROOT_PASSWORD`, which is what the Docker path creates. A local
MongoDB installed without authentication has no such user, so set

```
MONGO_URI=mongodb://127.0.0.1:27017/huntyourtrack_catalog
```

in `.env` and leave `MONGO_DB_NAME` as it is. If your MongoDB does require authentication, put its own
credentials in `MONGO_URI` instead. Either way, `/api/v1/health` answers `"status":"degraded"` with
`"mongo":false` when the URI is wrong, and `npm run seed` fails on authentication while the site still
serves the catalogue from the shipped data.

`npm start` with no `DATABASE_MODE` is `auto`: MySQL when it answers, the shipped dataset when it does
not. `npm run reset` drops the tables, replays every migration and seeds again.

### Check that it works

Three requests, in a second terminal, answer in every mode:

```bash
curl -s http://127.0.0.1:3000/api/v1/health
curl -s http://127.0.0.1:3000/api/v1/stats
curl -s -X POST http://127.0.0.1:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"student@huntyourtrack.local","password":"HuntYourTrack2026!"}'
```

`"status":"ok"` from the first, `"courses":{"total":10063}` and `"jobs":{"total":2500}` from the second,
and a `token` from the third. The API's course total is the catalog's own rows; the 457 rows an
administrator added are merged in the browser, which is why the courses page prints 10,520 over the same
data. `npm run self-test` is the fuller check: one line per database, migration, row count, sign-in, CV
endpoint and dataset file.

### Accounts

| Account | Password | What it is |
| --- | --- | --- |
| `student@huntyourtrack.local` | `HuntYourTrack2026!` | a demo student, created on first run |
| `employer@huntyourtrack.local` | `HuntYourTrack2026!` | a demo employer, created on first run |
| `provider@huntyourtrack.local` | `HuntYourTrack2026!` | a demo provider seat, created on first run |
| `youssef.kamal@example.com` | `HuntYourTrack2026!` | the demo administrator and the primary administrator every other admin seat answers to |
| `admin@huntyourtrack.local` | `HuntYourTrack2026!` | a student seat, so the console is never opened as an administrator that the server will refuse |

The demo accounts exist in every mode. On a server the seed creates the student and employer; on the
GitHub Pages site, which has no server, they are created in that browser the first time someone signs in as
them, and registering either address is refused.

**The administrator is a lite-mode seat.** Lite mode is the local demo - no database, a state file on the
machine, a server you start to show the product - and its walk ends at the approve step: publish a posting
as the employer, then approve it as an administrator. So a lite boot creates the admin seat too, with the
same published password, and prints all four seats with what each one can do. No deployed mode creates an
administrator with a published password: the database seed still refuses one unless `SEED_DEMO_ADMIN=true`
and `ADMIN_PASSWORD` are supplied, and `npm run create-admin -- --email you@example.com` is how a real
installation gets its first admin. `npm run demo:admin` still exists for a lite run that wants its own
random password instead of the published one.

## Architecture

One static site, one Node process, one collector.

```mermaid
flowchart LR
  subgraph browser["Browser"]
    cat["Public catalog"]
    stu["Student workspace"]
    emp["Employer workspace"]
    adm["Admin console"]
  end
  api["One Node process<br/>Express, /api/v1, static files"]
  subgraph pipe["Collector"]
    src["Sources<br/>Coursera API, open course pages,<br/>57 ATS boards over 7 APIs"]
    norm["Normalize, gate, dedupe"]
    guard["Verify counts, publish"]
  end
  mysql[("MySQL 8.0")]
  mongo[("MongoDB 7.0")]
  data["Shipped dataset<br/>frontend/data"]
  compose["docker compose<br/>app + MySQL + MongoDB"]
  browser --> api
  api --> mysql
  api --> mongo
  api --> data
  src --> norm --> guard --> data
  data --> pages
  compose --> api
```

`frontend/` is static files with no build step. `backend/` is one Express process serving the site and
`/api/v1` from three interchangeable layers with the same row shapes. Diagrams, and the tables behind
them, are in [docs/architecture/README.md](docs/architecture/README.md):

| Diagram | What it shows |
| --- | --- |
| [Components](docs/architecture/component.png) | the four surfaces, the one API and the three stores |
| [ERD](docs/architecture/erd.png) | the tables the migrations leave behind, drawn from the schema |
| [Ingestion sequence](docs/architecture/ingestion-sequence.png) | one collector run, from source to published file |
| [Deployment](docs/architecture/deployment.png) | the four deployment shapes, including the read-only Pages one |

Each diagram has its PlantUML source beside it, and the ERD is regenerated from the migrations rather
than drawn by hand.

What the app keeps on the server, and what it only keeps in this browser, is one table with the rule above it: [docs/reference/persistence.md](docs/reference/persistence.md).

## The collector

One run at a time, on demand: `.github/workflows/daily-catalog-sync.yml`, which is `workflow_dispatch`
only. Its 04:00 UTC schedule is commented out in the file, with the reason written above it. No model
call anywhere in this path, and no orchestrator service.

1. Read the source registry: the provider list, the ATS board list, the open-course list.
2. Fetch Coursera's public catalog API, and each employer's own board (Greenhouse, Lever, Ashby,
   Workable, SmartRecruiters, Recruitee, Amazon.jobs). HTTP only, no browser.
3. Normalize into one row shape, strip HTML, take skills from the posting's own words, keep a salary only
   where one is stated. A record with no canonical URL, a placeholder image, a soft 404 page or a title
   that is not a genuine posting is dropped and counted, never published.
4. Dedupe on the canonical URL, publish to `frontend/data/`, run the count verifier before the commit.

Providers no collector can reach are added by hand through `npm run admin:manual`, which runs the same
normalization and checks and writes one file. Those rows are marked `source: "manual"`, badged on the
card and excluded from the counts: that is where the 457 comes from.

The CV check is keyword matching against the catalog's own skill vocabulary in `backend/cv/`, so the
same CV always scores the same. Only `POST /api/v1/cv/generate` calls Gemini, when `GEMINI_API_KEY` is set.

<!-- still: one collector run: the sources it read, the rows it dropped, and the counts it published | path to come -->

<!-- still: a run that falls below the floor, the count verifier failing it, and no commit landing | path to come -->

## What is not built yet

- **The hosted site runs without a server.** Accounts and saved data live in the browser and persist
  across reloads on that device. Clearing this site's data or opening it on another device removes
  them. Applications are recorded for you but are not sent to employers; posting a job needs a server.
- **The nightly refresh is paused.** `daily-catalog-sync.yml` keeps its schedule commented out and runs
  only when someone starts it, because the run commits the same files the site reads. The catalog here
  is the data of 11 December 2026.
- **The Kubernetes manifests in `k8s/` have not been applied to a cluster.** They describe the same stack
  as `docker compose`; `k8s/README.md` gives the apply order and says so.
- **The 2,500 postings are capped per board.** 11,433 postings the boards offered are not in the
  catalog, because a fixed budget keeps the run inside its time limit. The file says so itself in its
  `meta` block, and so does the section above.
- **Coverage is uneven.** 1,153 of the 5,347 providers have courses mapped to them, and 4,194 do not.
- **Track filtering has a known gap.** 6,182 course rows carry 14 track values that the current code path does not return, so filtering by those values will not work. The detailed warning and counts are in [the data run report, section 6](docs/project/DATA_RUN_REPORT.md#6-the-eight-things-that-break).
- **The workspace top bar** (`.hyt-ws-search-form`) hides its search below 1024 pixels
  (`frontend/css/screens.css:3151`). **The catalogue pages’ top bar** keeps its search down to 769 pixels,
  then hides it at 768 (`.hyt-topbar-search-wrap` in `frontend/css/screens.css`).
- **Nothing is scraped behind a login, and no source is read through a browser.** If a board starts
  requiring authentication, its postings stop arriving rather than being worked around.

## Tests

```bash
npm test              # the API suites, the data checks, then the database suites when MySQL answers
npm run test:lite     # the lite suite, no database needed
npm run self-test     # one line per check, both modes
```

The database suites write accounts and threads, so they run against databases of their own rather than the
demo's. With `MYSQL_DB` and `MONGO_DB` unset they use `huntyourtrack_test` and `huntyourtrack_test_catalog`,
and a `.env` written for the demo does not change that: the runner sets those two names before anything reads
`.env`. The demo's own names, `huntyourtrack` and `huntyourtrack_catalog`, are refused outright and no
variable unlocks them. Any other name has to carry the word `test`, `ci` or `smoke` (`hyt_boot_smoke`), or be
opted into in so many words with `HYT_ALLOW_TEST_WRITES=1`.

The suite's databases are not created for you. Once:

```bash
node scripts/local/test-databases.js --seed   # create, migrate and fill them; writes only to those two names
```

With no database answering, or with the suite's own database not created yet, `npm test` prints one line and
skips the database suites, so it stays green on a machine that never runs them.

What a crashed run leaves behind can be listed, and removed, before it is deleted:

```bash
node scripts/local/clear-test-residue.js            # list only
node scripts/local/clear-test-residue.js --delete   # remove what this repository can account for
```

`tests/` holds the Node suites and 21 Playwright spec files, which run in a mobile and a desktop project
against the site and a lite-mode server: `npx playwright test`.

## Documentation

| Document | What is in it |
| --- | --- |
| [docs/architecture/README.md](docs/architecture/README.md) | components, deployment shapes, the stores, the ERD, the ingestion pipeline, and how to regenerate the diagrams |
| [docs/reference/DEPLOYMENT.md](docs/reference/DEPLOYMENT.md) | environment variables and the four deployment shapes |
| [docs/reference/run-locally.md](docs/reference/run-locally.md) | pointing a page at a backend on another address |
| [docs/project/manual-postings.md](docs/project/manual-postings.md) | adding a course or a job by hand, and why those rows are counted separately |
| [docs/project/project-log.md](docs/project/project-log.md) | version log, one row per unit of work |

## Academic context

Graduation project, Damanhour University, Faculty of Computers and Information, academic year 2025-2026.

- **Mohamed Yasser Elabsy** ([@EngMohamedElabsy](https://github.com/EngMohamedElabsy)), Computer Science:
  project lead and architect
- **Hager Khaled** ([@hager678](https://github.com/hager678)), Information Systems: student experience and
  authentication
- **Abdulrahman Masoud** ([@abdulrhman-masoud](https://github.com/abdulrhman-masoud)), Information
  Technology: employer experience and opportunities

Design files: [Figma UI](https://www.figma.com/design/1IRQUalpMLnDSrWdByB0uW) and
[FigJam architecture board](https://www.figma.com/board/LZD5TcXR4hOkupzCyXfzoq). Built for educational and
academic evaluation.

## Licence and attribution

No licence file is added here: the licence is the owner's decision, and until it is made nothing in this
repository grants a right to reuse the code.

What the project ships that came from someone else, and what it enforces about it:

- **A course or a posting is facts plus a link.** A card carries the fields the source published and
  links to the provider's own page, which is where the course is taught and where enrollment happens.
  The catalogue is an index of pages published elsewhere, not a copy of anyone's course material.
- **Provider logos are the providers' own marks**, kept in `frontend/assets/logos/`. They identify
  the provider a row came from and belong to those providers.
- **The six typefaces in `frontend/assets/fonts/` are vendored with the site.** They are third-party
  fonts and their own licences apply; this repository does not restate them.
- **The tooling survey** in [docs/architecture/references.md](docs/architecture/references.md) names each
  open-source project it learned from, with that project's licence and exactly what was taken.

The two rules the code itself keeps: every card links to its source, and a field the record does not
carry is left blank rather than filled in. `npm run data:check` fails the deploy when a published figure
disagrees with the file behind it.
