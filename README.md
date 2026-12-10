# HuntYourTrack

[![CI](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml)

A course, internship and job discovery platform for university students. The catalogue is built from
provider data, the cards are the product surface, and every value printed on a card is either a real
field from the record or not printed at all.

The site runs as static files on GitHub Pages and the API runs as one Node process on one port.
The same API answers from MySQL and MongoDB, or from the shipped dataset with no database at all.

**Live site:** <https://engmohamedelabsy.github.io/HuntYourTrack/>

![The HuntYourTrack landing page](docs/screenshots/home.png)

The landing page on the live site: the search-first top bar, the two calls to action, and the country
globe the counters are drawn from.

![The course catalogue](docs/screenshots/courses.png)

The catalogue: 10,241 courses with the provider's own artwork, filters over discipline, region,
language and provider, and the licence deed printed on the cards that carry one.

| What ships today | Count |
| --- | --- |
| Courses (free and paid, 21 tracks) | 10,241 (161 guided projects) |
| Providers | 5,297 |
| Internships and opportunities | 309 |
| Live job postings from employers' own ATS feeds | 2,500 |
| Provider logos | 1,935 |
| MySQL relations | 43 (41 tables and 2 views) |
| Pages in `frontend/pages` | 18 |

Counts come from `frontend/data/counts.json`, which the export writes from the database like
`courses-catalog.json` itself (`npm run data:export`), and `npm run data:check` verifies against the
database before every deploy.

## Stack

| Layer | What it is |
| --- | --- |
| Site | Static HTML, CSS and ES modules in `frontend/`. No framework, no build step: the files are the product, and GitHub Pages serves them as they are. |
| API | Node.js 20 and Express in `backend/`, one process on one port, serving the site and `/api/v1` together. |
| Relational store | MySQL 8, database `huntyourtrack`: 41 tables and 2 views, created by `database/sql/` (the 8 original tables) and `database/sql/core/` (the migrations the app runs). |
| Document store | MongoDB 7, database `huntyourtrack_catalog`: course details and localisations, message threads, ingestion and sync logs. |
| Shipped dataset | The JSON the collector writes into `frontend/data/`, which the site and the lite API read with no database behind them. |
| Collector | Two Node scripts in `scripts/ingestion/`, run by GitHub Actions. HTTP only: no browser, no model call. |
| Tests | `node --test` suites and Playwright specs in `tests/`. |
| Delivery | GitHub Actions for CI and the Pages deploy, `Dockerfile.app` and `docker compose` for the full stack, and k8s manifests that have not been applied. |

## Run it locally

Everything below starts from a fresh clone and ends at the same site on <http://127.0.0.1:3000>. Pick the
one that matches what you have installed. The commands are the ones that were run on a clean checkout on
10 Dec 2026 (Node 22.23.5, MySQL 8.0.36, MongoDB 7.0.14, Linux), and the output quoted under each step is
what came back.

You need **Node 18 or newer** for all three. The second and third also need MySQL 8 and MongoDB 7,
either installed or in Docker.

### 1. No database at all (lite mode)

The catalogue ships in `frontend/data`, so this path needs nothing but Node. Use it to work on the
frontend or the API, or to look at the site before you touch a database.

```bash
git clone https://github.com/EngMohamedElabsy/HuntYourTrack.git
cd HuntYourTrack
npm install
npm start
```

`npm start` serves the site and the API on <http://127.0.0.1:3000>. With no database answering it says so
and serves the shipped dataset:

```
[lite] demo accounts ready: student@huntyourtrack.local, employer@huntyourtrack.local
[lite] demo password for student@huntyourtrack.local, employer@huntyourtrack.local: HuntYourTrack2026!
[mode] lite — no MySQL, no MongoDB, no Docker needed
[mode] MySQL unreachable at 127.0.0.1:3306 (ECONNREFUSED)
[mode] dataset: <your checkout>/frontend/data
[mode] loaded in <n>ms: 5297 providers, 10241 courses, 309 internships, 2500 jobs, 1757 course localisations
[startup] HuntYourTrack listening on http://0.0.0.0:3000 (development, lite mode)
```

The millisecond figure changes per run; the counts do not.

Writes land in `.data/lite-state.json`, so the accounts and applications you make survive a restart.
Delete that file for a clean slate. `sh scripts/dev-up.sh` does the same and also prints the URLs and the
demo accounts once the server answers.

### 2. MySQL and MongoDB installed on your machine

This path uses the real tables: 41 tables and 2 views (43 relations) in MySQL, the course documents in MongoDB, the same
API and the same data as lite mode.

Install MySQL 8 and MongoDB 7, both listening on 127.0.0.1 (this was run on 8.0.36 and 7.0.14, the
versions the Docker images pin). Then:

**a. Create the database and the app user, once, as the MySQL root user.** The app never creates either,
and `npm run migrate` connects to a database that has to exist already.

```bash
mysql -u root -p
```

```sql
CREATE DATABASE huntyourtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'hyt_app'@'127.0.0.1' IDENTIFIED BY 'local-app-password';
GRANT ALL ON huntyourtrack.* TO 'hyt_app'@'127.0.0.1';
```

MongoDB needs no setup: the app creates its database on the first write.

**b. Point the app at them.** `cp .env.example .env` and set `MYSQL_PASSWORD` to the password you used
above. The rest of `.env.example` already points at `127.0.0.1:3306` and `mongodb://127.0.0.1:27017`, and
`DATABASE_MODE=auto` means "MySQL when it answers, the shipped dataset when it does not", which is what
you want on a machine where you sometimes run without the databases.

**c. Create the tables, load the catalogue, start it.**

```bash
npm install
npm run migrate     # 43 relations: 41 tables and 2 views; running it again applies only what is new
npm run seed        # 10,241 courses, 5,297 providers, 309 internships, 2,500 jobs, 1,757 Arabic editions
npm start
```

`npm start` now reports the full stack instead of the dataset:

```
[mode] full — MySQL + MongoDB, the shipped dataset is not served
[mode] MySQL answered at 127.0.0.1:3306
[mode] mongodb connected: mongodb://127.0.0.1:27017/huntyourtrack_catalog
[mode] mysql connected: 127.0.0.1:3306/huntyourtrack — 43 tables
```

The mode line counts tables and views together, so `43 tables` there is the 41 tables and 2 views above.
`npm run reset` drops every table and seeds again from `frontend/data`.

### 3. The whole stack in Docker

Three services: `app` (`Dockerfile.app`, Node 20 on port 3000), `mysql` (8.0.36) and `mongodb` (7.0.14).
The app container waits for both database health checks before it starts, then runs
`scripts/docker-entrypoint.sh` (wait, migrate, seed on first boot) and serves the site and `/api/v1`.

```bash
git clone https://github.com/EngMohamedElabsy/HuntYourTrack.git
cd HuntYourTrack
cp .env.example .env
docker compose up -d --build      # build the image, then start the three services in the background
docker compose ps                 # what is running, and whether the health checks passed
```

Then open <http://localhost:3000>. To stop it:

```bash
docker compose down               # remove the containers and the network
docker compose down -v            # the same, and delete the two database volumes
```

Ports, and where the data lives:

| What | Default | Set by |
| --- | --- | --- |
| site and API | `http://localhost:3000` | `APP_PORT_PUBLISHED` |
| MySQL, from a client on your machine | `127.0.0.1:3307` | `MYSQL_PORT_PUBLISHED` |
| MongoDB, from a client on your machine | `127.0.0.1:27018` | `MONGO_PORT_PUBLISHED` |
| MySQL data | volume `mysql-data` at `/var/lib/mysql` | `docker-compose.yml` |
| MongoDB data | volume `mongo-data` at `/data/db` | `docker-compose.yml` |

The host ports are 3307 and 27018 so a MySQL and a MongoDB already installed on your machine keep 3306
and 27017. Inside the compose network the app reaches them as `mysql:3306` and `mongodb:27017`, and those
two are never published. From your machine, MySQL is on 127.0.0.1:3307 as `hyt_app` with the password in
`.env`; MongoDB is on 127.0.0.1:27018 and needs the root user from `.env` with `authSource=admin`.

What to change for your own environment, all of it in `.env` rather than in the compose file:

| Variable | Default | What it changes |
| --- | --- | --- |
| `APP_PORT_PUBLISHED` | `3000` | the port the site and the API are published on |
| `MYSQL_PORT_PUBLISHED`, `MONGO_PORT_PUBLISHED` | `3307`, `27018` | the host ports for the two databases |
| `COMPOSE_PROJECT_NAME` | `huntyourtrack` | prefix on the container and network names, so a second checkout of this repository can run beside the first |
| `APP_IMAGE` | `huntyourtrack/app:2.0.0` | the tag `docker compose build` writes |
| `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`, `MONGO_INITDB_ROOT_PASSWORD`, `TOKEN_SECRET` | placeholders in `.env.example` | the credentials. They work as shipped for a local stack; change them if the published ports are reachable by anyone else |

`.github/workflows/stack-smoke.yml` runs this same command on GitHub's runners: it writes a throwaway
`.env`, checks `docker compose config`, brings the stack up with `docker compose up -d --build --wait`,
then fails unless `/api/v1/health` reports both databases connected, `/api/v1/stats` and the two
databases answer the seeded counts, the connector registry holds its boards, `/api/v1/admin/connectors`
answers 401 to an anonymous caller, and the database-backed test suite runs instead of skipping.

`docker-compose.legacy.yml` keeps the earlier five-service stack (with nginx and a separate ingestion
worker) unchanged. This stack does not use it, and it publishes 3306, 27017 and 8080, so do not run both
at the same time.

`k8s/` holds manifests for the same stack. They have not been applied to a cluster; see
[k8s/README.md](k8s/README.md) for what each file creates and the apply order.

### How to know it worked

These three checks answer on both the database and the no-database paths. Run them in a second terminal
while the server is up:

```bash
curl -s http://127.0.0.1:3000/api/v1/health
curl -s http://127.0.0.1:3000/api/v1/stats
curl -s -X POST http://127.0.0.1:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"student@huntyourtrack.local","password":"HuntYourTrack2026!"}'
```

What you are looking for: `"status":"ok"`, and on the database path `"connected":true` for both `mysql`
and `mongodb`; `"courses":{"total":10241}` and `"jobs":{"total":2500}` in the stats; and a `token` in the
sign-in reply. The site itself is <http://127.0.0.1:3000/>.

`npm run self-test` is the fuller check: one line per check for the databases, the migrations, the row
counts, sign-in, the CV endpoints and all eighteen dataset files. It passes in both modes.

Demo accounts (lite mode creates them on first run, `npm run seed` creates them in full mode):
`student@huntyourtrack.local` and `employer@huntyourtrack.local`, both with the password
`HuntYourTrack2026!`. They are demo rows with a known password, not real users. No administrator is
created by default: seeding one needs `SEED_DEMO_ADMIN=true` and `ADMIN_PASSWORD`, because the demo
password is published in this repository. `npm run create-admin` makes a real administrator under any
address.

### Things that will bite

- **`libaio.so.1` on Ubuntu.** A locally installed `mysqld` exits at once with
  `error while loading shared libraries: libaio.so.1` on a minimal Ubuntu, because the package is not
  installed by default. `apt-get install -y libaio1` fixes it (on 24.04 the package is `libaio1t64`).
  The MySQL image carries it, so this only hits the installed-databases path.
- **Ports 3306 and 27017 already taken.** A MySQL or MongoDB you already run keeps 3306 and 27017, which
  is why the stack publishes 3307 and 27018. If those are taken too, change `MYSQL_PORT_PUBLISHED` and
  `MONGO_PORT_PUBLISHED` in `.env`.
- **A new terminal has none of your `export`s.** If you set `MYSQL_*` in one shell instead of in `.env`,
  the next shell starts in `auto` mode and quietly serves the shipped dataset. Put the values in `.env`.
- **`DATABASE_MODE=full` fails loudly, on purpose.** It is what the app container runs. For a local shell
  `auto` is friendlier: it uses the databases when they answer and the dataset when they do not.
- **The compose databases are not the ones on 3306 and 27017.** Reaching them from your machine needs
  port 3307 (MySQL) and port 27018 plus credentials (MongoDB). Without the port, a client finds nothing
  there, or finds a different database.
- **The stack needs `.env` to exist.** `docker compose` refuses to start and names the variable it is
  missing, rather than starting a database with an empty password.
- **These commands were run on Linux.** The npm and Docker commands are the same on macOS and Windows.
  The install steps for a locally installed MySQL and MongoDB are not; use the vendor's installer there,
  or `docker compose` and install neither.

## Architecture

Three views of the same system, each drawn from the code in this repository. The PlantUML sources,
the images and the known gaps live in [docs/architecture](docs/architecture/), with the commands that
regenerate them.

### What runs, and what it reads

![Component diagram](docs/architecture/component.png)

The site is static files; the API is one Express process; the collector is two scripts on a schedule.
The API reaches the data through three interchangeable layers (`db/mysql.js`, `db/mongo.js` and
`lite/`), and `backend/mode.js` picks one at boot: `DATABASE_MODE=auto` serves MySQL when it answers
and the shipped dataset when it does not.

### One ingestion run, source to page

![Ingestion sequence diagram](docs/architecture/ingestion-sequence.png)

Registry, connectors, normaliser, gate, dedupe, publish, report, guard. A record that fails the gate
is counted and dropped, never published, and a run that fails the guard commits nothing.

### Where each piece runs

![Deployment diagram](docs/architecture/deployment.png)

Three shapes ship: GitHub Pages for the static site, `docker compose` for the app plus MySQL and
MongoDB, and a plain machine running `npm start`. The k8s manifests are in the repository and have
not been applied to a cluster.

### Where the truth lives

- **Every field comes from the source that states it.** A field the provider does not state is left
  empty; nothing is derived, estimated or filled in to make a card look complete.
- **`frontend/data/` is generated, never hand-written.** The collector and the export write it, and
  the one exception is `manual-postings.json`, whose rows are marked `source: "manual"` and badged
  `Added by admin` on the card.
- **`counts.json` is written by the export from the database**, not by the fetch, so the numbers and
  the rows have one producer. `scripts/ci/verify-data-counts.js` compares the files with each other
  and with the counts, and fails the build on a floor breach.
- **MySQL is the relational copy, MongoDB is the collector's own record, and the shipped dataset is
  what the site reads.** `npm run data:check` proves the shipped files are what the database produces
  before a deploy.

## What the data pipeline does

One run of `.github/workflows/daily-catalog-sync.yml`, which also runs on demand. The 04:00 UTC
cron in that workflow is paused on purpose: a run commits `frontend/data`, `database/nosql` and
`database/registry`, so a nightly schedule would overwrite the shipped catalogue with whatever
that night's scrape returned. There is no orchestrator service and no model call anywhere in
this path.

1. **Source registry.** `database/registry/providers/providers.json` (with `status: paused` providers
   skipped), the board list in `scripts/ingestion/ats-jobs-ingestion.js`, the verified internship
   sources, and the canonical open-course list.
2. **Fetch.** `scripts/ingestion/reverse-api-ingestion.js` pages the public Coursera catalogue API,
   resolves partner names, verifies each canonical open-course page over HTTP, and reads the
   internship boards. `scripts/ingestion/ats-jobs-ingestion.js` reads each employer's own ATS feed:
   Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Amazon.jobs. HTTP only; no browser.
3. **Normalise.** `backend/lib/shapes.js`, `toRow()` and `makeRow()` put every source into one row
   shape. HTML is stripped, dates parsed, skills taken only from the posting's own words, country read
   from the location text, salary only where the posting states one.
4. **Gate.** A record with no canonical URL or image, an unsplash placeholder, a soft-404 page, or a
   title that is not a genuine posting is dropped and counted, never published.
5. **Dedupe and publish.** Rows are merged on the canonical URL (`apply_url` for jobs). A refetched row
   replaces its previous copy; a row not fetched tonight keeps the copy it had, so a thin night cannot
   shrink the catalogue. Output goes to `frontend/data/`, `database/nosql/` and `database/registry/`
   in one run, plus `frontend/assets/logos/`.
   The jobs document goes to both `frontend/data/jobs-live.json`, which the site serves, and
   `database/registry/jobs-live.json`, which the seed reads: one `writeDataset()` call in
   `scripts/ingestion/ats-jobs-ingestion.js` writes the same bytes to both. The registry copy is
   tracked so a fresh clone can seed before any ingest has run, and neither copy is hand-edited.

6. **Report.** Per-source run stats (`returned`, `included`, `outcome`) land in the `meta` block of
   `jobs-live.json`, in the console, and in MongoDB (`ingestion_logs`, `sync_log`).
7. **Guard.** `scripts/ci/verify-data-counts.js` compares the files with `counts.json` and with each
   other, checks the description shards, checks one id per posting, refuses fabricated fields, and
   fails the run on a floor breach or on a drop past the no-regression ratchet. The floors are not
   written here: each count and its tolerance are recorded in `database/registry/data-floor.json`,
   and the run reads them from there rather than carrying its own copy. A failed run commits
   nothing, so the site keeps the last good data.

The connector registry (`backend/seed/connectors.js`, tables `provider_connectors` and
`provider_connector_runs`) records, for every provider, how its data can be read, or why it cannot: one
row per provider, classified from `frontend/data/provider-coverage.json` as platform-partner,
provider-site, both, or unknown with the reason. The ATS board a provider also runs sits on that row
(`ats_name`, `board_ref`), and a board whose employer never published a course gets a row of its own.
On today's data that is 246 providers read through a platform, 904 with course pages of their own, and
56 boards over 6 ATS systems. `secret_ref` holds the name of a secret, never the secret: every feed
behind these connectors is public, so it is empty today. `GET /api/v1/admin/connectors` lists them and
is admin-only.

In full mode `npm run sync` additionally reconciles MySQL: new rows are inserted, changed rows updated,
and rows that vanished from the dataset are marked `stale = 1` rather than deleted. Each run writes one
`sync_log` document and appends to `.data/sync-log.json`.

## Adding a course or a job by hand

Some providers will never be reachable from a collector. An administrator adds those rows by hand:

```bash
npm run admin:manual        # a form at http://127.0.0.1:4400
```

The screen builds the row with the pipeline's own normalisation (a job goes through the jobs
ingestion's `makeRow()`), runs the rules in `scripts/ci/manual-checks.js` that the build guard also
runs, opens the link and records its HTTP status, and writes exactly one file:
`frontend/data/manual-postings.json`. Publishing runs the guard, then commits that file and pushes
it, which is what the Pages deploy picks up. A course card for a provider whose terms forbid
republication carries facts only - the title, the provider, the language, the level, the subject and
the link out - and never their description or their image.

A hand-added row is marked `source: "manual"`, names who added it and when and which page its facts
were read from, and is badged `Added by admin` on every card. It is not part of `counts.json`: the
counts are built from the collected files alone, the guard fails if a manual marker ever appears
inside one of them, and it fails if a count ever includes the manual rows.
The same screen imports a CSV of cards (`npm run admin:manual -- --import cards.csv --as you@example.com`),
all or nothing, with every line reported, so a lane that produces hundreds of factual cards does not
have to be typed in. It also shows and downloads the provider and connector picture as
`frontend/data/provider-connectors.csv`, one row per provider with the best route to it and every
other route it is reachable by. [docs/manual-postings.md](docs/manual-postings.md) has the whole story.

## Where things live

```
HuntYourTrack/
├── README.md                  this file
├── frontend/                  static site, no build step
│   ├── index.html             landing page
│   ├── pages/                 18 pages: auth, courses, internships, jobs, search, details,
│   │                          student, employer, admin, roadmap, cv, profile, provider(s),
│   │                          explore, onboarding, reset, splash
│   ├── js/                    61 modules: shell, guards, API client, canvas engines
│   ├── css/                   15 stylesheets (design tokens in style.css)
│   ├── data/                  the shipped dataset the site and the API both read
│   ├── tools/                 build-logo-order.js, build-skill-courses.js
│   └── assets/                logos, images, fonts, favicon
├── backend/                   one Node process: site + /api/v1
│   ├── server.js, app.js      Express app, CORS, static files, 404, error handler
│   ├── mode.js                DATABASE_MODE=auto|full|lite, probes MySQL
│   ├── routes/                *.api.routes.js plus legacy.bridge.js for the first endpoints
│   ├── controllers/, middleware/, lib/, cv/
│   ├── db/                    mysql.js, mongo.js, migrate.js
│   ├── lite/                  the file-backed layer (store, routes, state)
│   ├── seed/                  seed.js, connectors.js, create-admin.js
│   └── sync/                  run.js, live.js, reconcile.js, datasets.js, log.js
├── database/
│   ├── sql/                   the original 8 tables (001..005), still queried by the legacy routers
│   ├── sql/core/              the migrations the app runs, 001..026
│   ├── registry/              provider, track and course registry the ingestion reads and writes
│   └── nosql/                 the ingestion's own catalogue mirror
├── scripts/
│   ├── ingestion/             the two collectors and their README
│   ├── ci/                    verify-data-counts.js, the gate before every deploy
│   ├── dev-up.sh, self-test.js, wait-for.js, needs-seed.js, docker-entrypoint.sh
│   └── build-master-registry.js, serve-frontend.js, generate-team-metrics.js
├── tests/                     62 test files: node --test suites and Playwright specs
├── docs/                      architecture, designs, requirements, UI/UX, deployment,
│                              screenshots, project history
├── k8s/                       manifests (not applied) + README
├── .github/workflows/         ci.yml, stack-smoke.yml, deploy.yml, daily-catalog-sync.yml,
│                              team-metrics.yml, sprint-monitor.yml
├── Dockerfile.app             the image docker compose runs
├── docker-compose.yml         app + mysql + mongodb
└── .env.example               every variable the code reads, with defaults
```

### Tools that regenerate data

Each of these rewrites a file the site or the API reads. They are run by hand when the thing behind
them changes, which is why they are not npm scripts. `counts.json` used to be one of them; it is
written by the export from the database now, because a counts file built from the same fetch that
filled the catalogue can only ever agree with it.

| Tool | What it rewrites | When to run it |
| --- | --- | --- |
| `frontend/tools/build-logo-order.js` | `frontend/data/provider-logo-order.json`, the ordered list the home provider strip reads | after a catalogue harvest, when logos are added or reordered |
| `frontend/tools/build-skill-courses.js` | `frontend/data/skill-courses.json`, the best course per skill, read by the CV page | when the skill vocabulary or the catalogue changes |
| `scripts/build-master-registry.js` | `database/registry/` (providers, tracks, courses, internships) from `providers_1000.txt` and `tracks_master.txt` | when either source list changes. It is the only record of where that registry came from, so it stays even though nothing wires it up. |
| `scripts/ci/verify-data-counts.js` | nothing; it fails the build | before every deploy, and the sync workflow runs it before it commits |

## Tests

```bash
npm test              # backend API, lite mode, roadmap, fallback, then the DB suites if a DB answers
npm run test:lite     # no database needed
npm run test:audit    # the 9-section end-to-end audit
npm run test:backend  # the modular API only
```

`tests/` also holds the Playwright specs (`guards.spec.ts`, `navigation.spec.ts`,
`responsive.spec.ts`, `security.spec.ts`, `motion.spec.ts`) and the sprint QA specs that shipped with
each unit of work.

`npm test` skips one test, "reset runs twice on a schema that contains views", when the MySQL user may
not create a database: the statements in [Run it locally](#run-it-locally) grant `hyt_app` rights on
`huntyourtrack.*` only, and that test wants to create a probe schema of its own. Everything else runs.

## Licence and attribution

The repository carries no licence file: it is coursework, not a published package. What it does have
is a rule about the material it shows, and that rule is enforced in code and recorded per source.

- **A card is either the provider's own material under the licence that provider grants, or facts we
  read plus a link out.** 3,523 of the 10,241 courses ship a licence deed (CC BY-NC-SA 4.0 or
  CC BY 3.0) and 936 carry the attribution text the deed asks for.
  `frontend/pages/details.html` prints the credit, the deed link and any note about changes made.
- **Where no licence is on file, the card carries facts only**: the title, the provider, the language,
  the level, the subject and the link out. Never the provider's description, never their image. The
  Egypt research found no Egyptian or Arab platform that grants a republication licence, so those rows
  are built that way ([docs/manual-postings.md](docs/manual-postings.md)).
- **The registry records the licence state of every source.** The `connector_sources` table holds
  `licence_status` (`licensed`, `unlicensed` or `unknown`), the licence name and URL, the source's
  terms URL and the date those terms were read, and the admin screen lists all of it per source.
- **Photographs** on the landing page come from Pexels and are credited under the figure, with the
  note that the people in them are not HYT customers.
- **Tooling.** [docs/architecture/references.md](docs/architecture/references.md) records the licence
  of every tool surveyed for the pipeline, and what was taken from it and what was left.

## Documentation

| Document | What is in it |
| --- | --- |
| [docs/README.md](docs/README.md) | index of everything under `docs/` |
| [docs/architecture/README.md](docs/architecture/README.md) | components, deployment shapes, stores, the ingestion pipeline, the ERD, how to regenerate the diagrams |
| [docs/designs/README.md](docs/designs/README.md) | use case, domain model and state diagrams |
| [docs/requirements/REQUIREMENTS.md](docs/requirements/REQUIREMENTS.md) | functional and non-functional requirements with traceability |
| [docs/ui-ux/UI_UX_DESIGN.md](docs/ui-ux/UI_UX_DESIGN.md) | design tokens, layout system, screens |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | environment variables and the container deployment |
| [docs/run-locally.md](docs/run-locally.md) | pointing the deployed site at a backend, and the address baked into `api-config.js` |
| [scripts/ingestion/README.md](scripts/ingestion/README.md) | the collectors, their flags and their output |
| [k8s/README.md](k8s/README.md) | the manifests and their apply order |
| [docs/project/project-log.md](docs/project/project-log.md) | version log, one row per unit of work |
| [docs/project/project-state.md](docs/project/project-state.md) | where the project stands |
| [docs/project/concept-and-tools.md](docs/project/concept-and-tools.md) | problem, solution, personas, stack |
| [docs/project/demo-script.md](docs/project/demo-script.md) | the three-account demo |
| [docs/specs/navigation-map.md](docs/specs/navigation-map.md) | the page map |
| [docs/roadmaps/COMPUTERS_AND_AI_ROADMAP_TREE.md](docs/roadmaps/COMPUTERS_AND_AI_ROADMAP_TREE.md) | the track hierarchy the roadmap pages read |

## Academic context

Course project for the Software Engineering course, academic year 2025-2026, Faculty of Computers and
Information, Damanhour University.

- **Mohamed Yasser Elabsy** ([@EngMohamedElabsy](https://github.com/EngMohamedElabsy)), Computer Science, project lead and architect
- **Hager Khaled** ([@hager678](https://github.com/hager678)), Information Systems, student experience and auth
- **Abdulrahman Masoud** ([@abdulrhman-masoud](https://github.com/abdulrhman-masoud)), Information Technology, employer experience and opportunities

Design files: [Figma UI](https://www.figma.com/design/1IRQUalpMLnDSrWdByB0uW) and
[FigJam architecture board](https://www.figma.com/board/LZD5TcXR4hOkupzCyXfzoq). Technical Q&A lives in
[Discussions](https://github.com/EngMohamedElabsy/HuntYourTrack/discussions).

Developed for educational and academic evaluation.
