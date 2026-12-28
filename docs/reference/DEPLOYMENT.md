# Deployment

## 1. What the deployment consists of

- **Site (`frontend/`).** Static HTML5, CSS3 and ES6 modules, no build step, served by the API
  process itself on the same origin. There is no separate static deployment: a copy of `frontend/`
  with no API behind it can render the catalogue and nothing else.
- **API (`backend/server.js`).** One Node process that serves the site and `/api/v1` on the same port.
  It carries `bcryptjs` password hashing, role-based access (`student`, `employer`, `admin`), CORS, rate
  limiting, the catalog endpoints, the CV endpoints and the social, messaging and trust endpoints.
- **MySQL 8.0.** 50 objects (48 tables and the 2 compatibility views), which is what `npm run migrate`
  reports on an empty database, plus `schema_migrations`, which the migrator writes itself, so a live
  database holds 51. The migrations live in one folder per role under `database/mysql/` and run in the order
  `database/mysql/manifest.json` lists them. The first-generation routers still query the eight tables the
  first generation created, so a full install needs all of them. See
  [architecture/03-data-stores.md](../architecture/03-data-stores.md) and
  [database/mysql/README.md](../../database/mysql/README.md).
- **MongoDB 7.0.** Course detail documents, localizations, message threads, the event log, saved
  searches, taxonomies, the collector's own `courses` and `opportunities` copies, `sync_log` and
  `ingestion_logs`.
- **Collector (`scripts/ingestion/`).** Run by the cron in `.github/workflows/daily-catalog-sync.yml`,
  or by the Kubernetes CronJob, or by hand. It writes the dataset the site reads, and in full mode
  `npm run sync` reconciles MySQL against it.

`DATABASE_MODE` decides which layer the process serves: `full` (MySQL and MongoDB, the default, and
it fails loudly if either is missing) or `lite` (the shipped dataset, no database). The API paths and
response bodies are identical in both layers. There is no third value: a value that is neither is only
the start-up probe, which serves the dataset when MySQL does not answer, and production refuses that
fallback rather than write to a file inside a container.

## 2. Environment variables

Copy `.env.example` to `.env` and change the secrets. Every name below is read by
`backend/config/env.js`; nothing else in the project has to change.

| Variable | Purpose |
| --- | --- |
| `PORT`, `HOST`, `NODE_ENV` | App process. Default `3000`, `0.0.0.0`, `production`. |
| `DATABASE_MODE` | `full` (the default) or `lite`. `docker compose` sets `full`. |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DB`, `MYSQL_USER`, `MYSQL_PASSWORD` | MySQL connection. Inside compose the host is the service name `mysql`. |
| `MYSQL_ROOT_PASSWORD` | Used once by the MySQL container to initialize. The app never reads it. |
| `MYSQL_PORT_PUBLISHED` | Host port for the MySQL container. Default `3306`, the same number `MYSQL_PORT` carries, so a command run on the host reaches the container with no edit. A machine already running its own MySQL there publishes `3307` and sets `MYSQL_PORT=3307`. |
| `MONGO_URI`, `MONGO_DB_NAME` | MongoDB connection and database. Default database name `huntyourtrack_catalog`. |
| `MONGO_INITDB_ROOT_USERNAME`, `MONGO_INITDB_ROOT_PASSWORD`, `MONGO_PORT_PUBLISHED` | The root user the container creates, and its host port (default `27017`, the port `MONGO_URI` names; `27018` when the machine already runs its own MongoDB there). |
| `TOKEN_SECRET`, `TOKEN_TTL_SECONDS`, `BCRYPT_ROUNDS` | Bearer-token signing secret and session lifetime (default 7 days). The session row in MySQL is what actually authenticates. |
| `DEMO_PASSWORD` | Password given to the two seeded demo accounts, student and employer. Leave it unset in a deployment: the seed generates one and prints it once in its own output, so no password for a real account lives in this repository. Outside production an unset value keeps the documented demo password, and only an explicit non-production `NODE_ENV` lets a re-seed put an existing demo seat back on it. In a database deployment the administrator is seeded only when `SEED_DEMO_ADMIN=true` and `ADMIN_PASSWORD` are set; lite mode, which is the local demo and not a deployment, creates its own admin seat with the demo password. |
| `PUBLIC_ORIGIN` | The origin people reach the site on, and the only thing a password-reset link is built from. It used to fall back to the request's `Host` header, which the caller writes: a request with `Host: attacker.example` produced a real reset mail pointing at that domain with a live token in it. Unset means no reset mail is sent at all and the app says so at boot. `docker compose` defaults it to `http://localhost:3000`; a real deployment sets its own, for example `https://huntyourtrack.example`. |
| `TRUST_PROXY` | `true` when a reverse proxy or an ingress sits in front of this process, so the `X-Forwarded-Host` and `X-Forwarded-For` headers it writes are believed. Off by default: with it on, anything that can reach the port directly can set those headers too, which is why it is a deployment decision rather than a default. A proxied deployment that rewrites `Host` needs it. |
| `ALLOWED_ORIGINS` | Origins allowed to call the API from somewhere other than the host serving it. Blank, the default, allows the host the request arrived on and nothing else, which is what the single-image stack needs. `*` reflects any origin. The caller's origin is compared with the `Host` the request carries, and with `X-Forwarded-Host` only when `TRUST_PROXY` says a proxy wrote it. |
| `HYT_SEED_ON_BOOT` | `first` seeds only when the database is empty, `always` reseeds every boot. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | The account that can administer the deployment. Required by the container stack (no default), created on first boot when no admin exists, never rewritten afterwards. The password must be at least 12 characters. |
| `LITE_STATE_FILE`, `DATA_DIR` | Optional overrides for the lite state file and the dataset directory. |
| `GEMINI_API_KEY` | Optional. Used by `POST /api/v1/cv/generate` for a generated CV summary; without it the endpoint falls back to the deterministic template. Nothing in the nightly pipeline uses it. |
| `SYNC_API_BASE`, `SYNC_PAGES`, `SYNC_MAX_NEW`, `SYNC_TIMEOUT_MS` | Optional overrides for `npm run sync`. |
| `INGEST_MAX_PAGES`, `SYNC_QUEUE_DELAY_MS`, `SYNC_INTERVAL_HOURS` | Optional overrides for the collector, including its `--daemon` interval. |

