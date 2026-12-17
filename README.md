# HuntYourTrack

Real courses, internships and job postings for students in Egypt and the wider region.

[![Frontend CI](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/ci.yml/badge.svg)](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/ci.yml)
[![Full stack smoke](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/stack-smoke.yml/badge.svg?branch=main)](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/stack-smoke.yml)
[![Deploy to GitHub Pages](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/workflows/deploy.yml)

![The five pieces and the wires between them: the pages, the API, MySQL, MongoDB, and the nightly run that fills both stores and writes the export the pages fall back to.](docs/architecture/readme-pieces.svg)

The picture is [one committed image](docs/architecture/readme-pieces.svg), not code that has to be drawn, so it opens in any browser.

If you saved this Markdown file on its own, the picture is the one thing that did not come with it. The image sits beside it in the repository.

## What it is

A catalogue, not a course platform. Every card comes from a provider's own page or an employer's feed.

A track is a short ordered list of those courses, in the order to take them, that leads to a job somebody is actually hiring for.

A field the record does not carry is left blank rather than filled in. The figures about the data live in one file, [counts.json](frontend/data/counts.json), and the catalogue page prints them from it.

## How the pieces fit

Five pieces. The site runs on the first two alone.

1. **The front end** is static HTML, CSS and ES modules in [frontend/](frontend/), with no build step. It asks the API on the origin that served it.
2. **The API** is one Node and Express process in [backend/](backend/) that serves the site and answers the API.
3. **The stores** are MySQL 8 and MongoDB 7. The JSON in [frontend/data](frontend/data) is the third layer, and it answers when no API does.
4. **The collectors** read provider catalogues and employer feeds, and check the rows they bring back.
5. **The sync workflow** runs them nightly and on demand, seeds the database from what they wrote, exports the JSON the pages read, and commits it: [daily-catalog-sync.yml](.github/workflows/daily-catalog-sync.yml).

## Run it

### The site in a minute, with no database

Needs Node 18 or newer, and nothing else.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
cd HuntYourTrack
npm install
npm run start:lite
```

Open <http://127.0.0.1:3000>. One process serves the site and the API from the shipped dataset.

What you publish there stays in a file on this machine. No MySQL, no MongoDB, no Docker.

### The full stack, with both databases on this machine

Needs MySQL 8 on port 3306 and MongoDB 7 on port 27017, and Node 18 or newer.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
cd HuntYourTrack
npm install
cp .env.example .env
```

The file you copied already carries the passwords, the ports and the administrator seat. Two of its lines are written for the container stack and have to change, and a third has to be added:

```dotenv
MYSQL_PORT=3306
MONGO_URI=mongodb://127.0.0.1:27017/huntyourtrack_catalog
SEED_DEMO_ADMIN=true
```

The last line is what creates the administrator account. Its password is the one the file already sets for the administrator.

Then create the database and its user, once:

```bash
mysql -u root -p
```

```sql
CREATE DATABASE huntyourtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'hyt_app'@'localhost' IDENTIFIED BY 'change-this-app-password';
CREATE USER 'hyt_app'@'127.0.0.1' IDENTIFIED BY 'change-this-app-password';
GRANT ALL PRIVILEGES ON huntyourtrack.* TO 'hyt_app'@'localhost';
GRANT ALL PRIVILEGES ON huntyourtrack.* TO 'hyt_app'@'127.0.0.1';
```

Two hosts, because a client on a socket arrives as `localhost` and the app arrives over TCP as `127.0.0.1`. The password is the `MYSQL_PASSWORD` line in the file you copied.

Then the tables, the first rows, and the server:

```bash
npm run migrate
npm run seed
npm start
```

Open <http://127.0.0.1:3000>. The migration step connects to the database named in the file and does not create it, which is why the SQL comes first.

Full mode waits for both databases, and stops naming the missing one instead of serving the shipped dataset.

A MongoDB that wants a username carries it in the URI. The health route reports MongoDB as disconnected when that URI is wrong.

### The whole stack in Docker

Needs Docker with the compose plugin. Nothing else has to be installed.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
cd HuntYourTrack
cp .env.example .env
docker compose up -d --build
docker compose ps
```

Open <http://localhost:3000>. The app waits for both databases, migrates, seeds on first boot, then serves.

The first boot may restart it once or twice while the databases come up. The copied file needs no edits.

The stack publishes the site on 3000, MySQL on 3307 and MongoDB on 27018, so databases already using 3306 and 27017 keep them.

To stop the stack and keep the data:

```bash
docker compose down
```

To stop it and delete the two database volumes as well:

```bash
docker compose down -v
```

Variables, ports and the deployment shapes are in [DEPLOYMENT.md](docs/reference/DEPLOYMENT.md).

## Tests

```bash
npm test           # the API suites and the data checks, then the database suites when MySQL answers
npm run test:lite  # the suite that needs no database
```

The database suites write rows, so they refuse the demo's database names and use their own two, `huntyourtrack_test` and `huntyourtrack_test_catalog`.

## Docs

The documents are Markdown in [docs/](docs/README.md), with no docs build. Start at [docs/README.md](docs/README.md), which names each folder and where to start in it.

The architecture diagrams are rendered from their PlantUML sources. This compares each source with the record of what was last rendered, so it needs no toolchain:

```bash
bash docs/architecture/tools/render-diagrams.sh --check
```

## Licence

No licence file is added: the licence is the owner's decision, and until it is made nothing here grants a right to reuse the code.

A card is facts plus a link to the page it came from, provider logos are the providers' own marks, and the fonts in [frontend/assets/fonts](frontend/assets/fonts) are third-party.

## Credits

Graduation project, Damanhour University, Faculty of Computers and Information.

- **Mohamed Yasser Elabsy** ([@EngMohamedelabsy](https://github.com/EngMohamedelabsy)), Computer Science: project lead and architect
- **Hager Khaled** ([@hager678](https://github.com/hager678)), Information Systems: student experience and authentication
- **Abdulrahman Masoud** ([@abdulrhman-masoud](https://github.com/abdulrhman-masoud)), Information Technology: employer experience and opportunities
