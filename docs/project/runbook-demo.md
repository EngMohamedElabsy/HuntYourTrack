# Cold start at 8:55 - the local stack, in order

Written for the person running the 9:00 demo. Every command is copy-paste, every expected output is
quoted, and each failure has one fix. Nothing here reseeds or restarts anything you did not start
unless a line says so.

Two ways to run it. Pick one **before** 8:55 and stay with it.

- **A. Docker Compose (recommended).** MySQL 8.0.36, MongoDB 7.0.14 and the app in three containers.
  Needs Docker Desktop running. First build is the slow part (about 3-6 minutes on a laptop);
  every start after that is about 20 seconds.
- **B. No Docker.** MySQL and MongoDB installed on the machine, the app run by node. This is the
  path `docs/reference/run-locally.md` describes.

## 0b. The commit this runbook was checked against

Present commit `c37958fa`. Do not present a different tree: the commands below and their expected
output were run on this one.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
cd HuntYourTrack
git checkout c37958fa
git log --oneline -1                  # c37958fa, the tree this runbook was checked against
```

What was run on it, on 23 December: a clean clone, `npm install`, `.env` copied from `.env.example`
with the two edits section B names, the SQL block in section B, `npm run migrate` (76 migrations, 53
schema objects), `npm run seed` (15.3 s) and `npm start` in full mode against MySQL 8.0.46 on 3306 and
MongoDB 7.0.14 on 27017. The site and the API answered on one origin, `/api/v1/health` said `ok` with
both databases connected, and all four seats in section A signed in.

The Docker path was not run on this machine. It is proved in CI instead, on a different tree
(`3cf791f2`, run 51322018057, every step), so if the demo runs from compose, that run is the evidence
and this commit is the tree.

## A. Docker Compose

```
cd <the checkout you will present from>
git log --oneline -1                  # write this commit down; it is what you are showing
cp .env.example .env                  # once per checkout
docker compose up -d --build          # 3-6 min the first time, ~20 s after
```

What a good start looks like:

```
docker compose ps
# mysql    ... healthy
# mongodb  ... healthy
# app      ... healthy
```

The health check, from the machine:

```
curl -s http://127.0.0.1:3000/api/v1/health
```

Read four things in the answer and nothing else:

- `"status":"ok"`
- `"mysql":{"connected":true ...}`
- `"mongodb":{"connected":true ...}`
- `"schema":{"ok":true,"expected":53,"applied":53,"missing":[]}`

If `status` is `ok` and both databases say `connected: true`, the stack is ready. Open
<http://127.0.0.1:3000/>.

Then read the four figures off the home page's stat strip (courses, providers in the directory, track
families, internships) before you talk about them. This document deliberately carries no number:
any figure written here was true of one tree on one evening, and the strip is what the projector
will show.

### The seats, and their passwords

The seats are **not the same on every tree**, and a seat from the other path will not sign in. Read
the block that matches the checkout you are presenting from.

**On current main, running the compose stack** (`.env` from `.env.example`):

| Seat | Password | What it is |
| --- | --- | --- |
| `student@huntyourtrack.local` | `HuntYourTrack2026!` | the student: save a course, apply to a posting, upload a CV |
| `employer@huntyourtrack.local` | `HuntYourTrack2026!` | publishes a posting, reads the applicants |
| `provider@huntyourtrack.local` | `HuntYourTrack2026!` | one provider page and its courses |
| `youssef.kamal@example.com` | `ADMIN_PASSWORD` from `.env.example` | the admin console: approvals, moderation, users |

The administrator comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`. Compose sets
`NODE_ENV=production`, so the seed skips the published-password demo administrator, then
`scripts/admin/ensure-admin.js` creates the configured account on first boot. With `.env.example`, the
address is `youssef.kamal@example.com` and its password is the `ADMIN_PASSWORD` value shown there.
It is not the demo password.