**Every deployment shape creates an administrator.** The container stack requires `ADMIN_EMAIL` and
`ADMIN_PASSWORD` the way it requires the database passwords, and `scripts/admin/ensure-admin.js` creates that
account on first boot, after the seed. It creates one only when the database holds no admin, so a
restart, a re-seed or a changed password in `.env` never rewrites an account somebody is using, and it
refuses to start when there is no admin and no credentials to make one - a stack nobody can administer
is not a deployment. The same step runs in the Kubernetes migrate Job, from the two keys in
`hyt-secrets`. An installation that already has an admin keeps it.

`npm run create-admin -- --email you@example.com` still works by hand, and takes the password from
`ADMIN_PASSWORD` as well as from `--password` (the flag is visible in a process list).

## 3. Deployment shapes

### A. One deploy (the app)

`docker compose up -d --build` (section B) is the deployment. It is the only one: the site and the API
are one process on one origin, so there is nothing to publish separately and no second address whose
accounts would be separate from the first.


### B. docker compose (site, API and both databases)

```bash
cp .env.example .env      # set MYSQL_ROOT_PASSWORD, MYSQL_PASSWORD, MONGO_INITDB_ROOT_PASSWORD, TOKEN_SECRET
docker compose up -d --build
```

Three services: `app` (`Dockerfile`), `mysql` (8.0.36) and `mongodb` (7.0.14). The app waits for both
health checks, runs `scripts/docker/docker-entrypoint.sh` (wait, migrate, seed on first boot) and serves on
<http://localhost:3000>. A second `docker compose up` duplicates nothing: migrations are recorded in
`schema_migrations` and the seed only runs when the catalog is empty.

The published host ports, the two data volumes and the variables that move them (`APP_PORT_PUBLISHED`,
`MYSQL_PORT_PUBLISHED`, `MONGO_PORT_PUBLISHED`, `COMPOSE_PROJECT_NAME`, `APP_IMAGE`) are listed in the
README's [Run it locally](../README.md#run-it) section, together with the up and down commands.

There is one image and one compose file: `Dockerfile` at the root builds the app that serves the
site and the API, and `docker-compose.yml` is the only stack. The earlier five-service file is gone -
it mounted `database/mysql` into MySQL's initdb (which does not recurse into the role folders) and its
backend image had no migrate step, so it could not come up with a working schema.

