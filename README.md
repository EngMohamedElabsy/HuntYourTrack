# HuntYourTrack

HuntYourTrack is a careers site for students. It ships a catalogue of courses, internships and jobs,
a student workspace where a student saves courses, records applications, follows companies and
builds a roadmap, and an employer and administrator side where postings are published, approved and
moderated. It runs on MySQL 8 and MongoDB 7, or with no database at all from the data in this repo.

## Before you start

- **Docker path:** Docker Desktop, with `docker compose` (v2).
- **npm path:** Node 18 or newer, MySQL 8 and MongoDB 7 installed locally.
- **Ports:** 3000 for the site, 3307 for MySQL, 27018 for MongoDB. The Docker path publishes the two
  databases on those ports. A local MySQL and MongoDB usually answer on 3306 and 27017, so on the npm
  path set `MYSQL_PORT=3306` and point `MONGO_URI` at 27017 in `.env` if that is where yours answer.
- The first Docker run downloads two database images and builds the app image; later runs are quick.

## Run it with Docker

```bash
git clone https://github.com/EngMohamedElabsy/HuntYourTrack.git
cd HuntYourTrack
cp .env.example .env
docker compose up -d --build
```

That starts MySQL 8, MongoDB 7 and the app. The app container waits for both databases, runs the
migrations, seeds the catalogue on the first boot, and then serves the site and the API from one
process on <http://localhost:3000>.

`docker compose ps` should show three services, the two databases `healthy` and the app `running`.
On the first boot the app may restart once or twice while the databases finish initialising.

The `.env` file goes in the repository root. Four values are required and the shipped
`.env.example` already carries working ones: `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`,
`MONGO_INITDB_ROOT_PASSWORD`, `TOKEN_SECRET`. Change `TOKEN_SECRET` to any string of 16 characters or
more before anyone else can reach the port.

`docker compose down` stops the stack and keeps the database volumes; `docker compose down -v` also
deletes them.

## Run it with npm

```bash
git clone https://github.com/EngMohamedElabsy/HuntYourTrack.git
cd HuntYourTrack
npm install
cp .env.example .env
npm run migrate
npm run seed
npm run start:full
```

`npm run migrate` creates the schema and records each migration in `schema_migrations`; `npm run
seed` loads the catalogue in `frontend/data` into MySQL and MongoDB. `npm run start:full` refuses to
start if either database is missing. The site and the API are served on <http://127.0.0.1:3000>.

Check it with `curl -s http://127.0.0.1:3000/api/v1/health`: `status` is `ok` and both databases
report connected.

The `.env` file is the same one the Docker path uses, with `MYSQL_HOST=127.0.0.1` and your own
database answering. `npm run migrate` connects to `MYSQL_DB` rather than creating it, so the database
and its user come first:

```sql
CREATE DATABASE huntyourtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'hyt_app'@'localhost' IDENTIFIED BY '<the MYSQL_PASSWORD from .env>';
GRANT ALL PRIVILEGES ON huntyourtrack.* TO 'hyt_app'@'localhost';
```

MongoDB needs a URI that matches the server you have. `.env.example` points at a MongoDB that has
the user `hyt` with the password in `MONGO_INITDB_ROOT_PASSWORD`, which is what the Docker path
creates. A local MongoDB installed without authentication has no such user, so set

```
MONGO_URI=mongodb://127.0.0.1:27017/huntyourtrack_catalog
```

in `.env` and leave `MONGO_DB_NAME` as it is. If your MongoDB does require authentication, put its
own credentials in `MONGO_URI` instead. Either way, `curl -s http://127.0.0.1:3000/api/v1/health`
answers `"status":"degraded"` with `"mongo":false` when the URI is wrong, and the seed fails on
authentication while the site still serves the catalogue.

## Run it with no database

`npm start` with no database answering serves the same site from the JSON in `frontend/data`, and the
API answers from the same files. Writes go to `.data/lite-state.json` on that machine: saved items,
applications, follows, roadmaps, postings and support messages are kept there and follow that folder,
not the account. Nothing is shared between machines, and there is no MySQL or MongoDB behind it.

The site on GitHub Pages is a third thing: pages only, no process, so a posting published there is
kept in that one browser and an administrator has to be created in it first.

## Accounts

The seed creates these accounts with the password in `DEMO_PASSWORD`, which ships as
`HuntYourTrack2026!`:

| Account | Role | What it can do |
| --- | --- | --- |
| `student@huntyourtrack.local` | student | browse, save, apply, follow, roadmap, support |
| `employer@huntyourtrack.local` | employer | publish a posting, watch it through approval, read applicants |
| `provider@huntyourtrack.local` | provider | read one provider's page and its courses |

An administrator is not seeded by default. The database seed creates one only with
`SEED_DEMO_ADMIN=true` and an `ADMIN_PASSWORD` of at least 8 characters, so a real installation never
carries an account whose password is published here. Lite mode does create one, at
`admin@huntyourtrack.local` with the demo password.

## What the catalogue holds

The site ships `frontend/data`: 10,063 courses, 5,346 providers and 2,500 live postings, with the
totals the pages print in `frontend/data/counts.json` and the posting dates in
`frontend/data/jobs-live.json`. Those two files are where the numbers on the pages come from.

## Where to go next

- [docs/run-locally.md](docs/run-locally.md): pointing a page at an API, the static host, and the
  limits of each.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): deploying the stack.
- [docs/persistence.md](docs/persistence.md): where writes land in each mode.
- [docs/README.md](docs/README.md): the rest of the documentation index.
- [docs/project/project-log.md](docs/project/project-log.md): what was built, in order, and why.
