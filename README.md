# HuntYourTrack

[![CI](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml)
[![Deploy static frontend](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/deploy.yml)
[![Full stack smoke](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/stack-smoke.yml/badge.svg?branch=main)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/stack-smoke.yml)

[![Node.js 20](https://img.shields.io/badge/Node.js-20-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express 4](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)](https://developer.mozilla.org/docs/Web/JavaScript)
[![MySQL 8.0](https://img.shields.io/badge/MySQL-8.0-4479A1?logo=mysql&logoColor=white)](https://dev.mysql.com/doc/)
[![MongoDB 7.0](https://img.shields.io/badge/MongoDB-7.0-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/docs/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![Kubernetes](https://img.shields.io/badge/Kubernetes-manifests-326CE5?logo=kubernetes&logoColor=white)](k8s/README.md)
[![Playwright](https://img.shields.io/badge/Playwright-tested-2EAD33?logo=playwright&logoColor=white)](https://playwright.dev/)

A catalog of real courses, internships and job postings for university students in Egypt and the wider
region, built around one idea: a track. A track is a short ordered list of real courses, in the order to
take them, that leads to a job somebody is actually hiring for. Every record comes from the provider's
own page or the employer's own feed, or is added by an administrator from a page they read and badged as
such, and every card links back to the page it came from. A field the record does not carry is left
blank, not filled in.

**Live site:** <https://engmohamedelabsy.github.io/HuntYourTrack/>, which is `frontend/` served by GitHub
Pages. There is no API on that origin, so it reads and does not write: signing in, saving, applying and
posting are inert there, and the dashboards say so on a bar. To use the product rather than look at it,
[run it locally](#1-on-your-machine-no-database). The other limits are in
[What is not built yet](#what-is-not-built-yet).

![The HuntYourTrack landing page](docs/screenshots/01-landing.png)

## What the catalog holds

| What | Count | Where the number comes from |
| --- | --- | --- |
| Courses, free and paid, across 21 track families | 10,241 | `frontend/data/counts.json` |
| Arabic editions of courses | 1,757 | same |
| Course providers | 5,297 | same |
| Internships and opportunities | 309 | same |
| Live postings read from employers' own ATS feeds | 2,500 | `frontend/data/jobs-live.json` |
| Employers' boards behind those postings | 57, over 7 ATS APIs | same file, counted from its rows |
| Cards added by an administrator and badged as such | 457 | `frontend/data/manual-postings.json` |

`counts.json` is written by the export and checked by `npm run data:check` before every deploy, so this
table and the files cannot drift apart without the build failing.

Six documents ship in both `database/registry/` and `frontend/data/`: the course catalog, `providers.json`,
`jobs-live.json`, `provider-coverage.json`, `sync-diff.json` and `opportunities.json`. The registry copy is
the record and the shipped copy is what the site reads. Five of them are written to both sides by one
producer and have to stay byte-identical; `opportunities.json` is the hand-kept input, and its shipped copy
is the export's rendering of the internships table built from it. `backend/lib/export-mirrors.js` stops the
export when a pair has already drifted apart, and `tests/export-mirror-guard.test.js` proves the refusal.
The catalog's third copy, `database/nosql/courses-catalog.json`, is the one the API answers from when no
MongoDB is running.

The posting file is a sample with a fixed budget, not a census: its run found 13,896 postings on those 57
boards, collected 2,479 and left 11,417 outside the request. The `meta` block records the rows dropped per
board, so the number is auditable rather than asserted.

## The four surfaces

- **The public catalog.** No account: courses, internships, jobs and providers, each with search,
  filters, sort and a details page.
- **The student workspace.** Saved courses, applications, a CV check, a roadmap drawn as an ordered ladder.
- **The employer workspace.** Post a vacancy, review ranked applicants. Nothing goes live until an
  administrator holding the approve-posts permission accepts it.
- **The admin console.** Sections open only for an account holding their permission, from the seven in
  `backend/lib/admin-scopes.js`.

![Courses across every discipline](docs/screenshots/02-catalogue.png)

![The student workspace](docs/screenshots/03-student.png)

![The employer workspace, with a posting waiting for approval](docs/screenshots/04-employer.png)

![The admin console overview](docs/screenshots/05-admin.png)

<img src="docs/screenshots/06-mobile.png" alt="The catalog on a 390 pixel viewport" width="300">

All six screenshots are from a local install of this repository on 10 December 2026, signed in with the
demo accounts below. They are screenshots, not mockups.

## How the project is built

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
| 9 | The schema | 33 migrations in two generations, both still answering | `database/sql/` |
| 10 | The document copies | the JSON the API falls back to when MongoDB does not answer: the catalog, the opportunities, the Arabic editions, and the ATS keyword and skill lists | `database/nosql/` |
| 11 | The seeder | loads the registry into MySQL and MongoDB, and refuses to run without a file it needs | `backend/seed/` |
| 12 | Keeping the stores in step | inserts and updates MySQL against the shipped data, marks a row stale, never deletes | `backend/sync/` |
| 13 | Identity and permissions | bearer tokens, three roles, seven admin scopes | `backend/middleware/auth.js`, `backend/lib/admin-scopes.js` |
| 14 | Student workspace | saved courses, applications, the CV check, the roadmap | `frontend/pages/student.html`, `backend/cv/` |
| 15 | Employer workspace | postings, applicants, the approval queue | `frontend/pages/employer.html`, `backend/routes/postings.api.routes.js` |
| 16 | Admin console | accounts, catalog, approvals, reports, support, settings, each behind a scope | `frontend/pages/admin.html` |
| 17 | The static site | 18 pages, 62 modules, 16 stylesheets, no build step | `frontend/pages/`, `frontend/js/`, `frontend/css/` |
| 18 | Tests | the Node suites and the Playwright specs | `tests/` |
| 19 | Delivery | CI, the Pages deploy, the sync workflow, compose, the manifests | `.github/workflows/`, `Dockerfile.app`, `docker-compose.yml`, `k8s/` |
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

### 1. On your machine, no database

Node 18 or newer, and nothing else: no MySQL, no MongoDB, no Docker.

```bash
git clone https://github.com/EngMohamedElabsy/HuntYourTrack.git
cd HuntYourTrack
npm install
npm start
```

Open <http://127.0.0.1:3000>. The site and the API are one process on one port. With no database
answering, the server says so and serves the dataset that ships in `frontend/data`:

```
[mode] loaded in 223ms: 5297 providers, 10241 courses, 309 internships, 2500 jobs, 1757 course localizations
[startup] HuntYourTrack listening on http://0.0.0.0:3000 (development, lite mode)
```

That is the real output of the run this file was written against. The millisecond figure changes; the
counts do not. Writes land in `.data/lite-state.json`, so what you save survives a restart; delete that
file for a clean slate.

### 2. With Docker, the full stack

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
```

Three services: the app (`Dockerfile.app`, Node 20), MySQL 8.0.36 and MongoDB 7.0.14, each with a health
check that gates the app's start. The app waits for both, migrates, seeds on first boot, and serves the
site and the API on <http://localhost:3000>. Compose publishes MySQL on 3307 and MongoDB on 27018 so a
client on your machine can reach them; inside the network the app uses the service names on 3306 and
27017. `docker compose down` stops the stack and keeps the two data volumes, `down -v` deletes them.

`.env.example` works as shipped for a local stack. The four values compose refuses to start without
(`MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`, `MONGO_INITDB_ROOT_PASSWORD`, `TOKEN_SECRET`) are set in it;
change them before this leaves your machine.

### 3. Without Docker, with your own databases

MySQL 8 and MongoDB 7 installed locally, answering on `127.0.0.1:3306` and `127.0.0.1:27017`.

```bash
npm install
cp .env.example .env      # the local block at the top of the file
npm run migrate           # applies database/sql, once each, recorded in schema_migrations
npm run seed              # loads frontend/data into MySQL and MongoDB
npm run start:full        # DATABASE_MODE=full: fails loudly if either database is missing
```

The database and the user have to exist first, because `npm run migrate` connects to `MYSQL_DB` rather
than creating it. The container creates that pair from `MYSQL_DB`, `MYSQL_USER` and `MYSQL_PASSWORD`; on
a local install, the same three values:

```sql
CREATE DATABASE huntyourtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'hyt_app'@'localhost' IDENTIFIED BY '<the MYSQL_PASSWORD from .env>';
GRANT ALL PRIVILEGES ON huntyourtrack.* TO 'hyt_app'@'localhost';
```

`npm start` with no `DATABASE_MODE` is `auto`: MySQL when it answers, the shipped dataset when it does
not. `npm run reset` drops the tables, replays every migration and seeds again, and `npm run self-test`
prints one line per check: the databases, the migrations, the row counts, sign-in, the CV endpoints and
the dataset files. Every other variable is in `.env.example` with its default and a comment.

### Check that it works

Three requests, in a second terminal, answer in every mode:

```bash
curl -s http://127.0.0.1:3000/api/v1/health
curl -s http://127.0.0.1:3000/api/v1/stats
curl -s -X POST http://127.0.0.1:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"student@huntyourtrack.local","password":"HuntYourTrack2026!"}'
```

`"status":"ok"` from the first, `"courses":{"total":10241}` and `"jobs":{"total":2500}` from the second,
and a `token` from the third.

### Accounts

| Account | Password | What it is |
| --- | --- | --- |
| `student@huntyourtrack.local` | `HuntYourTrack2026!` | a demo student, created on first run |
| `employer@huntyourtrack.local` | `HuntYourTrack2026!` | a demo employer, created on first run |
| `admin@huntyourtrack.local` | none by default | not created unless you ask for it |

The demo accounts carry a published password, so no administrator is seeded by default.
`npm run demo:admin` generates a random password, creates the administrator with all seven console
permissions, signs in once to prove it works, and prints the address and the password;
`npm run create-admin -- --email you@example.com` does the same for any address in the database-backed
modes.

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
  pages["GitHub Pages<br/>frontend only, no API"]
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
`/api/v1` from three interchangeable layers with the same row shapes, and `scripts/ingestion/` writes the
dataset both of them read. Diagrams, and the tables behind them, are in
[docs/architecture/README.md](docs/architecture/README.md).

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
card and excluded from the counts: that is where the 457 comes from. The CV check is keyword matching
against the catalog's own skill vocabulary in `backend/cv/`, so the same CV always scores the same; only
`POST /api/v1/cv/generate` calls Gemini, when `GEMINI_API_KEY` is set.

## What is not built yet

- **The hosted site has no API, so it cannot write.** The dashboards are read-only there and every action
  that changes something needs a local run. That is the first thing this file says after the
  introduction, so a judge does not discover it on the day.
- **The nightly refresh is paused.** `daily-catalog-sync.yml` keeps its schedule commented out and runs
  only when someone starts it, because the run commits the same files the site reads. The catalog here
  is the data of 10 December 2026.
- **The Kubernetes manifests in `k8s/` have not been applied to a cluster.** They describe the same stack
  as `docker compose`; `k8s/README.md` gives the apply order and says so.
- **The 2,500 postings are capped per board.** 11,417 postings the boards offered are not in the
  catalog, because a fixed budget keeps the run inside its time limit. The file says so itself in its
  `meta` block, and so does the section above.
- **Coverage is uneven.** 1,156 of the 5,297 providers have courses mapped to them, and 4,141 do not.
- **The workspace top bar drops its search field below 1024 pixels wide.** It is there on a desktop and
  not on a phone; `frontend/css/screens.css` removes it on purpose.
- **Nothing is scraped behind a login, and no source is read through a browser.** If a board starts
  requiring authentication, its postings stop arriving rather than being worked around.

## Tests

```bash
npm test              # the API suites, the data checks, then the database suites when MySQL answers
npm run test:lite     # the lite suite, no database needed
npm run self-test     # one line per check, both modes
```

`tests/` holds the Node suites and 21 Playwright spec files, which run in a mobile and a desktop project
against the site and a lite-mode server: `npx playwright test`.

## Documentation

| Document | What is in it |
| --- | --- |
| [docs/architecture/README.md](docs/architecture/README.md) | components, deployment shapes, the stores, the ERD, the ingestion pipeline, and how to regenerate the diagrams |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | environment variables and the four deployment shapes |
| [docs/run-locally.md](docs/run-locally.md) | pointing a page at a backend on another address |
| [docs/manual-postings.md](docs/manual-postings.md) | adding a course or a job by hand, and why those rows are counted separately |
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
