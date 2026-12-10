# HuntYourTrack

HuntYourTrack is a catalogue of real courses, internships and job postings for university students, built
around one idea: a track. A track is a short ordered list of real courses, in the order to take them, that
leads to a job somebody is actually hiring for. Every course and every posting on the site is a record
collected from the provider's own page or the employer's own job feed, or added by an administrator from a
page they read and badged as such, and every card links back to the page it came from. Nothing on a card is invented: a field the record does not carry is left blank rather
than filled in. It is built for students in Egypt and the wider region who are deciding what to study next,
and for the employers and universities on the other side of that decision.

![The HuntYourTrack landing page](docs/screenshots/01-landing.png)

## Read this before you click the live site

The deployment at <https://engmohamedelabsy.github.io/HuntYourTrack/> is the frontend served as static
files. GitHub Pages publishes the `frontend/` folder and nothing else, so there is no API on that origin.

- **What works there:** the public catalogue with the real data, which is the counts, search, filters, sort
  and every card linking to its source; and the three account dashboards, which draw their real panels from
  the shipped export in read-only mode, with a bar across the top of each page that says "Read-only:
  shipped data, no server. Writes are off."
- **What does not work there:** anything that writes. Signing in, saving a course, applying, posting an
  internship and provisioning an administrator all need the API, so those controls are inert.

