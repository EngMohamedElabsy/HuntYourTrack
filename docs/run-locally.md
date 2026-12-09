# Running the backend for testing

The site on GitHub Pages is static files only. Pages cannot run a database or a
Node process, so the API the site can talk to has to live somewhere else. This is
how to stand one up for testing, for free, and how to point a page at it.

Nothing here costs money, needs an account, or depends on a tunnel staying up.

## What is in the repository

| Path | What it is |
| --- | --- |
| `backend/server.js` | one Express process: serves `frontend/` as static files and mounts the API on `/api/v1` |
| `backend/routes/` | one file per resource: courses, providers, auth, applications, cv, admin, data, health, roadmap, opportunities, plus `legacy.bridge.js` for the original modular routers |
| `backend/controllers/`, `middleware/`, `config/` | request handling, the auth middleware, and the environment the code reads |
| `backend/db/` | MySQL (`mysql2`) and MongoDB connections, plus `migrate.js` |
| `backend/lite/` | the file-backed layer: the same API without any database |
| `backend/seed/` | loads `frontend/data/*.json` into MySQL and MongoDB |
| `database/sql/` | the original five DDL files (users, roles, opportunity_applications, sessions, profiles, catalogue) |
| `database/sql/core/` | thirteen migrations on top of them, 42 tables in total |
| `database/registry/`, `database/nosql/`, `frontend/data/` | the dataset the seed reads and the site ships |

Requirements: Node 18 or newer (tested on 22.23.5). Full mode also needs MySQL 8
and MongoDB 7 (measured on 8.0.44 and 7.0.21; both minors in the same line work). No API keys, no paid services.

## What runs today

Verified by running it (lite mode re-checked on 8 Dec 2026 against the files in
`frontend/data`):

- lite mode: starts with no database, loads 5,297 providers, 10,241 courses, 309
  internships, 2,500 live postings and 1,757 Arabic editions from the shipped JSON in
  under 300 ms, answers `/api/v1/health` with `"status":"ok"`, `/api/v1/stats` with
  `courses.total 10241`, and returns a real token from `/api/v1/auth/login`.
- full mode: MySQL 8.0.44 + MongoDB 7.0.21, 42 tables, seeded from the same JSON,
  18 of 18 `/api/v1/data` files identical to the shipped files, `npm run self-test`
  PASS, and `npm test` green: 57 node:test tests, plus the database-backed suite
  when MySQL and MongoDB answer (without them it prints `skipped`, and the stack
  smoke in CI runs that half against the real containers).
- the Cloudflare tunnel in `frontend/js/api-config.js` is dead: it answers nothing
  on `/api/v1/health`. Whatever ran behind it is gone, and nothing depends on it.

## Option 1: lite mode, no database at all

This is the one to use for testing the three scenarios. It is the same API, the
same routes, the same accounts; the data comes from the JSON the site ships, and
writes go to `.data/lite-state.json`.

```sh
git clone https://github.com/EngMohamedElabsy/HuntYourTrack.git
cd HuntYourTrack
npm install        # once: the repository has no node_modules; the delivered archive ships them
sh scripts/dev-up.sh
```

`dev-up.sh` starts the server, waits for `/api/v1/health`, and prints where it
answers. Equivalent without the script:

```sh
PORT=3000 npm start
```

Then:

| URL | What it is |
| --- | --- |
| `http://127.0.0.1:3000/` | the site, served by the same process |
| `http://127.0.0.1:3000/api/v1/health` | liveness plus which mode is running |
| `http://127.0.0.1:3000/api/v1/stats` | the public totals, counted from the data on every request |
| `http://127.0.0.1:3000/api/v1/data/counts.json` | any of the eighteen dataset files, served by the API |

Demo accounts (testing only, known password, not real users):
`student@huntyourtrack.local` and `employer@huntyourtrack.local`, password
`HuntYourTrack2026!` (override with `DEMO_PASSWORD`).

No administrator is created by default. To seed one, set `SEED_DEMO_ADMIN=true` and
`ADMIN_PASSWORD` with at least 8 characters; lite mode and the seed both refuse to
create an admin without it, so no privileged account ever gets the password
published in this repository. `npm run create-admin` provisions a real
administrator with a password you choose.

Check it in one command:

```sh
curl -s http://127.0.0.1:3000/api/v1/stats
curl -s -X POST http://127.0.0.1:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"student@huntyourtrack.local","password":"HuntYourTrack2026!"}'
```

## Option 2: full mode, real MySQL and MongoDB

Same data, loaded into real tables so the relational and document paths are
exercised. Two ways to get the databases:

```sh
# a) Docker (nothing else to install)
docker compose up -d mysql mongodb

# b) installed locally: MySQL 8.0.44 and MongoDB 7.0.21, both listening on
#    127.0.0.1, with a database and a user for the app
#    On a bare-metal Ubuntu, mysqld also needs libaio.so.1 and without it exits
#    with nothing but "error while loading shared libraries": apt-get install -y
#    libaio1, or libaio1t64 on 24.04.
```

The app never creates the database or its user, and `npm run migrate` connects with
`MYSQL_DB` already set, so on a locally installed MySQL these three statements come
first, once, as root (`mysql -u root -p`, or paste them into the client). On Docker,
skip them: `MYSQL_DATABASE` and `MYSQL_USER` in the compose file already do it.

```sql
CREATE DATABASE huntyourtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'hyt_app'@'127.0.0.1' IDENTIFIED BY '<the password you chose>';
GRANT ALL ON huntyourtrack.* TO 'hyt_app'@'127.0.0.1';
```

MongoDB needs no setup: the app creates `huntyourtrack_catalog` on the first write.

Point the app at them and run it:

