# 2. The API process

One Node process serves the site and answers `/api/v1` on the same port. There is no nginx, no second
service and no separate frontend deployment.

## The path a request takes

```
server.js -> app.js -> mode.js -> routes/*.api.routes.js -> lib/ -> db/mysql.js | db/mongo.js | lite/
                             \-> routes/legacy.bridge.js -> the first-generation routers
```

| File or folder | What it does |
| --- | --- |
| `backend/server.js` | starts the process |
| `backend/app.js` | builds the Express app: CORS, compression, request log, static files, `/api/v1`, the site's own 404 page, one error handler |
| `backend/mode.js` | resolves `DATABASE_MODE`: `full` mounts the MySQL and MongoDB layer, `lite` answers the same paths from `frontend/data`, `auto` probes MySQL and serves `full` when it answers |
| `backend/routes/*.api.routes.js` | 20 routers: health, auth, catalog, providers, tracks, opportunities, postings, employers, profiles, achievements, completions, roadmap, cv, social, messages, trust, media, badges, admin, data |
| `backend/routes/legacy.bridge.js` | anything the current routers do not answer falls through to the five first-generation routers (`auth`, `courses`, `opportunities`, `cv`, `registry`) |
| `backend/lite/` | `routes.js` answers the same paths from the shipped JSON, with `store.js` and `state.js` behind it |
| `backend/middleware/` | `auth.js`, `rate-limit.middleware.js`, `schema-gate.js`, `page-gate.js`, `error.middleware.js` |
| `backend/lib/` | 60 shared modules: row shapes, tokens, job identity, postings, admin scopes, the data pipeline helpers |
| `backend/db/` | `mysql.js` pool, `mongo.js` collections, `migrate.js` runner, `migration-plan.js`, `schema-state.js` |

Measured at `503607a7`: 158 route registrations in the `*.api.routes.js` routers, 134 in
`backend/lite/routes.js` (4,808 lines), and a further 158 in the legacy routers. The two modern sets are
two implementations of the same surface.

## Three data layers, one shape

MySQL, MongoDB and the shipped JSON all produce the same row shapes, and the response mappers are shared,
so a page cannot tell which one answered. That is what lets the same frontend run on a laptop with no
database, on the container stack, and as static files.

## What is gated, and where

The API is the only real gate. Every account route reads the user id from the token and never from the
body or the query. Section 5 has the roles, the scopes and the measured matrix.

## Health and mirrors

- `GET /api/v1/health` reports each store it tried and how long the probe took. The Kubernetes readiness
  probe is set to the same five seconds the MongoDB driver waits by default, which is why the Mongo probe
  has its own shorter timeout (`backend/db/mongo.js`).
- `GET /api/v1/data/<file>.json` serves the shipped dataset through the API, so a page pointed at a server
  reads the mirror from the API rather than from disk.

## Diagram

`component.pdf`, the `backend/` package and its two databases.

## What to watch

The process carries two backends. `routes/*.api.routes.js` is the current one; `backend/lite/routes.js`
reimplements most of the same endpoints for the no-database mode; and the legacy routers still answer
whatever neither covers. The repository's own audit (`docs/architecture/structural-problems.md`) lists
where the three diverge, and any new endpoint has to be added in more than one of them or it will exist in
one mode and not the other.