A visitor can therefore see the product and cannot change it. To use it rather than look at it, run it
locally: two commands, no database, see [Run it locally](#run-it-locally). This is worth knowing before a
demonstration, not after one.

## What is in the catalogue today

| What | Count | Where the number comes from |
| --- | --- | --- |
| Courses, free and paid, across 21 track families | 10,241 | `frontend/data/counts.json` |
| Guided projects among those courses | 161 | same |
| Arabic editions of courses | 1,757 | same |
| Course providers | 5,297 | same |
| Internships and opportunities | 309 | same |
| Live postings read from employers' own ATS feeds | 2,500 | `frontend/data/jobs-live.json` |
| Employers' job boards behind those postings | 57, over 7 ATS systems | same file, `meta.boards` |
| Countries represented in the course catalogue | 200 | `counts.json` |
| Cards added by an administrator and badged as such | 457 | `frontend/data/manual-postings.json` |

The counts file is written by the export from the database and checked by `npm run data:check` before
every deploy, so the number in this table and the number of rows in the file cannot drift apart without
the build failing.

### What the posting file actually is

The 2,500 postings are a sample with a fixed budget, not a census. The numbers below are from the file's own
`meta` block, written by the run that produced it.

- The boards were offering 13,882 postings when the run asked. The run collected 2,448 of them (2,439
  fetched, 9 duplicate URLs that collapse into rows the file already had) and the per-board cap kept the
  other 11,434 out of the request entirely. 13,882 is the file's own arithmetic: returned plus truncated.
- The allocation rule behind the cap is a floor of 25 rows per board and the remainder shared out by the
  square root of what each board offered, so a large board cannot crowd out a small one and the total stays
  inside the budget.
- The total is held at 2,500 by dropping rows as rows are added. The last run started at 2,725 and ended at
  2,500: it dropped 225 rows, of which 223 were live postings the cap pushed out and 2 had gone stale. Every
  dropped row is recorded per board in the file, so the number is auditable rather than asserted.
- Nine of the 2,500 are typed Internship, because that is what those employer boards return. Nothing was
  filtered out to reach that number. The 309 internships in the table above are a separate catalogue of
  verified internship programmes, not a subset of the 2,500.
- Of the 2,500, 739 state a salary and 2,146 carry skills taken from the posting's own words. 1,005 state no
  employment type at all, and the ones that do use 32 different spellings, which is why nothing here is
  grouped by it.
- 2,421 of the rows were confirmed by their employer's feed on 2026-12-09 and 78 on the previous day; one was
  confirmed by loading its page and finding the posting title on it.

## The four surfaces

### 1. The public catalogue

Anyone, no account. Courses, internships, jobs and providers are separate pages over the same data, each
with search, filters, sort and a details page per record. A card shows the provider, the language, the
level, the duration and the link out; a course whose provider forbids republication carries facts only,
with no description and no image from that provider. The order inside a track is our recommendation, not a
provider's stated prerequisite, and the data file says so.

![Courses across every discipline](docs/screenshots/02-catalogue.png)

### 2. The student workspace

Sign in as a student and the catalogue becomes a plan: saved courses, applications, a CV check that
scores a resume against the catalogue's own skill vocabulary, and a roadmap page that draws a track as an
ordered ladder of courses.

![The student workspace](docs/screenshots/03-student.png)

### 3. The employer workspace

An employer posts an internship or a vacancy and reviews applicants ranked against the posting. Nothing an
employer posts goes live on its own: it waits in the approval queue until an administrator with the
approve-posts permission accepts it, either once or permanently.

![The employer workspace, with a posting waiting for approval](docs/screenshots/04-employer.png)

### 4. The admin console

The console is split into twelve sections behind seven permissions, and an account only sees the sections
it holds: numbers, accounts and provisioning, the catalogue, approvals, reports and moderation, support
messages, and settings. The overview is the running totals the rest of this README quotes.

![The admin console overview](docs/screenshots/05-admin.png)

### On a phone

The four surfaces are one responsive site. The catalogue at 390 pixels wide:

<img src="docs/screenshots/06-mobile.png" alt="The catalogue on a 390 pixel viewport" width="300">

All six screenshots are from a fresh local install of this repository on 10 December 2026, signed in with
the demo accounts described below. The student frame has a few saved courses and followed providers in it
and the employer frame has one submitted posting, so the panels are not empty. They are screenshots, not
mockups.

## Run it locally

You need Node 18 or newer. This was run on Node 22.23.5 and npm 10.9.9 on Linux. Nothing else is required
for the path below: no MySQL, no MongoDB, no Docker.

```bash
git clone https://github.com/EngMohamedElabsy/HuntYourTrack.git
cd HuntYourTrack
npm install
npm start
```

Open <http://127.0.0.1:3000>. The site and the API are one process on one port.

With no database answering, the server says so and serves the dataset that ships in `frontend/data`:

```
[lite] demo accounts ready: student@huntyourtrack.local, employer@huntyourtrack.local
[lite] demo password for student@huntyourtrack.local, employer@huntyourtrack.local: HuntYourTrack2026!
[mode] lite — no MySQL, no MongoDB, no Docker needed
[mode] MySQL unreachable at 127.0.0.1:3306 (ECONNREFUSED)
[mode] dataset: <your checkout>/frontend/data
[mode] loaded in 337ms: 5297 providers, 10241 courses, 309 internships, 2500 jobs, 1757 course localisations
[startup] HuntYourTrack listening on http://0.0.0.0:3000 (development, lite mode)
```

That is the real output of the run this README was written against. The millisecond figure changes; the
counts do not.

### Accounts

| Account | Password | What it is |
| --- | --- | --- |
| `student@huntyourtrack.local` | `HuntYourTrack2026!` | a demo student, created on first run |
| `employer@huntyourtrack.local` | `HuntYourTrack2026!` | a demo employer, created on first run |
| `admin@huntyourtrack.local` | none by default | not created unless you ask for it, see below |

The two demo accounts are rows with a published password, so no administrator is seeded by default. To get
one, run:

```bash
npm run demo:admin
```

That generates a random password on your machine, starts the server with `SEED_DEMO_ADMIN=true`, creates
`admin@huntyourtrack.local` with all seven console permissions, signs in once to prove it works, and prints
the address and the password. It changes no existing account. `npm run create-admin -- --email you@example.com`
creates a real administrator under any address in the database-backed modes.

Writes land in `.data/lite-state.json`, so the saves, follows, postings and accounts you make survive a
restart. Delete that file for a clean slate. `sh scripts/dev-up.sh` starts the server and prints the URLs
and demo accounts once it answers.

### Check that it works

Three requests, in a second terminal, answer on every mode:

```bash
curl -s http://127.0.0.1:3000/api/v1/health
curl -s http://127.0.0.1:3000/api/v1/stats
curl -s -X POST http://127.0.0.1:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"student@huntyourtrack.local","password":"HuntYourTrack2026!"}'
```

`"status":"ok"` from the first, `"courses":{"total":10241}` and `"jobs":{"total":2500}` from the second,
and a `token` from the third. `npm run self-test` is the fuller check: one line per check for the
databases, the migrations, the row counts, sign-in, the CV endpoints and the dataset files, and it passes
in both modes.

### The environment variables

Nothing has to be set for the path above. `.env.example` lists every variable the code reads, with the
defaults and a comment on each; copy it to `.env` when you want to change something.

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT`, `HOST` | `3000`, `0.0.0.0` | where the one process listens |
| `DATABASE_MODE` | `auto` | `auto` uses MySQL when it answers and the shipped dataset when it does not; `full` fails loudly without both databases; `lite` never touches them |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DB`, `MYSQL_USER`, `MYSQL_PASSWORD` | `127.0.0.1`, `3306`, `huntyourtrack`, `hyt_app` | the relational store |
| `MONGO_URI`, `MONGO_DB_NAME` | `mongodb://127.0.0.1:27017`, `huntyourtrack_catalog` | the course documents |
| `TOKEN_SECRET`, `TOKEN_TTL_SECONDS`, `BCRYPT_ROUNDS` | placeholder, `604800`, `10` | bearer token signing and password hashing |
| `DEMO_PASSWORD` | `HuntYourTrack2026!` | the password the two demo accounts are created with |
| `SEED_DEMO_ADMIN`, `LITE_ADMIN_PASSWORD` | off, unset | create the administrator; the password must be at least 8 characters |
| `LITE_STATE_FILE` | `.data/lite-state.json` | where lite mode keeps its writes |
| `DATA_DIR` | `frontend/data` | where the dataset is read from |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | CORS allow list for the API |
| `MAIL_HTTP_URL`, `MAIL_HTTP_TOKEN`, `MAIL_FROM` | unset | password-reset delivery. With no provider configured the message goes to the server log and the console's outbox, labelled as the development transport, so the flow is demonstrable without an inbox |
| `GEMINI_API_KEY` | unset | optional, for the CV summary only. Without it that endpoint returns a fixed template |

### The database-backed path

For MySQL and MongoDB, use the container stack. It runs the app on 3000, MySQL 8.0.36 on 3307 and
MongoDB 7.0.14 on 27018, with health checks that gate the app's start:

```bash
cp .env.example .env          # the credentials in it work as shipped for a local stack
docker compose up -d --build
docker compose ps             # three services, all healthy
```

The app container waits for both databases, runs the migrations, seeds on first boot, and then serves the
same site and API. `docker compose down -v` removes the containers and both data volumes.
`npm run migrate`, `npm run seed` and `npm run reset` do the same work against databases installed on your
own machine. [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) has the variables, the four deployment shapes and the
verification commands for each.

## How the system is put together

One static site, one Node process, one nightly collector.

```mermaid
flowchart LR
  subgraph browser["Browser"]
    direction TB
    cat["Public catalogue"]
    stu["Student workspace"]
    emp["Employer workspace"]
    adm["Admin console"]
  end

  api["One Node process<br/>Express, /api/v1, static files"]

  subgraph pipe["Nightly collector"]
    direction TB
    src["Sources<br/>Coursera API, open course pages,<br/>57 ATS boards over 7 systems"]
    norm["Normalise, gate, dedupe"]
    guard["Verify counts, publish"]
  end

  mysql[("MySQL<br/>41 tables, 2 views")]
  mongo[("MongoDB<br/>course documents")]
  data["Shipped dataset<br/>frontend/data, 32 files"]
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

The short version:

- **`frontend/`** is the product. 18 pages, 61 JavaScript modules and 15 stylesheets with no build step:
  the files are what ships.
- **`backend/`** is one Express process serving the site and `/api/v1` from three interchangeable data
  layers: MySQL, MongoDB, or the shipped JSON. All three produce the same row shapes, so the response
  mappers are shared and a surface cannot tell which one answered.
- **`scripts/ingestion/`** is the collector. It reads provider and employer sources over HTTP, normalises
  every record into one row shape, drops anything it cannot verify, dedupes on the canonical URL, and
  writes the dataset the site and the API both read.
- **`scripts/ci/verify-data-counts.js`** is the gate. It compares the files with the recorded counts and
  with each other, and fails the run on a floor breach, so a bad night commits nothing and the site keeps
  the last good data.
- **GitHub Pages** publishes `frontend/` only, which is why the hosted site can be read but not written:
  the catalogue and the three dashboards render from the shipped export, and every write needs the API.

The long version, with the component, deployment, ERD and ingestion diagrams and the tables behind each
one, is [docs/architecture/README.md](docs/architecture/README.md).

## What the collector does, and what it does not

One run a night, started by the cron in `.github/workflows/daily-catalog-sync.yml`. There is no model call
anywhere in this path, and no orchestrator service.

1. Read the source registry: the provider list, the ATS board list, and the canonical open-course list.
2. Fetch. `scripts/ingestion/reverse-api-ingestion.js` pages the public Coursera catalogue API, resolves
   partner names, and verifies each open-course page over HTTP. `scripts/ingestion/ats-jobs-ingestion.js`
   reads each employer's own board: Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee and
   Amazon.jobs. HTTP only, no browser.
3. Normalise into one row shape, strip HTML, take skills only from the posting's own words, read the
   country from the location text, and keep a salary only where the posting states one.
4. Gate. A record with no canonical URL, a placeholder image, a soft 404 page, or a title that is not a
   genuine posting is dropped and counted, never published.
5. Dedupe on the canonical URL and publish to `frontend/data/`, the seed input, and the logo folder in one
   run.
6. Report per-source run statistics into the `meta` block of `jobs-live.json`, the console, and the
   database logs.
7. Guard. The count verifier runs before the commit; a failed run commits nothing.

Providers that no collector can reach are added by hand through `npm run admin:manual`, a form that runs
the pipeline's own normalisation and the same checks, then writes exactly one file. Those rows are marked
`source: "manual"`, badged on the card, and excluded from the counts. That is where the 457 in the table
above comes from.

The CV check is keyword matching against the catalogue's own skill vocabulary in `backend/cv/`, so the same
CV and the same catalogue always give the same score. One endpoint is different: `POST /api/v1/cv/generate`
writes a two-sentence CV summary and calls Gemini when `GEMINI_API_KEY` is set. With no key it returns a
fixed template instead, which is what a local run does by default. Nothing in the nightly catalogue
pipeline calls a model.

## What is not built yet

- **The hosted site has no API, so it cannot write.** The dashboards are read-only there and every action
  that changes something needs a local run. That is the first thing this README says after the
  introduction, so a judge does not discover it on the day.
- **The Kubernetes manifests in `k8s/` have not been applied to a cluster.** They describe the same stack
  as `docker compose`; `k8s/README.md` gives the apply order and says so.
- **The 2,500 postings are capped per board.** 11,434 postings the boards offered are not in the
  catalogue, because a fixed budget keeps the nightly run inside its time limit. The file says so itself in
  its `meta` block, and so does the section above.
- **Coverage is uneven.** 1,156 of the 5,297 providers have courses mapped to them, and 4,141 do not.
- **Search on the catalogue is hidden below 768 pixels wide.** The filters and the sort control do work at
  that width; the search field does not fit the bar and is removed there on purpose.
- **Nothing is scraped behind a login, and no source is read through a browser.** If a board starts
  requiring authentication, its postings stop arriving rather than being worked around.

## Tests

```bash
npm test              # the API, lite mode, the guards and the data checks, then the database suites if one answers
npm run test:lite     # no database needed
npm run test:backend  # the modular API only
npm run self-test     # one line per check, both modes
```

`tests/` holds 42 Node test files and 17 Playwright specs. `npm test` runs 34 of the Node files plus the
data-count verifier, and adds the database-backed suites when MySQL answers. The Playwright specs cover
guards, navigation, responsive layout, security and the static build's read-only mode, and run under
`npx playwright test`.

## Repository layout

```
frontend/            the site: pages, js, css, data, assets, tools
backend/             one Express process: routes, controllers, db, lite, cv, seed, sync
database/            sql migrations, the provider and track registry, the collector's own mirror
scripts/             ingestion, ci guards, dev and self-test helpers
docs/                architecture, requirements, designs, ui-ux, project history, screenshots
tests/               Node suites and Playwright specs
k8s/                 manifests, not applied
.github/workflows/   ci, deploy, nightly sync, stack smoke, team metrics, sprint monitor
docker-compose.yml   app, MySQL and MongoDB
.env.example         every variable the code reads
```

Counted from the tree on 10 December 2026: 18 pages in `frontend/pages`, 61 modules in `frontend/js`, 15
stylesheets in `frontend/css`, 32 data files in `frontend/data`, 33 migration files in `database/sql`
(5 first-generation, 28 under `core/`), 41 tables and 2 views after replaying those migrations.

## Documentation

| Document | What is in it |
| --- | --- |
| [docs/architecture/README.md](docs/architecture/README.md) | components, deployment shapes, the stores, the ERD, the ingestion pipeline, and how to regenerate the diagrams |
| [docs/run-locally.md](docs/run-locally.md) | how to point a page at a backend on another address, and why no address is baked into the frontend |
| [docs/requirements/REQUIREMENTS.md](docs/requirements/REQUIREMENTS.md) | functional and non-functional requirements with traceability |
| [docs/ui-ux/UI_UX_DESIGN.md](docs/ui-ux/UI_UX_DESIGN.md) | design tokens, layout system, screens |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | environment variables and the container deployment |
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