The container refuses to start on anything but `DATABASE_MODE=full`. The code's default is `full`;
the only way to reach the shipped dataset without asking for it is an unknown value, which leaves the
start-up probe, and a container doing that looks healthy while keeping every write in a file inside
itself. `scripts/docker/docker-entrypoint.sh` names the two ways out instead of starting.

### C. Kubernetes (`deploy/k8s/`)

The manifests describe the same stack: namespace, ConfigMap, Secret template, MySQL and MongoDB
Deployments with PVCs, the app Deployment (2 replicas) and Service, an Ingress, an ingestion CronJob and
a migrate Job. **They have not been applied to a cluster.** [deploy/k8s/README.md(../../deploy/k8s/README.md) lists what
each file creates and the apply order.

### D. A plain machine

```bash
npm install
npm run migrate && npm run seed   # MySQL and MongoDB installed locally
npm run start:full                # or: npm start, which falls back to the dataset
npm run self-test                 # verifies databases, migrations, counts, sign-in, catalog
```

### E. A static host, and what it cannot do

A host that only serves files - the GitHub Pages build this repository used to publish, or any CDN in
front of `frontend/` - cannot gate a page. There is no process to ask who the reader is, so the four
role-specific documents (`pages/admin.html`, `pages/student.html`, `pages/employer.html`,
`pages/provider.html`) are downloadable by anyone who asks for them, whatever the server does. The
app's gate (shape A, `backend/middleware/page-gate.js`) closes that only where `backend/server.js` is
the thing answering.

Two options if a static-only surface is ever brought back, each with its cost:

- **Serve the demo from the app.** One origin, the gate applies, and the static host becomes a landing
  page or goes away. Cost: the demo lives where the API lives, so it needs the stack up.
- **Publish without the four pages.** The build excludes them and links to the app for a workspace.
  Cost: the published build can no longer demonstrate the console, student, employer or provider
  workspace at all.

That choice belongs to the repository owner, not to a lane, and it is recorded here so it is not
re-derived: nothing on a static host enforces the page gate, and nothing on a static host can.

## 4. Health and verification

- `GET /api/v1/health` reports the mode, MySQL connectivity and row counts, and MongoDB connectivity with
  per-collection counts. Both compose and the k8s app Deployment use it as the health check.
- `npm run self-test` prints one line per check and ends with the commands that start the stack.
- `node scripts/ci/verify-data-counts.js` must pass before a deploy; `npm test` runs it, so CI runs it on every push.

## 5. Scheduled ingestion

| Where | How |
| --- | --- |
| GitHub Actions | `daily-catalog-sync.yml`, `workflow_dispatch` only: the `0 4 * * *` schedule is commented out in the file. A run commits the data files |
| Kubernetes | `deploy/k8s/07-ingestion-cronjob.yaml` |
| Any host | `node scripts/ingestion/reverse-api-ingestion.js --max-pages=10`, or the same script with `--daemon` for an interval inside the process |
| MySQL sync | `npm run sync` (or `npm run sync:reconcile`) after the data files change |

## 6. A dependency advisory on the MongoDB driver

`GHSA-qmhq-mh7j-xr7c` (CVE-2026-126837, critical) affects the `mongodb` npm package from 3.3.3 up to,
but not including, 7.8.0. `package-lock.json` holds 6.22.0, so this build is inside the affected range,
and nothing in it is exposed by the advisory today.

In the advisory's own terms: a client using a `mongodb+srv://` connection string is susceptible to a
crafted SRV record whose `target` redirects its traffic through an attacker-controlled host, and TLS does
not mitigate it, because the driver verifies the certificate against the host it was redirected to.
Applications using `mongodb://` connection strings are not impacted.

Every shipped configuration uses `mongodb://`: `.env.example`, `docker-compose.yml`, the manifests in
`deploy/k8s/`, and the lite fallback. That is why this is a note rather than a change.

The one thing that would put a deployment inside the advisory is pointing `MONGO_URI` at a
`mongodb+srv://` URI, which is the form MongoDB Atlas hands out. A deployment that does that needs either
a `mongodb://` string listing the hosts, which avoids the SRV lookup altogether, or the driver at 7.8.0,
the version that rejects the crafted record during resolution. The upgrade is a major bump from the
locked 6.x line and needs its own pass over `backend/db/mongo.js`; the workaround needs nothing.
