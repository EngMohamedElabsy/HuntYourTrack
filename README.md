# HuntYourTrack

A course, internship and job discovery platform for university students. The catalogue is built from
provider data, the cards are the product surface, and every value printed on a card is either a real
field from the record or not printed at all.

The site runs as static files on GitHub Pages and the API runs as one Node process on one port.
The same API answers from MySQL and MongoDB, or from the shipped dataset with no database at all.

**Live site:** <https://engmohamedelabsy.github.io/HuntYourTrack/>

| What ships today | Count |
| --- | --- |
| Courses (free and paid, 21 tracks) | 10,243 (161 guided projects) |
| Providers | 5,304 |
| Internships and opportunities | 309 |
| Live job postings from employers' own ATS feeds | 512 |
| Provider logos | 2,017 |
| MySQL tables | 33 |
| Pages in `frontend/pages` | 17 |

Counts come from `frontend/data/counts.json`, which the export writes from the database like
`courses-catalog.json` itself (`npm run data:export`), and `npm run data:check` verifies against the
database before every deploy.

## Run it

Node 18 or newer. Nothing else is required for the first two commands.

```bash
npm install
npm start                 # auto: MySQL when it answers, the shipped dataset when it does not
```

`npm start` serves the site and the API on <http://localhost:3000> and prints which layer it picked:

```
[mode] full - MySQL + MongoDB, the shipped dataset is not served
[mode] mysql connected: 127.0.0.1:3306/huntyourtrack - 36 tables
```

```bash
npm run start:lite        # the shipped dataset in frontend/data, no database, no Docker
npm run start:full        # MySQL + MongoDB, fails loudly if either is missing
npm run migrate && npm run seed   # create the 36 tables and load the catalogue into them
npm run self-test         # one line per check: databases, migrations, row counts, sign-in, catalogue
```

The full stack in containers (this is the supported deployment):

```bash
cp .env.example .env      # set MYSQL_ROOT_PASSWORD, MYSQL_PASSWORD, MONGO_INITDB_ROOT_PASSWORD, TOKEN_SECRET
docker compose up -d --build
```

`.github/workflows/stack-smoke.yml` runs the same checks on GitHub's runners: it builds the image,
brings the stack up with `docker compose up -d --build --wait`, and fails unless `/api/v1/health`
reports both databases connected and `/api/v1/stats` and the two databases answer the seeded counts
(10,243 courses, 5,304 providers of which 1,165 have courses, 309 internships, 512 jobs, 1,757
localisations), the connector registry holds its 56 boards, and `/api/v1/admin/connectors` answers 401
to an anonymous caller.

Three services: `app` (`Dockerfile.app`, Node 20, port 3000), `mysql` (8.0.36, published on 3307) and
`mongodb` (7.0.14, published on 27018). The app waits for both health checks, applies migrations, seeds
on first boot, then serves the site and `/api/v1`. `docker-compose.legacy.yml` keeps the earlier
five-service stack (with nginx and a separate ingestion worker) unchanged.

`k8s/` holds manifests for the same stack. They have not been applied to a cluster; see
[k8s/README.md](k8s/README.md) for what each file creates and the apply order.

The deployed Pages site is static files only. To point a page at a backend somewhere else, add
`?api=<origin>` to the URL or call `HYT_API.use('<origin>')` in the console. No file has to change.
[docs/run-locally.md](docs/run-locally.md) covers the free ways to stand that backend up.

Demo accounts (lite mode creates them on first run, `npm run seed` creates them in full mode):
`student@huntyourtrack.local` and `employer@huntyourtrack.local`, both with the password
`HuntYourTrack2026!`. They are demo rows with a known password, not real users. No administrator is
created by default: seeding one needs `SEED_DEMO_ADMIN=true` and `ADMIN_PASSWORD`, because the demo
password is published in this repository. `npm run create-admin` makes a real administrator under any
address.

## What the data pipeline does

One nightly run, started by the cron in `.github/workflows/daily-catalog-sync.yml`. There is no
orchestrator service and no model call anywhere in this path.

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
   fails the run on a floor breach (8,500 courses / 280 internships / 5,200 providers) or a drop over
   1% against the last commit. A failed run commits nothing, so the site keeps the last good data.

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
│   ├── pages/                 17 pages: auth, courses, internships, jobs, search, details,
│   │                          student, employer, admin, roadmap, cv, profile, provider(s),
│   │                          explore, onboarding, splash
│   ├── js/                    45 modules: shell, guards, API client, canvas engines
│   ├── css/                   9 stylesheets (design tokens in style.css)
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
│   ├── sql/core/              25 tables + the migrations 002..011 the app runs
│   ├── registry/              provider, track and course registry the ingestion reads and writes
│   └── nosql/                 the ingestion's own catalogue mirror
├── scripts/
│   ├── ingestion/             the two collectors and their README
│   ├── ci/                    verify-data-counts.js, the gate before every deploy
│   ├── dev-up.sh, self-test.js, wait-for.js, needs-seed.js, docker-entrypoint.sh
│   └── sync-registry-data.js, build-master-registry.js, serve-frontend.js, generate-team-metrics.js
├── tests/                     27 Node and Playwright suites
├── docs/                      architecture, designs, requirements, UI/UX, deployment, project history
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
| `scripts/sync-registry-data.js` (`npm run data:sync`) | the registry copy of the catalogue | when the registry copy has to be rebuilt from the dataset |
| `scripts/ci/verify-data-counts.js` | nothing; it fails the build | before every deploy, and the nightly sync runs it before it commits |

## Documentation

| Document | What is in it |
| --- | --- |
| [docs/README.md](docs/README.md) | index of everything under `docs/` |
| [docs/architecture/README.md](docs/architecture/README.md) | components, deployment shapes, stores, the ingestion pipeline, the ERD, how to regenerate the diagrams |
| [docs/designs/README.md](docs/designs/README.md) | use case, domain model and state diagrams |
| [docs/requirements/REQUIREMENTS.md](docs/requirements/REQUIREMENTS.md) | functional and non-functional requirements with traceability |
| [docs/ui-ux/UI_UX_DESIGN.md](docs/ui-ux/UI_UX_DESIGN.md) | design tokens, layout system, screens |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | environment variables and the container deployment |
| [docs/run-locally.md](docs/run-locally.md) | running the API for free and pointing the site at it |
| [scripts/ingestion/README.md](scripts/ingestion/README.md) | the collectors, their flags and their output |
| [k8s/README.md](k8s/README.md) | the manifests and their apply order |
| [docs/project/project-log.md](docs/project/project-log.md) | version log, one row per unit of work |
| [docs/project/project-state.md](docs/project/project-state.md) | where the project stands |
| [docs/project/concept-and-tools.md](docs/project/concept-and-tools.md) | problem, solution, personas, stack |
| [docs/project/demo-script.md](docs/project/demo-script.md) | the three-account demo |
| [docs/specs/navigation-map.md](docs/specs/navigation-map.md) | the page map |
| [docs/roadmaps/COMPUTERS_AND_AI_ROADMAP_TREE.md](docs/roadmaps/COMPUTERS_AND_AI_ROADMAP_TREE.md) | the track hierarchy the roadmap pages read |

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