```sh
export DATABASE_MODE=full
export MYSQL_HOST=127.0.0.1 MYSQL_PORT=3306 MYSQL_DB=huntyourtrack
export MYSQL_USER=hyt_app MYSQL_PASSWORD='<the password you set>'
export MONGO_URI='mongodb://127.0.0.1:27017' MONGO_DB_NAME=huntyourtrack_catalog
export TOKEN_SECRET='<any long random string>'

npm run migrate    # 42 tables: the original five DDL files, then the thirteen migrations
npm run seed       # 10,241 courses, 5,297 providers, 309 internships, 2,500 live postings
npm start
```

Those `export` lines belong to the shell you type them in. A new terminal starts with
none of them, and the app then quietly runs in lite mode; either repeat them in every
new shell, or put the same values in `.env` (below), which every shell picks up.

or `DATABASE_MODE=full sh scripts/dev-up.sh`, which runs migrate and seed first.
`.env.example` lists every variable the code reads; copy it to `.env` if you
prefer a file. `npm run reset` drops everything and re-seeds from scratch.

Verify the seed landed:

```sh
curl -s http://127.0.0.1:3000/api/v1/health   # "status":"ok", both databases connected
curl -s http://127.0.0.1:3000/api/v1/stats    # 10241 courses, 5297 providers, 2500 live postings
npm run self-test                             # every dataset file compared to the API
```

## Pointing a page at a backend

Serve the site from the backend and open it there:

```sh
npm start
# then open http://127.0.0.1:3000/
```

That is the whole setup. The page asks the server that served it for `/api/v1/health`,
and an API answering on the same origin is what turns the switch on: no parameter, no
console line, and the next page works the same way.

A page served from somewhere else - the GitHub Pages build, a file opened from disk,
any static file server - cannot reach a backend running on your machine, and nothing in
the page can change that. Chrome refuses the request under its Private Network Access
rules ("Permission was denied for this request to access the loopback address space"),
and it refuses it for a stored key exactly as it does for `?api=`. There is no console
line that makes the Pages build talk to `localhost`.

`?api=` and the stored key are for the other case: an API on a public address. Add it to
one page load of a site served elsewhere,

```
https://<user>.github.io/<repo>/?api=https://your-backend.example
```

or store that origin once, which every page of the site then reads:

```js
localStorage.setItem('hytApiBase', 'https://your-backend.example');
location.reload();
```

`?api=` is written to the same stored key on the first visit, so it keeps working after a
click to another page, and `localStorage.removeItem('hytApiBase')` clears both. Either
value may be an origin or an origin plus `/api/v1`.

Two things that will bite otherwise:

- **Mixed content and loopback.** An `https://` page may not call a plain-`http`
  host on the internet, so a public test needs an `https` backend or a tunnel. And a
  public `https://` page may not reach a loopback address at all: Chrome blocks it as
  Private Network Access, which is why the Pages build cannot use a backend on your own
  machine however it is pointed at one.
- **CORS.** The server answers preflight and reflects the calling origin, so a
  Pages page can call it. Verified:

  ```
  OPTIONS /api/v1/stats  Origin: https://someone.github.io
  -> 204, Access-Control-Allow-Origin: https://someone.github.io, Vary: Origin
  ```

  Set `ALLOWED_ORIGINS` to a comma-separated list to lock it down to your own
  Pages origin.

## Free options, and what I chose

**Chosen: run it on the machine you test from.** Lite mode is one command, needs
no database, no account, no card and no expiry, and seeds itself from the data the
site already ships. Full mode is the same plus two databases you can install or
start with Docker. Both work again tomorrow with the same two commands.

**A public URL, if a test needs one:** a Cloudflare quick tunnel is free and needs
no account:

```sh
cloudflared tunnel --url http://localhost:3000
```

It prints a `https://….trycloudflare.com` address. The catch is the one that has
already bitten this project: the address changes every time it starts and stops
answering when the process ends, which is why the URL baked into
`frontend/js/api-config.js` is dead. If you use a tunnel, point the page at the
new address with `?api=` rather than editing the file.

**Free hosting, and why not:** Render and Fly free tiers sleep, need an account,
and their free databases expire; a free VM can run MySQL and MongoDB but needs
setup, a card, and can be reclaimed. Each of them adds an account, a card or an
expiry to something that has to work tomorrow. None of them is needed: the API is
a single Node process and the data is in the package.

**GitHub Pages cannot host this.** It serves static files only, so the deployed
site will always need a backend somewhere else, or the shipped JSON.

## Credentials

- The only password in the repository is the demo one,
  `HuntYourTrack2026!`, and it belongs only to the student and employer demo
  accounts. It can be overridden with `DEMO_PASSWORD`.
- No administrator is ever created with a password from this repository: seeding
  one needs `SEED_DEMO_ADMIN=true` and `ADMIN_PASSWORD`, and both lite mode and the
  seed refuse otherwise.
- No real secret is committed: `.env.example` lists variable names with no values,
  and the Kubernetes Secret is a template with placeholders.
- The demo accounts and the admin button exist for testing. The project is not
  live for real use yet.

## The diagram render check

`bash docs/architecture/tools/render-diagrams.sh --check` compares the committed images against the
toolchain recorded in `docs/architecture/tools/render-toolchain.txt`, so it fails on a machine whose
graphviz or JDK differs from that record. That is the check working, not a broken check: the fix is
to render with the recorded toolchain, never to skip the step. `--write` re-renders in place and
updates the record, and CI uploads its own fresh renders when the comparison fails.

## What is not covered

- Docker Compose has never been run in the environment that built this package
  (no Docker there). The databases it names are the versions proven above.
- The Kubernetes manifests in `k8s/` have never been applied to a cluster.
- The tunnel URL in `frontend/js/api-config.js` does not answer; treat it as a
  placeholder.
