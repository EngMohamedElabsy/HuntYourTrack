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
![Git](https://img.shields.io/badge/Git-history-F05032?logo=git&logoColor=white)

**Written down**

![PlantUML](https://img.shields.io/badge/PlantUML-architecture-2E7D32?style=flat)
![Markdown](https://img.shields.io/badge/Markdown-96%20documents-000000?logo=markdown&logoColor=white)
![npm](https://img.shields.io/badge/npm-scripts-CB3837?logo=npm&logoColor=white)

## What it is

A catalogue, not a course platform. Every card comes from a provider's own page or an employer's own
feed, and every card links back to the page it came from. Nothing on a card is invented: a field the
record does not carry is left blank rather than filled in.

Five surfaces sit on the same data:

| Surface | Who it is for | What it does |
| --- | --- | --- |
| The public catalogue | anyone, no account | courses, internships, jobs and providers, each with search, filters, sort and a page per record |
| The student workspace | a student | saved courses, applications, a roadmap drawn from real courses, a CV check against the catalogue's own skill vocabulary, achievements |
| The employer workspace | an employer | postings, applicants ranked against the posting, and an approval queue in front of the site |
| The provider seat | a course provider | one provider's own page, its catalogue coverage and its settings |
| The admin console | an admin | thirteen sections behind seven named permissions, plus the totals this page quotes |

The figures about the data live in one file, [counts.json](frontend/data/counts.json), and the
catalogue page prints them from it. That file is written by the export from the database and checked
before every deploy, so a number on the site and a number in the data cannot drift apart quietly.

## The system, in code

The drawing below is Mermaid source in this file, not an image. GitHub renders it, and it pans
sideways where it is wider than the page.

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
    my[("MySQL 8<br/>49 tables, 2 views<br/>67 migrations")]
    mo[("MongoDB 7<br/>8 collections")]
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

Three shapes of the same product come out of this. The site on its own reads the shipped JSON and
needs no server. One process serves the site and answers the API from the shipped JSON when no
database answers, which is the demo. One process with MySQL and MongoDB behind it is the product.

## How it works

### The front end

Static HTML, CSS and ES modules in [frontend/](frontend/): 24 pages, 32 stylesheets and 111 modules,
with no bundler and no compile step. What is in the folder is what the browser gets.

A page decides where its data comes from in [api-config.js](frontend/js/api-config.js): it calls
`/api/v1` when the origin that served it answers a ping, or when a base is set in storage, and
otherwise it reads `frontend/data`. [api-data.js](frontend/js/api-data.js) sits in front of `fetch`
and answers a request for one of those files from the API when there is one, in the shape the page
already expects, so a page never carries two code paths.

Large text does not travel with the cards. A course description lives in a shard under
`frontend/data/descriptions/` and a job description in one under `frontend/data/job-descriptions/`,
both chosen from the record's own stable key, and the details page fetches the one shard it needs.

### The API

One Express process in [backend/](backend/) serves the site and answers `/api/v1` on the same port.
[app.js](backend/app.js) builds the app: CORS, compression, a request log, the static files, twenty
routers, the site's own 404 page and one error handler.

The contract is written down in [docs/reference/api/contract.md](docs/reference/api/contract.md), and
three of its rules shape every endpoint:

- **One refusal shape.** Every failure from every layer carries the same keys, including a `code` and
  a `fix` that says what to do about it, so a client handles an unknown route and a missing row the
  same way.
- **Paging that says what it is.** `?page=` and `?limit=` on the lists that paginate, an answer that
  carries `total` and `totalPages`, and a refusal rather than a silent full answer on the lists that
  do not.
- **Limits at the door.** JSON bodies stop at 1 MB, a CV upload at 5 MB, one file per request, and
  more than 120 requests a minute from one address is a 429 with the seconds to wait.

Two more layers answer the same paths. [backend/lite/](backend/lite/) answers them from the shipped
JSON, which is how the site runs with no database. [legacy.bridge.js](backend/routes/legacy.bridge.js)
passes anything the current routers do not answer to five first-generation routers. The repository's
own audit says where the three diverge, and a new endpoint has to be added in more than one of them.

### MySQL

MySQL is where the product keeps the things that are relational and that more than one page has to
agree about: accounts and sessions, the catalogue, providers and their connectors, internships and
employer postings, applications, saved items, follows, notifications, reports, the moderation queue
and the verification runs. The reason is not habit. An application points at one posting and one
student, an admin scope belongs to one account, and a saved item is a row that has to stop existing
when the course it names does. Those are foreign keys and a transaction, and a document store makes
each of them a job for the application.

Two views sit beside the tables for the readers that predate the current account table, and
`database/sql/tables.json` names which of the five role folders owns each table and view. Ownership
follows the role that reads and writes the row, not the file that happened to create it.

The schema is built by 67 migrations in [database/sql/](database/sql/), and the order they run in is
written down in one place, [manifest.json](database/sql/manifest.json). The runner reads that list top
to bottom and nothing sorts a file name, because `schema_migrations` records the file name: a renamed
migration would look new to a database that had already run it and would be applied a second time
against live data. A new migration goes at the end of the list, in the folder that owns it.

The connection is a pool from `mysql2`, opened once per process. The migration step connects to the
database the environment names and does not create it, which is the one setup step a local install
has to do by hand; the container stack creates it on first boot.

### MongoDB

MongoDB keeps what is a document rather than a row: `course_details` for a course's long text,
`course_localizations` for the Arabic catalogue, whose key keeps the spelling it was created with,
`message_threads` for a thread with its messages, `event_log`, `saved_searches`, `taxonomies`,
`opportunities` and `sync_log`. A course detail document is read whole, by one id, and never joined,
which is the shape a document store is for.

The health route probes each store and reports how long the probe took. The MongoDB probe opens its
own client with a 1.5 second selection timeout instead of borrowing the application client's five
seconds, because the Kubernetes readiness probe is set to five: with the driver default the pod
flapped at exactly that boundary instead of settling on "not ready".

### The schema, read back out of the migrations

The database model is not maintained by hand. [make-erd.py](docs/architecture/tools/make-erd.py)
replays the migrations in manifest order and writes the ERD: one entity per table with its columns,
its primary key, its foreign keys and one relation per foreign key. It follows `RENAME TABLE` and
repoints the keys that named the old name, which is why `accounts` appears at all: `016_accounts.sql`
creates it by renaming `app_users`, and a replay that watched only `CREATE TABLE` drew seventeen
foreign keys against the view that took the old name.

Two more tools apply the same rule.
[count-schema-objects.py](docs/architecture/tools/count-schema-objects.py) says what the replay
leaves, and [HOW-TO-COUNT-THE-SCHEMA.md](docs/architecture/HOW-TO-COUNT-THE-SCHEMA.md) records the
answer and the four different counts that used to sit in four documents: 67 migrations, 49 tables and
2 views, which is 51 objects, and 52 in a live database once the migrator's own `schema_migrations`
is counted. `make-erd.py --check` fails when the drawing and the migrations disagree, and the
eight domain ERDs in [docs/architecture/mermaid/](docs/architecture/mermaid/) are cut from the same
drawing and checked against it.

Twelve versions of the schema are kept, V0 to V11, each cut by replaying the migrations at that
version's boundary commit rather than by reading the documents of the day:
[versions/](docs/architecture/versions/) walks the database from a sketch in October to what it is
now.

### Collecting the catalogue

The catalogue is collected, not typed. Two families of collector live in
[scripts/ingestion/](scripts/ingestion/):

- **Provider connectors**, one module per provider, each answering the same four verbs: what it can
  produce, what it will read, one result per key, and one catalogue row per recorded response. Three
  ship today (MIT Learn, OpenLearn, the OpenLearn dataset), and a fourth is a file plus one line in
  the index, never a change to the orchestrator.
- **Employer feeds**, seven applicant tracking systems read directly: Greenhouse, Lever, Ashby,
  Workable, SmartRecruiters, Recruitee and Amazon.jobs. Each publishes a posting in a different
  place, and the row keeps every block the board publishes in the order it publishes them.

Pages that are not an API are read as documents. [page-reader.js](scripts/ingestion/lib/page-reader.js)
tries the served HTML through Cheerio first and escalates to a real browser through Playwright only
for a page that comes back with no schema.org JobPosting and too little text to be a posting. On 30
live posting pages across 9 hosts the cheap tier produced the same 18 records as the browser tier in
3.2 seconds against 37.9, and the browser was needed on 2 of them. A refusal is not a page that needs
a browser: a 401, 403, 429, 451 or 503 stops where it arrived, because a browser does not undo a rate
limit.

What a collector may take is part of the collector. Two providers were dropped because their terms
forbid it, and the reason and the clause are recorded beside the ones that were kept in
[scripts/ingestion/README.md](scripts/ingestion/README.md). A free claim names the page that says the
course is free, and a test fails when a row carries one without it.

Everything a run learns is written down before it is published: `database/registry/` holds the
harvest's own records, `database/registry/ingestion-state/` holds the ETag per URL so a page that has
not changed costs no bytes, and `database/registry/data-floor.json` holds the counts a green run
raises and only a person lowers.

### The CV and ATS engine

A student uploads a CV and gets a score, the skills the catalogue recognises in it, the skills it does
not find, and the postings that fit. The engine in [backend/cv/](backend/cv/) is deterministic: the
same text produces the same profile, the same score and the same order every time, which is what
makes the answer explainable to the person who uploaded the file. Text comes out of a PDF with
`pdf-parse` and out of a DOCX with `mammoth`, and the score is computed against the catalogue's own
skill vocabulary plus a curated ATS lexicon in
[database/nosql/ats_keywords.json](database/nosql/ats_keywords.json).

One endpoint in the whole product can call a model, `POST /api/v1/cv/generate`, and only when a key
is configured. Nothing in the nightly pipeline calls one.

### Accounts, roles and permissions

Four roles: student, employer, admin and provider. A sign-in returns an opaque bearer token, the
server stores its hash in `app_sessions` with an expiry and a revocation stamp, and
[auth.js](backend/middleware/auth.js) resolves every request from that row: the token must match,
must not be revoked or expired, and the account must be exactly `active`. An unreadable status is
refused rather than assumed.

An admin holds seven named scopes, and the console hides every section an account does not hold. An
admin with no scopes holds no permissions: the empty list is refused, never read as "all of them".
The API is the only real gate, and every account route reads the user id from the token rather than
from the body or the query.

### The nightly run

[daily-catalog-sync.yml](.github/workflows/daily-catalog-sync.yml) fetches, then stops if a count
fell below the floor, then builds the schema, seeds both stores from what the fetch wrote, exports
the shipped JSON back out of the database, re-checks every card image and every link, and commits.
The order matters: the seed reads the data files, and the export writes them, so the database is a
copy of the registry as of the commit that seeded it rather than a neutral party. That is why the run
copies the fetched tree aside first and compares rows by identity on both sides before it ships.

## The data that ships

The shipped dataset is 10,121 courses, 5,365 providers, 318 internships and 2,480 live postings, in
31 track families, with 1,757 rows in the Arabic catalogue. Those figures are read from
[counts.json](frontend/data/counts.json), whose `generated` field dates them, and
`scripts/ci/verify-data-counts.js` recomputes every one of them from the file it names.

Some things this project says about its own data that most project pages leave out:

- 1,711 of those 10,121 rows cannot be re-read by anything in this repository. They stay, the number
  stays visible, and the ceiling in
  [unbacked-catalogue-rows.json](database/registry/unbacked-catalogue-rows.json) may only fall.
- The Arabic catalogue is not a translation of the English one: 1,731 of its rows come from providers
  the English catalogue does not carry at all.
- A posting's salary is only a salary when the text carries a pay period or a salary word beside the
  figure. The rule was added after a funding round and a revenue figure shipped under "Salary", and
  the rows already published were cleaned with it.

## Run it

### The site in a minute, with no database

Needs Node 18 or newer, and nothing else.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
cd HuntYourTrack
npm install
npm run start:lite
```

Open <http://127.0.0.1:3000>. One process serves the site and the API from the shipped dataset, and
what you publish there stays in a file on this machine. No MySQL, no MongoDB, no Docker.

### The full stack, with both databases on this machine

Needs MySQL 8 on port 3306 and MongoDB 7 on port 27017, and Node 18 or newer.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
cd HuntYourTrack
npm install
cp .env.example .env
```

The file you copied already carries the passwords, the ports and the administrator seat. Two of its
lines are written for the container stack and have to change, and a third has to be added:

```dotenv
MYSQL_PORT=3306
MONGO_URI=mongodb://127.0.0.1:27017/huntyourtrack_catalog
SEED_DEMO_ADMIN=true
```

The last line is what creates the administrator account, and its password is the one the file already
sets for the administrator. Then create the database and its user, once:

```sql
CREATE DATABASE huntyourtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'hyt_app'@'localhost' IDENTIFIED BY 'change-this-app-password';
CREATE USER 'hyt_app'@'127.0.0.1' IDENTIFIED BY 'change-this-app-password';
GRANT ALL PRIVILEGES ON huntyourtrack.* TO 'hyt_app'@'localhost';
GRANT ALL PRIVILEGES ON huntyourtrack.* TO 'hyt_app'@'127.0.0.1';
```

Two hosts, because a client on a socket arrives as `localhost` and the app arrives over TCP as
`127.0.0.1`. The password is the `MYSQL_PASSWORD` line in the file you copied. Then the tables, the
first rows, and the server:

```bash
npm run migrate
npm run seed
npm start
```

Full mode waits for both databases and stops naming the missing one, instead of quietly serving the
shipped dataset. A MongoDB that wants a username carries it in the URI.

### The whole stack in Docker

Needs Docker with the compose plugin. Nothing else has to be installed.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
cd HuntYourTrack
cp .env.example .env
docker compose up -d --build
docker compose ps
```

Open <http://localhost:3000>. The app waits for both databases, migrates, seeds on first boot, then
serves. The first boot may restart it once or twice while the databases come up, and the copied file
needs no edits.

The stack publishes the site on 3000, MySQL on 3307 and MongoDB on 27018, so databases already using
3306 and 27017 keep them. `docker compose down` keeps the two data volumes; `docker compose down -v`
deletes them. Variables, ports and the deployment shapes are in
[docs/reference/DEPLOYMENT.md](docs/reference/DEPLOYMENT.md).

## Tests

```bash
npm test           # 249 test files, then 13 data checks, then the database suites when MySQL answers
npm run test:lite  # the suite that needs no database
```

The 249 files are listed in [tests/test-list.txt](tests/test-list.txt), one path per line, and a test
file on disk that is missing from that list fails the run rather than sitting there never running.
The data checks come next: the counts against the files they name, the floor a harvest may not fall
below, the shards, the duplicate rows, the unbacked rows, the registry ids. The database suites write
rows, so they refuse the demo's database names and use their own two, `huntyourtrack_test` and
`huntyourtrack_test_catalog`.

90 Playwright specs drive a real browser over the pages at two viewports, and
`scripts/ci/verify-pages.js` walks every page the repository ships in headless Chrome and fails on a
broken same-origin image, a 4xx for a script or stylesheet, a console error, an uncaught exception,
or a page that renders empty where its landmark should be.

## Deploy

One image. The [Dockerfile](Dockerfile) is a two-stage build on `node:20-alpine` that installs
production dependencies only, and one process in it serves the site and the API. There is no second
Dockerfile to pick wrongly and no nginx in front.

- **The full stack:** [docker-compose.yml](docker-compose.yml) brings up MySQL 8.0.36, MongoDB 7.0.14
  and the app, waits for both stores to report healthy, migrates and seeds.
- **Kubernetes:** nine manifests in [k8s/](k8s/), including the migration job and the ingestion
  CronJob, with the readiness probe tied to the health route.
- **The static site:** [deploy.yml](.github/workflows/deploy.yml) publishes `frontend/` on its own,
  which is the catalogue without any account surface, because that copy has no API behind it.

Seven workflows run in total: the pipeline and its suites, the full stack smoke, page verification,
the deploy, the nightly catalogue sync, and two reporting jobs.

## Docs

96 Markdown documents in [docs/](docs/README.md), with no docs build. Start at
[docs/README.md](docs/README.md), which names each folder and where to start in it.

The architecture is written in seven files, one per system, with every diagram kept as a PlantUML
source beside its SVG, PNG and vector PDF. This compares each source with the record of what was last
rendered, so it needs no toolchain:

```bash
bash docs/architecture/tools/render-diagrams.sh --check
```

## Licence

No licence file is added: the licence is the owner's decision, and until it is made nothing here
grants a right to reuse the code.

A card is facts plus a link to the page it came from, provider logos are the providers' own marks,
and the fonts in [frontend/assets/fonts](frontend/assets/fonts) are third-party.

## Credits

Graduation project, Damanhour University, Faculty of Computers and Information.

- **Mohamed Yasser Elabsy** ([@EngMohamedelabsy](https://github.com/EngMohamedelabsy)), Computer Science: project lead and architect
- **Hager Khaled** ([@hager678](https://github.com/hager678)), Information Systems: student experience and authentication
- **Abdulrahman Masoud** ([@abdulrhman-masoud](https://github.com/abdulrhman-masoud)), Information Technology: employer experience and opportunities
