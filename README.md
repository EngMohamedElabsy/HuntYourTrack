# HuntYourTrack

Real courses, internships and job postings for students in Egypt and the wider region, arranged into
tracks: a short ordered list of real courses, in the order to take them, that leads to a job somebody
is actually hiring for.

[![Frontend CI](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/ci.yml/badge.svg)](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/ci.yml)
[![Full stack smoke](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/stack-smoke.yml/badge.svg?branch=main)](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/stack-smoke.yml)
[![Page verification](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/page-verify.yml/badge.svg?branch=main)](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/page-verify.yml)
[![Deploy](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/deploy.yml)

**The front end**

![HTML5](https://img.shields.io/badge/HTML5-pages-E34F26?logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-32%20stylesheets-1572B6?logo=css&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20modules-F7DF1E?logo=javascript&logoColor=black)
![Mermaid](https://img.shields.io/badge/Mermaid-diagrams-FF3670?logo=mermaid&logoColor=white)

**The server**

![Node.js](https://img.shields.io/badge/Node.js-20-5FA04E?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![JSON](https://img.shields.io/badge/JSON-shipped%20data-292929?logo=json&logoColor=white)

**The data**

![MySQL](https://img.shields.io/badge/MySQL-8.0-4479A1?logo=mysql&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-7.0-47A248?logo=mongodb&logoColor=white)
![Python](https://img.shields.io/badge/Python-3-3776AB?logo=python&logoColor=white)

**Collecting and checking**

![Cheerio](https://img.shields.io/badge/Cheerio-page%20reads-E88C1D?logo=cheerio&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-90%20specs-2EAD33?style=flat)
![Bash](https://img.shields.io/badge/Bash-scripts-4EAA25?logo=gnubash&logoColor=white)

**Shipping it**

![Docker](https://img.shields.io/badge/Docker-compose-2496ED?logo=docker&logoColor=white)
![Kubernetes](https://img.shields.io/badge/Kubernetes-manifests-326CE5?logo=kubernetes&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-7%20workflows-2088FF?logo=githubactions&logoColor=white)
![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-static%20site-222222?logo=githubpages&logoColor=white)
![YAML](https://img.shields.io/badge/YAML-workflows%20and%20manifests-CB171E?logo=yaml&logoColor=white)
![Git](https://img.shields.io/badge/Git-history-F05032?logo=git&logoColor=white)

**Written down**

![PlantUML](https://img.shields.io/badge/PlantUML-architecture-2E7D32?style=flat)
![Markdown](https://img.shields.io/badge/Markdown-96%20documents-000000?logo=markdown&logoColor=white)
![npm](https://img.shields.io/badge/npm-scripts-CB3837?logo=npm&logoColor=white)

## What it is

A catalogue, not a course platform. Every card comes from a provider's own page or an employer's own
feed, and every card links back to the page it came from. A field the record does not carry is left
blank rather than filled in.

| Surface | Who it is for | What it does |
| --- | --- | --- |
| The public catalogue | anyone, no account | courses, internships, jobs and providers, each with search, filters, sort and a page per record |
| The student workspace | a student | saved courses, applications, a roadmap, a CV check against the catalogue's own skill vocabulary |
| The employer workspace | an employer | postings, applicants ranked against the posting, an approval queue in front of the site |
| The provider seat | a course provider | one provider's own page, its coverage and its settings |
| The admin console | an admin | thirteen sections behind seven named permissions |

The figures about the data live in one file, [counts.json](frontend/data/counts.json), and the
catalogue page prints them from it.

## The system, in code

Mermaid source in this file, not an image. It pans sideways where it is wider than the page.

The four layers a request crosses, drawn to read on a phone:

```mermaid
flowchart TB
  who["Who uses it<br/>visitor, student, employer,<br/>provider seat, admin"]
  site["The site<br/>static pages, no build step"]
  api["The API<br/>one Node process, 168 routes"]
  stores["The stores<br/>MySQL 8 and MongoDB 7"]
  who --> site --> api --> stores
```

The same system with every part named:

```mermaid
flowchart LR
  subgraph people["Who uses it"]
    visitor["Visitor<br/>no account"]
    student["Student"]
    employer["Employer"]
    providerSeat["Provider seat"]
    adminSeat["Admin<br/>seven scopes"]
  end

  subgraph site["The site: static files, no build step"]
    pages["24 pages<br/>32 stylesheets<br/>111 ES modules"]
    switch["api-config.js<br/>API when the origin answers,<br/>shipped JSON when it does not"]
  end

  subgraph api["One Node process, one port"]
    app["app.js<br/>20 routers, 168 routes"]
    gates["auth.js<br/>token, role, scope"]
    cv["CV engine<br/>pdf-parse, mammoth"]
    lite["lite routes<br/>the same paths, from JSON"]
    legacy["legacy bridge<br/>five old routers"]
  end

  subgraph stores["Two stores"]
    my[("MySQL 8<br/>50 tables, 2 views<br/>76 migrations")]
    mo[("MongoDB 7<br/>7 collections")]
  end

  subgraph collect["The collectors"]
    reader["page-reader.js<br/>Cheerio, then Playwright"]
    boards["7 ATS boards<br/>Greenhouse, Lever, Ashby,<br/>Workable, SmartRecruiters,<br/>Recruitee, Amazon.jobs"]
    providers["3 provider connectors<br/>MIT Learn, OpenLearn"]
    coursera["Coursera public API<br/>paged, rate limited"]
    registry["database/registry<br/>the harvest's records"]
  end

  seed["npm run seed"]
  export["npm run data:export"]
  shipped["frontend/data<br/>cards, shards, counts"]

  people --> pages
  pages --> switch
  switch -->|"/api/v1"| app
  app --> gates
  app --> cv
  app --> lite
  app --> legacy
  gates --> my
  app --> my
  app --> mo
  lite --> shipped
  pages -->|"no server"| shipped
  reader --> boards
  boards --> registry
  providers --> registry
  coursera --> registry
  registry --> seed
  seed --> my
  seed --> mo
  my --> export
  mo --> export
  export --> shipped
```

## How it works

**The front end.** Static HTML, CSS and ES modules in [frontend/](frontend/): 24 pages, 32 stylesheets
and 111 modules, with no bundler. [api-config.js](frontend/js/api-config.js) calls `/api/v1` when the
origin that served the page answers, and reads `frontend/data` when it does not. Long text travels in
shards, and the details page fetches the one it needs.

**The API.** One Express process in [backend/](backend/) serves the site and answers `/api/v1`: 20
routers, 168 routes. Every refusal carries the same keys, including a `code` and a `fix`; lists page
with `page` and `limit` and answer `totalPages`; bodies stop at 1 MB, a CV upload at 5 MB, and 120
requests a minute from one address is a 429. [backend/lite/](backend/lite/) answers the same paths from
the shipped JSON, which is how the site runs with no database. The contract is
[docs/reference/api/contract.md](docs/reference/api/contract.md).

**MySQL.** MySQL owns the rows more than one page has to agree about: accounts and sessions, the
catalogue, providers, internships and postings, applications, saved items, follows, notifications,
reports, moderation and verification runs. They are joined by foreign keys and written in a
transaction, which is the work a document store would push back into the application. The schema is 67
migrations in [database/sql/](database/sql/), ordered by
[manifest.json](database/sql/manifest.json), the only place the order is written: `schema_migrations`
records the file name, so a renamed migration would run twice. `tables.json` names the folder that owns
each table and view.

**MongoDB.** Eight collections for what is a document: `course_details`, `course_localizations` for the
Arabic catalogue, `message_threads`, `event_log`, `saved_searches`, `taxonomies`, `opportunities` and
`sync_log`. Each is read whole by one id and never joined. The health route probes each store, and the
MongoDB probe carries its own 1.5 second timeout against the readiness probe's five.

**The schema, read back out of the migrations.** [make-erd.py](docs/architecture/tools/make-erd.py)
replays the migrations in manifest order and writes the ERD, following `RENAME TABLE` and repointing
foreign keys, which is why `accounts` appears at all.
[count-schema-objects.py](docs/architecture/tools/count-schema-objects.py) counts what the replay
leaves: 50 tables and 2 views, 52 objects, 53 in a live database with `schema_migrations`. `--check`
fails when the drawing and the migrations disagree. Twelve versions are kept, V0 to V11, each cut at
its boundary commit.

**Collecting the catalogue.** Three provider connectors (MIT Learn, OpenLearn, the OpenLearn dataset)
and seven employer ATS boards, read directly. [page-reader.js](scripts/ingestion/lib/page-reader.js)
tries the served HTML through Cheerio and escalates to Playwright only for a page with no JobPosting and
too little text: on 30 pages the cheap tier matched the browser in 3.2 seconds against 37.9. Two
providers were dropped because their terms forbid collection, and the clause is recorded in
[scripts/ingestion/README.md](scripts/ingestion/README.md).

**The CV and ATS engine.** Deterministic: the same text gives the same score and the same order. PDF
through `pdf-parse`, DOCX through `mammoth`, scored against the catalogue's skill vocabulary and
[database/nosql/ats_keywords.json](database/nosql/ats_keywords.json). One endpoint can call a model,
`POST /api/v1/cv/generate`, and only with a key configured.

**Accounts, roles and permissions.** Four roles. A sign-in returns an opaque bearer token, its hash
stored in `app_sessions` with an expiry and a revocation stamp, and
[auth.js](backend/middleware/auth.js) refuses anything that is not an active account. An admin holds
seven named scopes, and an empty list is refused rather than read as all of them.

**The nightly run.** [daily-catalog-sync.yml](.github/workflows/daily-catalog-sync.yml) fetches, stops
if a count fell below the floor, migrates, seeds both stores, exports the JSON back out, re-checks
images and links, and commits.

## The data that ships

<!-- counts:start -->
More than 33,000 courses, each card linked to the page it came from.

33,102 courses in the catalogue, 5,476 providers in the directory, 306 internships & programs, 2,264 live postings, across 31 track families, with 1,757 rows in the separate Arabic-language catalogue.

[counts.json](frontend/data/counts.json) holds these figures and dates them (`generated`: 2026-12-25). `scripts/ci/verify-data-counts.js` recomputes every one from the file it names, and this paragraph is rendered from that file by `scripts/ci/render-readme-counts.js`, so it cannot drift from it: `tests/readme-counts.test.js` fails when the two disagree.
<!-- counts:end -->

Two limits stated rather than hidden: 1,711 of those rows cannot be re-read by anything in this
repository, and the ceiling in
[unbacked-catalogue-rows.json](database/registry/unbacked-catalogue-rows.json) may only fall; and the
Arabic catalogue is not a translation of the English one, since 1,731 of its rows come from providers
the English catalogue does not carry.

## Run it

### The site in a minute, with no database

Node 18 or newer, and nothing else.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
cd HuntYourTrack
npm install
npm run start:lite
```

Open <http://127.0.0.1:3000>. One process serves the site and the API from the shipped dataset.

Sign in with any of the demo seats. The lite boot creates them in `.data/lite-state.json` and prints
them at start-up, so nothing has to be created by hand:

| Seat | Address | Password |
| --- | --- | --- |
| Student | `student@huntyourtrack.local` | `HuntYourTrack2026!` |
| Employer | `employer@huntyourtrack.local` | `HuntYourTrack2026!` |
| Provider | `provider@huntyourtrack.local` | `HuntYourTrack2026!` |
| Admin | `admin@huntyourtrack.local` | `HuntYourTrack2026!` |

Registering a new account from the sign-in page works as well. `admin@demo.huntyourtrack.local` with
`DemoAdmin2026!` is a different seat: it belongs to the static site with no server behind it, where a
button creates it in that browser, and it answers 401 from a server.

### The full stack, with both databases on this machine

MySQL 8 on port 3306, MongoDB 7 on port 27017, Node 18 or newer.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
cd HuntYourTrack
npm install
cp .env.example .env
```

The file you copied already carries the passwords and the ports, and its two database lines point at
the servers this section asks for, 127.0.0.1:3306 and 127.0.0.1:27017. Two edits are needed.

Add the line that creates the head administrator, the one that takes `ADMIN_PASSWORD`:

```dotenv
SEED_DEMO_ADMIN=true
```

And if the MongoDB you installed runs without access control - the default for a native install -
give `MONGO_URI` its bare form, because the file's URI carries the account the compose container
creates and a server with access control off has no such account:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/huntyourtrack_catalog
```

The Docker section below needs no edit either: compose gives the app container its own database
hosts, and it publishes them on the same ports this file names, so `npm run migrate` and `npm start`
on this machine reach the containers with no change. The one case that needs different values is a
machine that already runs its own MySQL or MongoDB on 3306 or 27017: publish the containers
elsewhere and move `MYSQL_PORT` or `MONGO_URI` with them, as the end of `.env.example` shows.

Then the database and its user, once.

```sql
CREATE DATABASE huntyourtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'hyt_app'@'localhost' IDENTIFIED BY 'change-this-app-password';
CREATE USER 'hyt_app'@'127.0.0.1' IDENTIFIED BY 'change-this-app-password';
GRANT ALL PRIVILEGES ON huntyourtrack.* TO 'hyt_app'@'localhost';
GRANT ALL PRIVILEGES ON huntyourtrack.* TO 'hyt_app'@'127.0.0.1';
```

Two hosts, because a client on a socket arrives as `localhost` and the app arrives over TCP as
`127.0.0.1`. The password is the `MYSQL_PASSWORD` line in the file you copied. `npm run migrate`
connects to this database and does not create it.

```bash
npm run migrate
npm run seed
npm start
```

`npm start` prints the seats it added. The four demo accounts, with the password you sign in with:

| Seat | Address | Password | What it opens |
| --- | --- | --- | --- |
| Student | `student@huntyourtrack.local` | `HuntYourTrack2026!` | the dashboard, saved items, applications, the roadmap |
| Employer | `employer@huntyourtrack.local` | `HuntYourTrack2026!` | the posting board, applicants, the approval queue |
| Provider | `provider@huntyourtrack.local` | `HuntYourTrack2026!` | Coursera's catalogue, bound to that seat |
| Admin | `admin@huntyourtrack.local` | `HuntYourTrack2026!` | the console: approvals, reports, users, the catalogue, the numbers |

The administrator in that table is the demo console seat, and the seed creates it on a laptop without
any edit. The head administrator is a second seat: `youssef.kamal@example.com`, which takes
`ADMIN_PASSWORD` from the file you copied and is created only when `SEED_DEMO_ADMIN=true`. The static
site with no server behind it has a third one, `admin@demo.huntyourtrack.local` with `DemoAdmin2026!`,
created in that browser by a button; it answers 401 from a server, so it is not the seat for this section.

These are the demo dataset's seats and nothing else signs in with them: the seed rewrites the
catalogue, so a demo account is a seat on demo data rather than an account on your own. The password
is in the repository because the deployed demo prints the same credentials in its banner to every
visitor. To use your own, set `DEMO_PASSWORD` in the file you copied before the first seed - a seat
created with the default keeps the hash it was created with.

Full mode waits for both databases. Nothing listening at all is the fresh-clone case: `npm start` waits that window, then serves the shipped dataset and says so in the log and on `/api/v1/health`. A database that answers and then fails - a refused password, a missing schema, a port held by something that is not MySQL - stops the process and names it. If it stops with `something is listening at 127.0.0.1:3306 ... and closed the connection without answering as MySQL`, the port is being answered by something that is not the database, which on a laptop is a proxy or VPN capturing loopback traffic or a Docker port publish with no container behind it: [docs/reference/local-proxy-and-the-database-port.md](docs/reference/local-proxy-and-the-database-port.md) has the port check and the exclusion for both.

### The whole stack in Docker

Docker with the compose plugin, and nothing else installed.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
cd HuntYourTrack
cp .env.example .env
docker compose up -d --build
docker compose ps
```

Open <http://localhost:3000>. The site is on 3000, MySQL on 3306 and MongoDB on 27017, the same
ports `.env.example` names, so `npm run migrate`, `npm start` and the database-backed tests on this
machine reach the containers without an edit.

To run Node on this machine against the containers' databases instead of the app container, copy the
file first - compose reads it to interpolate the database passwords, so it fails before starting
anything without one - then bring up the two databases alone, because a full `docker compose up` also
takes port 3000 and the next `npm start` would collide with it:

```bash
cp .env.example .env
docker compose up -d --wait mysql mongodb
npm ci
npm run migrate
npm run seed
npm start
```

A machine already running its own MySQL or MongoDB on those ports publishes the containers on 3307
and 27018 instead, and sets `MYSQL_PORT` or `MONGO_URI` to match. If you already have a working
clone, keep your own `.env` and your volume passwords and apply the port and URI changes to them
rather than copying the sample over them, and stop the compose app before a host `npm start`.
`docker compose down` keeps the two volumes, and `down -v` deletes them.

## Tests

```bash
npm test           # 302 test files, 11 data checks, then the database suites when MySQL answers
npm run test:lite  # the suite that needs no database
```

The files are listed in [tests/test-list.txt](tests/test-list.txt). The database suites write rows and
use their own two databases, `huntyourtrack_test` and `huntyourtrack_test_catalog`.

The data checks parse the whole catalogue, so they want about a gigabyte of free memory: on a smaller
machine the kernel kills the run (exit 137) before any check can fail, and `npm run test:lite` is the
suite for a box that size. 121 Playwright specs
run at two viewports, and `scripts/ci/verify-pages.js` walks every page in headless Chrome.

## Deploy

One two-stage [Dockerfile](Dockerfile) on `node:20-alpine`, one process serving the site and the API.
[docker-compose.yml](docker-compose.yml) brings up MySQL 8.0.36, MongoDB 7.0.14 and the app. Nine
manifests in [deploy/k8s/](deploy/k8s/). [deploy.yml](.github/workflows/deploy.yml) publishes `frontend/` on its own,
which is the catalogue without an account surface. Nine workflows in total.

## Docs

105 Markdown documents in [docs/](docs/README.md), starting at [docs/README.md](docs/README.md). The
architecture is seven files plus [fourteen versions](docs/architecture/versions/README.md), with every
diagram kept as a PlantUML source beside its SVG, PNG and vector PDF, and a check that compares each
source with what was last rendered. The current whole-system record is
[V13](docs/architecture/versions/v13-2026-12-24-whole-system/README.md).

The design record is [docs/design/](docs/design/README.md): [the whole design by
version](docs/design/ui-ux-by-version.md) with the pictures inside it, [the element inventory per
screen](docs/design/figma-element-inventory.md), and [the version folders](docs/design/versions/README.md)
of the Figma designs drawn before the build and the captures taken from it.

## Licence

No licence file is added: the licence is the owner's decision, and until it is made nothing here grants
a right to reuse the code. Provider logos are the providers' own marks, and the fonts in
[frontend/assets/fonts](frontend/assets/fonts) are third-party.

## Credits

Graduation project, Damanhour University, Faculty of Computers and Information.

- **Mohamed Yasser Elabsy** ([@EngMohamedelabsy](https://github.com/EngMohamedelabsy)), Computer Science: project lead and architect
- **Hager Khaled** ([@hager678](https://github.com/hager678)), Information Systems: student experience and authentication
- **Abdulrahman Masoud** ([@abdulrhman-masoud](https://github.com/abdulrhman-masoud)), Information Technology: employer experience and opportunities
