# HuntYourTrack

Real courses, internships and job postings for students in Egypt and the wider region.

[![Frontend CI](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml/badge.svg)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml)
[![Full stack smoke](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/stack-smoke.yml/badge.svg?branch=main)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/stack-smoke.yml)
[![Deploy to GitHub Pages](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/deploy.yml)

[![Node.js 20](https://img.shields.io/badge/Node.js-20-339933?style=flat&logo=nodedotjs&logoColor=white)](package.json)
[![Express 4](https://img.shields.io/badge/Express-4-000000?style=flat&logo=express&logoColor=white)](https://expressjs.com/)
[![MySQL 8.0](https://img.shields.io/badge/MySQL-8.0-4479A1?style=flat&logo=mysql&logoColor=white)](https://dev.mysql.com/doc/)
[![MongoDB 7.0](https://img.shields.io/badge/MongoDB-7.0-47A248?style=flat&logo=mongodb&logoColor=white)](https://www.mongodb.com/docs/)
[![Docker](https://img.shields.io/badge/Docker-compose-2496ED?style=flat&logo=docker&logoColor=white)](docker-compose.yml)
[![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-workflows-2088FF?style=flat&logo=githubactions&logoColor=white)](.github/workflows/)
[![Playwright](https://img.shields.io/badge/Playwright-E2E%20specs-2EAD33?style=flat)](tests/)
[![JavaScript](https://img.shields.io/badge/JavaScript-ES%20modules-F7DF1E?style=flat&logo=javascript&logoColor=black)](frontend/js/)
[![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat&logo=html5&logoColor=white)](frontend/)
[![CSS](https://img.shields.io/badge/CSS-stylesheets-1572B6?style=flat&logo=css&logoColor=white)](frontend/css/)
[![JSON](https://img.shields.io/badge/JSON-shipped%20data-292929?style=flat&logo=json&logoColor=white)](frontend/data/)
[![Mermaid](https://img.shields.io/badge/Mermaid-diagrams-FF3670?style=flat&logo=mermaid&logoColor=white)](docs/architecture/mermaid/)
[![PlantUML](https://img.shields.io/badge/PlantUML-architecture%20diagrams-2E7D32?style=flat)](docs/architecture/)

<img src="docs/architecture/readme-pieces.svg" alt="The five pieces: the pages, the API, MySQL, MongoDB and the nightly run that fills them and writes the export the pages fall back to. The pages read the API, or the shipped export when no server answers." width="360">

The same drawing as a picture, so a copy of this file that is not rendered on GitHub still carries it.
It is committed at `docs/architecture/readme-pieces.svg` and needs no build step to read. The source
form below is the same five pieces for the GitHub view.

```mermaid
flowchart LR
    site["Static front end<br/>HTML, CSS, ES modules"]
    api["API<br/>Node and Express<br/>/api/v1"]
    mysql[("MySQL")]
    mongo[("MongoDB")]
    data["Shipped dataset<br/>frontend/data"]
    sync["Catalog sync<br/>GitHub Actions"]
    collectors["Collectors<br/>provider catalogues,<br/>employer feeds"]

    site -->|"fetch /api/v1"| api
    site -->|"or reads"| data
    api --> mysql
    api --> mongo
    api -->|"no database"| data
    sync --> collectors
    collectors -->|"writes"| data
```

## What it is

A catalogue, not a course platform. Every card comes from a provider's own page or an employer's own
feed and links back to the page it came from.

A track is a short ordered list of those courses, in the order to take them, that leads to a job
somebody is actually hiring for.

A field the record does not carry is left blank rather than filled in. Figures about the data are not
repeated here: `frontend/data/counts.json` is the one statement of them, and the catalogue page prints
them from that file.

## How the pieces fit

1. **The front end** is static HTML, CSS and ES modules in `frontend/`, with no build step. It asks
   `/api/v1` on the origin that served it, and reads the shipped JSON when no API answers.
2. **The API** is one Node and Express process in `backend/` that serves the site and answers `/api/v1`.
3. **The stores** are MySQL and MongoDB behind one set of row shapes. The shipped JSON in `frontend/data`
   is the third layer, and it is what runs when neither database answers.
4. **The collectors** read provider catalogues and employer feeds, normalise and check the rows, and
   write `frontend/data`.
5. **The catalog sync workflow** runs them on demand and commits what they wrote:
   `.github/workflows/daily-catalog-sync.yml`.

## Run it

### Locally, nothing but Node

Node 18 or newer. No MySQL, no MongoDB, no Docker.

1. `git clone https://github.com/EngMohamedElabsy/HuntYourTrack.git`
2. `cd HuntYourTrack`
3. `npm install`
4. `npm start`

Open <http://127.0.0.1:3000>. One process serves the site and the API, and with no database answering it
serves the dataset in `frontend/data`. The demo seats are listed in
[docs/reference/run-locally.md#the-demo-seats](docs/reference/run-locally.md#the-demo-seats).

### With Docker

The full stack: the app, MySQL and MongoDB, in containers.

1. `cp .env.example .env`
2. `docker compose up -d --build`
3. `docker compose ps`

Open <http://localhost:3000>. The app waits for both databases, migrates, seeds on first boot, then
serves. The first boot may restart it once or twice while the databases initialise. `docker compose down`
keeps the two data volumes; `down -v` deletes them. Variables and the deployment shapes are in
[docs/reference/DEPLOYMENT.md](docs/reference/DEPLOYMENT.md).

### When Docker is not available

MySQL 8 and MongoDB 7 installed on your machine, on `127.0.0.1:3306` and `127.0.0.1:27017`.

1. `npm install`
2. `cp .env.example .env`, then set `MYSQL_PORT=3306` and
   `MONGO_URI=mongodb://127.0.0.1:27017/huntyourtrack_catalog`
3. `npm run migrate`
4. `npm run seed`
5. `npm run start:full`

`npm run migrate` connects to the database named in `MYSQL_DB` rather than creating it, so create the
database and the user first:

```sql
CREATE DATABASE huntyourtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'hyt_app'@'localhost' IDENTIFIED BY '<the MYSQL_PASSWORD from .env>';
GRANT ALL PRIVILEGES ON huntyourtrack.* TO 'hyt_app'@'localhost';
```

A MongoDB that does require authentication needs its own credentials in `MONGO_URI`. `start:full` fails
loudly when either database is missing, and `/api/v1/health` answers `"mongo":false` when the URI is
wrong.

## Tests

```bash
npm test          # the API suites and the data checks, then the database suites when MySQL answers
npm run test:lite # the suite that needs no database
```

The database suites write rows, so they refuse the demo's database names and use their own:
`huntyourtrack_test` and `huntyourtrack_test_catalog`.

## Docs

The documents are Markdown in [`docs/`](docs/README.md), with no docs build. Start at
[docs/README.md](docs/README.md): it names the architecture, design, product, project and reference
folders and where to start in each.

The architecture diagrams are rendered from their PlantUML sources. The check compares each source with
the record of what was last rendered, so it needs no toolchain:

```bash
bash docs/architecture/tools/render-diagrams.sh --check
```

## The stack

Node 20 and Express 4 serve the site and `/api/v1` from one process. MySQL 8 and MongoDB 7 hold the
accounts and the catalogue rows, and the shipped JSON files stand in for both when no database answers.
The front end is static HTML, CSS and ES modules, with no build step. Tests are `node:test` suites and
Playwright specs on Chromium.

## Licence

No licence file is added: the licence is the owner's decision, and until it is made nothing here grants a
right to reuse the code. A card is facts plus a link to the page it came from, provider logos are the
providers' own marks, and the fonts in `frontend/assets/fonts/` are third-party and carry their own
licences.

## Credits

Graduation project, Damanhour University, Faculty of Computers and Information.

- **Mohamed Yasser Elabsy** ([@EngMohamedElabsy](https://github.com/EngMohamedElabsy)), Computer Science:
  project lead and architect
- **Hager Khaled** ([@hager678](https://github.com/hager678)), Information Systems: student experience and
  authentication
- **Abdulrahman Masoud** ([@abdulrhman-masoud](https://github.com/abdulrhman-masoud)), Information
  Technology: employer experience and opportunities
