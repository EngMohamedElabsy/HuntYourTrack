# HuntYourTrack

[![Frontend CI](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml/badge.svg)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml)
[![Full stack smoke](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/stack-smoke.yml/badge.svg?branch=main)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/stack-smoke.yml)

A catalogue of real courses, internships and job postings for students in Egypt and the wider region.
Every card comes from a provider's own page or an employer's own feed and links back to the page it came
from, and a field the record does not carry is left blank rather than filled in. A track is a short
ordered list of those courses, in the order to take them, that leads to a job somebody is actually
hiring for.

Figures about the data are not repeated here: `frontend/data/counts.json` is the one statement of
them, and the catalogue page prints them from that file.

## Run it

Node 18 or newer, and nothing else: no MySQL, no MongoDB, no Docker.

1. `git clone https://github.com/EngMohamedElabsy/HuntYourTrack.git`
2. `cd HuntYourTrack`
3. `npm install`
4. `npm start`

Open <http://127.0.0.1:3000>. One process serves the site and the API, and with no database answering it
serves the dataset that ships in `frontend/data`.

The demo seats are created on first run, all with the password `HuntYourTrack2026!`:

| Account | What it is |
| --- | --- |
| `student@huntyourtrack.local` | a demo student |
| `employer@huntyourtrack.local` | a demo employer |
| `provider@huntyourtrack.local` | a demo provider seat |
| `youssef.kamal@example.com` | the demo administrator, the one every other admin seat answers to |
| `admin@huntyourtrack.local` | a student seat, not an administrator |

The full stack, the app with MySQL and MongoDB in containers, is in
[docs/reference/DEPLOYMENT.md](docs/reference/DEPLOYMENT.md). `npm test` runs the suites, and skips the
database ones when no database answers.

## The stack

Node 20 and Express 4 serve the site and `/api/v1` from one process. MySQL 8 and MongoDB 7 hold the
accounts and the catalogue rows, and the shipped JSON files stand in for both when no database answers.
The front end is static HTML, CSS and ES modules, with no build step.

## Docs

The documents are Markdown in [`docs/`](docs/README.md). There is no docs build and no docs server: read
them on GitHub, or open the folder from a clone. [docs/README.md](docs/README.md) is the way in, and it
names the architecture, design, product, project and reference folders with where to start in each.

The architecture diagrams are rendered from their PlantUML sources. The check compares each source with
the record of what was last rendered, so it needs no toolchain:

```bash
bash docs/architecture/tools/render-diagrams.sh --check
```

## Licence and attribution

No licence file is added: the licence is the owner's decision, and until it is made nothing here grants a
right to reuse the code. A card is facts plus a link to the page they came from, provider logos are the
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