If the demo needs a populated team rather than one seat per role, thirteen more exist: one head
administrator, three sub-admins with split scopes, five students and four employers, all on
`example.com` with `HuntYourTrack2026!`. They are off by default - four of them are administrators
and the password is published here - and they are created with
`SEED_TEST_ACCOUNTS=true npm run seed` (or `NODE_ENV=development node scripts/local/test-accounts.js`).
The addresses are in [run-locally.md](../reference/run-locally.md#the-thirteen-test-seats).

**On a lite boot** (`npm run start:lite`, current main, checked 20 December 2026 on `92474855`), the
boot creates five seats and prints each one with the password that works for it:
`student@huntyourtrack.local`, `employer@huntyourtrack.local` and `provider@huntyourtrack.local` on
`HuntYourTrack2026!`, and two administrators - `youssef.kamal@example.com`, which `LITE_ADMIN_EMAIL`
renames when it is set, and `admin@huntyourtrack.local` - both on the password the boot was given
(`LITE_ADMIN_PASSWORD`, `ADMIN_PASSWORD` from a `.env` in the repo root, or the demo password when
nothing supplies one). The boot line is the authority, and it lists both administrators: this page
used to say `admin@huntyourtrack.local` was not a lite seat, while `docs/reference/run-locally.md`
listed it as an administrator, so a person following one page typed a correct address and was
refused.

**On the demo pin** (the build the stack lane is holding), the map may differ from both of the above:
the pin is older than this tree, and what it creates is the stack lane's reading rather than
something this tree can confirm. Sign in once before 8:55 instead of reading a password off a file.

If a seat refuses to sign in, you are on the other tree's map. `git log --oneline -1` tells you
which tree you are on; do not fix it by guessing passwords on stage.

### Pre-flight: the two rows the demo needs

A freshly seeded stack has one example posting (`post-demo-data-analyst`) and one application on it.
If the demo will publish its own posting, do it now, not on stage:

1. Sign in as the employer, open `pages/employer.html#post`, publish a posting. It lands as
   **Pending**.
2. Sign out, sign in as the admin, open `pages/admin.html#approvals`, approve it. Status becomes
   **Active**.
3. Sign out.

### Stop and start again without losing the data

```
docker compose stop      # keeps the two volumes
docker compose start
docker compose down      # keeps the volumes
docker compose down -v   # DELETES both database volumes; the next up re-seeds from frontend/data
```

## B. No Docker

Full mode needs a MySQL 8 and a MongoDB 7 on this machine. With them answering:

```
cp .env.example .env
node backend/db/migrate.js
node backend/seed/seed.js
node scripts/admin/ensure-admin.js
DATABASE_MODE=full node backend/server.js
```

Dataset-only demo, no databases at all:

```
npm run start:lite
```

`npm start` is **not** the lite demo any more: it defaults to full mode and refuses to start when
either database is missing. `npm run start:lite` is the command that always serves the shipped
dataset.

Two things that bite on this path:

- **The demo seats' password.** With `NODE_ENV=production` (what `.env.example` sets) and
  `DEMO_PASSWORD` blank, the seed generates a password for the demo seats and prints it once. Set
  `DEMO_PASSWORD=HuntYourTrack2026!` in `.env` before seeding and the seats have the documented
  password. Re-running the seed with it set resets them.
- **Ports.** `.env.example` names 3306 and 27017, and the compose stack publishes its own servers on
  the same two ports, so one copied file serves both a database installed on the machine and the
  containers: `npm run migrate` and `npm start` on this machine reach the running stack with no edit.
  Only a machine that already runs its own MySQL or MongoDB there publishes the containers elsewhere
  (`MYSQL_PORT_PUBLISHED=3307`, `MONGO_PORT_PUBLISHED=27018`) and moves `MYSQL_PORT` or `MONGO_URI`
  with them; the end of `.env.example` shows that case. A connection refused names which of the two
  ports answered, so the failure says which value to set rather than leaving it to be guessed.

## If something is down

| What you see | What it is | Fix |
| --- | --- | --- |
| `docker compose up` stops with `required variable ADMIN_EMAIL is missing a value` | the `.env` was copied before `ADMIN_EMAIL`/`ADMIN_PASSWORD` were added to `.env.example` | add both lines to `.env`, run again |
| `app` restarts in a loop, log says `waiting for MySQL` | MySQL is not healthy yet, or its volume is corrupt | `docker compose logs mysql`; if the volume is gone, `docker compose down -v` then up (this re-seeds) |
| health says `"mysql":{"connected":false}` | MySQL container down | `docker compose restart mysql`, wait for `healthy` |
| health says `"mongodb":{"connected":false}` | MongoDB container down | `docker compose restart mongodb` |
| health says `"schema":{"ok":false,...}` | migrations did not finish | `docker compose logs app \| head -40`, then `docker compose restart app` |
| port 3000 already in use | another server (often an old `npm start`) holds it | `lsof -ti tcp:3000 \| xargs kill`, then `docker compose up -d` |
| a timestamp reads two hours off the wall clock | rows written before the UTC pin, or a browser showing UTC | the compose file pins `TZ=UTC` and MySQL's `--default-time-zone=+00:00`; a database used before that fix keeps its old rows, and `docker compose down -v` gives a clean one |
| sign-in answers `Invalid email or password` for a documented seat | the database was seeded under a different `DEMO_PASSWORD`, or you are on the lite path | full stack: re-run `node backend/seed/seed.js` with `DEMO_PASSWORD` set; lite: restart with `LITE_ADMIN_PASSWORD=<at least 8 characters>`, which sets the administrator's password on the seat that already exists |
| the site loads but every write says "kept in this browser" | the page is not talking to the API | open the site from the same origin as the API: `http://127.0.0.1:3000/`, never a `file://` page |
| a documented seat answers `Invalid email or password` and the password is definitely right | you are on the other tree's seat map (see the seats section) | check `git log --oneline -1`; use that tree's admin seat, do not guess |

Last resort with 60 seconds to go: `npm run start:lite` in a second terminal on port 3001. It serves
the shipped dataset with five local seats, no databases. Everything except the employer screening
matrix works; the matrix says on screen that it cannot show applications without a server.

## Proving the writes are in the databases (if a judge asks)

Full stack, from the machine:

```
docker compose exec mysql mysql -u hyt_app -p"$MYSQL_PASSWORD" huntyourtrack \
  -e "SELECT id,item_type,course_id,target_key FROM saved_items ORDER BY id DESC LIMIT 3;
      SELECT id,target_type,status,target_key FROM applications ORDER BY id DESC LIMIT 3;
      SELECT ats_score,cv_filename FROM student_profiles;"
```

(If the shell does not carry `MYSQL_PASSWORD`, paste the value from `.env`.)

```
docker compose exec mongodb mongosh -u hyt -p"$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin \
  huntyourtrack_catalog --quiet --eval 'db.event_log.find().sort({_id:-1}).limit(5)'
```

The Mongo `event_log` carries one document per write the server accepted: `save.create`,
`application.create`, `auth.cv.save`, `auth.login`.

## How this runbook was checked

Every step in B was executed on 13 December 2026 against this tree on a clean database: migrate,
seed, ensure-admin, server, then the four writes and one admin decision, each read back with the
`mysql` client and `mongosh` (see `docs/project/demo-script.md` for the beats). The compose path (A)
was read from `docker-compose.yml`, `Dockerfile` and `scripts/docker/docker-entrypoint.sh` and its steps are
the same ones that ran natively; it was not executed with a Docker daemon.
