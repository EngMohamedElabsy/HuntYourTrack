# V13 - The whole system

**24 December 2026** | read at commit `561bbb49` on `main` | 50 tables, 2 views, 594 columns, 56 foreign-key columns | 77 migrations | 24 pages | 179 API route registrations | 338 node test files listed, 128 browser specs | 9 workflows

Every claim in this document was read from the tree at `561bbb49`, and every number was measured there
rather than carried over from V12. Where a figure comes from a script in the repository, the command
that reproduces it is in [section 20](#20-how-the-numbers-were-made). Where the code does not do a
thing, this document does not say it does. Where something is designed and not built, it is in
[section 18](#18-planned-and-not-built) and nowhere else.

## The rules this document is held to

These five rules are the whole value of the record. A reader should be able to apply them to any
sentence here and find it either backed by a path or absent.

1. **Every box and arrow exists in the code today.** Each row in every table below names the file
   that makes it true. If a path is named, it was opened at `561bbb49`. Nothing is drawn from memory
   of an earlier version, and nothing is drawn from a plan.
2. **No number without a source.** A count is either printed by a tool in the repository, or produced
   by a command quoted in section 20. "About ten thousand courses" is not used; `counts.json` says
   `35,046` and `catalogueCourses` says `34,589`, and both are named where they appear.
3. **Planned is not built.** Section 18 holds everything designed and not shipped. It is never mixed
   into the sections above it, because a diagram that mixes the two makes a reader treat a promise
   as a fact.
4. **Where one value has two writers, this document says so.** Section 16 is the register. One value
   with two writers is the fault this project keeps producing, and four of the entries there were
   found in the last three days.
5. **A check is described by what it catches and what it misses.** Section 17 is the register. A
   check that passes because the thing it checks is absent is not a check, and the floor guard that
   did exactly that is the cautionary entry.

**When the tree and this document disagree, the tree wins.** The fix is to change the document. That
sentence is also in `docs/README.md`, and it is the reason V12 was superseded rather than edited.

## What V0 drew, and what it left out

The series starts at V0, and it is worth saying what that version was, because the distance between it
and this document is the reason this document exists.

V0 is dated 21 October to 22 November 2026 and holds three drawings from 24 October, at commit
`ad566b34`: a conceptual database, a hand-arranged ERD sketch of seven numbered boxes with their
attributes and relationship hexagons, and a UML class model
(`docs/architecture/versions/v00-2026-10-24-design-only/README.md`). There was no SQL before 23
November.

What V0 covered: the shape of the data, as a plan. What it left out: everything else. No page, no
route, no API process, no store beyond the idea of one, no ingestion, no admin, no build, no deploy, no
test - and no code, so nothing in it could be checked against anything. It is a design, and it says so.

This document is the other end of that: the same subject, measured from a tree that runs. It covers the
24 pages, the 179 route registrations, the 50 tables and 2 views, the 40-step nightly run, the admin
console, the nine workflows and the tests, and it names in section 19 what it still does not cover. The
one thing it deliberately keeps apart from all of that is the plan itself, in section 18 - because a
document that mixes what was drawn with what was built makes a reader treat a promise as a fact.

## What changed since V12

V12 read the system at `740dc1bb` on 22 December: 49 tables, 2 views, 70 migrations, 169 endpoints,
264 node test files, 93 browser specs, 7 workflows. Two days later the same measurements give 50
tables, 2 views, 77 migrations, 179 endpoints, 338 listed test files, 128 specs and 9 workflows.

| What moved | Then (V12, `740dc1bb`) | Now (`561bbb49`) | Where it shows |
| --- | --- | --- | --- |
| Migrations | 70 | 77 | `database/mysql/manifest.json` |
| Tables | 49 | 50 | `count-schema-objects.py` |
| Objects, migrator's table included | 52 | 53 | same |
| Columns | 583 | 594 | `erd.puml`, regenerated |
| Route registrations | 169 | 179 | `backend/routes/*.api.routes.js` |
| The catalogue's copies | 3 | 2 | `backend/lib/catalogue-copies.js` |
| Node test files listed | 264 | 338 | `tests/test-list.txt` |
| Browser specs | 93 | 128 | `tests/*.spec.ts` |
| Workflows | 7 | 9 | `.github/workflows/` |
| Nightly steps | 32 | 40 | `daily-catalog-sync.yml` |

Seven migrations landed, and exactly one of them adds a table, which is what makes this a version by
the repository's own rule ([section 7](#7-the-data-model)):

| Migration | What it did |
| --- | --- |
| `employer/071_employer_owner_seat.sql` | the owner seat on a company account |
| `student/071_roadmap_folders.sql` | a plan saved as a named folder inside My Roadmap |
| `student/072_for_you_renders.sql` | what a For You render recorded |
| `student/073_achievement_course.sql` | the course an achievement came from |
| `student/074_repair_spliced_folder.sql` | a repair for a folder the splice of 071 broke |
| `provider/041_opportunity_visibility.sql` | a provider's own visibility on an opportunity |
| `employer/075_posting_image.sql` | the posting's picture on the posting's own row |

The manifest is not sorted by file name and never has been: `seq` 74 is `student/071_roadmap_folders.sql`,
which runs after `student/073`. That is why the manifest, not the folder or the file name, is the
schedule.

Everything else that changed is not schema, and each one is recorded where it belongs:

- the third catalogue copy is gone and the writer that would have recreated it no longer names it
  (section 16, entry 1);
- the nightly run grew from 32 steps to 40, including a Coursera link check that reuses a cache and a
  card-image pass that asks for photographs at card size (section 9);
- CI grew two workflows, one that records the check results after the run that measured them instead
  of during it, and one that refuses a commit authored by an address no account stands behind
  (section 13);
- the node suite's list reached 338 files and 22 files are excluded with a stated reason, all of them
  needing a live database (section 14).

## How to read this

| Section | The question it answers |
| --- | --- |
| [1](#1-the-system-in-one-page) | what the thing is, in one page |
| [2](#2-the-pages) | every page, who may open it, what it loads |
| [3](#3-the-browser) | the modules, the shells, the layout build, the page gate |
| [4](#4-the-api-process) | one process, three data layers, every route |
| [5](#5-what-is-gated-and-where) | where a role is actually decided |
| [6](#6-the-stores-and-the-shipped-dataset) | MySQL, MongoDB, and the JSON a static host serves |
| [7](#7-the-data-model) | the 50 tables and 2 views, the groups, how they are counted |
| [8](#8-ingestion-and-enrichment) | the nightly run, step by step, its gates and guards |
| [9](#9-the-catalogue-end-to-end) | how a course gets in and gets onto a card |
| [10](#10-accounts-roles-and-permissions) | four roles, seven scopes, the employer's own model |
| [11](#11-the-admin-console) | five groups, ten pages, 44 routes |
| [12](#12-the-cv-engine) | the deterministic report, and the one model call |
| [13](#13-build-deploy-and-the-nine-workflows) | the image, the stack, the static site, CI |
| [14](#14-the-tests-and-the-guards) | the node suite, the browser suite, the guards |
| [15](#15-the-three-flows-that-matter-most) | catalogue to card, plan to disk, CV to score |
| [16](#16-one-value-two-writers) | where two things write the same fact |
| [17](#17-what-each-check-catches-and-misses) | every guard, and its blind spot |
| [18](#18-planned-and-not-built) | designed, not shipped |
| [19](#19-what-is-not-covered-yet) | the gaps, named |
| [20](#20-how-the-numbers-were-made) | every figure, and the command that produces it |
| [21](#21-what-the-tree-does-not-say-for-itself) | the rules, the envelope, the no-loss guard, the checks that can pass empty and the identity check: true, but not visible in the code |

## The diagrams

### The ERD for V13

![v13-erd](v13-erd.png)

[PDF](v13-erd.pdf) | [SVG](v13-erd.svg) | [PlantUML source](v13-erd.puml)

The image is a thumbnail: 50 tables at page width cannot be read. Open `v13-erd.pdf` for the drawing at
full size, or `docs/architecture/mermaid/` for one package at a time.

The ERD is generated from the migrations, replayed in manifest order, by
`docs/architecture/tools/make-erd.py`. Its own check prints `erd.puml matches 53 objects` at this
commit, which is the 50 tables and 2 views plus the migrator's `schema_migrations`.

### The four drawings that are not the schema

| Drawing | Source | What it shows |
| --- | --- | --- |
| [System map](v13-system-map.puml) | this folder | the browser, the one process, the three stores, the collector, the deploy path, with the file that makes each edge true |
| [Catalogue to card](v13-flow-catalogue.puml) | this folder | one course from a provider's feed to the card on `courses.html` |
| [Plan to disk](v13-flow-roadmap.puml) | this folder | one roadmap save, from the canvas to `user_roadmaps` and back |
| [CV to score](v13-flow-cv.puml) | this folder | one CV upload, parsed, scored and drawn, with no model call |

Each has a `.puml` beside it, and the render is produced from that source, never drawn by hand. The
three non-versioned drawings one level up (`component.puml`, `deployment.puml`,
`ingestion-sequence.puml`) describe the same system at a coarser grain and are current at this commit.

## 1. The system in one page

HuntYourTrack is a career-track site for students: a catalogue of courses, internships and jobs, a
roadmap built from that catalogue, a profile, a CV report, and three working seats behind it (student,
employer, provider) plus an admin console over all of them.

Four surfaces, one process:

```
browser ──> static page ──> frontend/js/api.js ──> /api/v1/* ──> MySQL / MongoDB
                    │
                    └──> frontend/data/*.json   (when no API is configured)
```

| Surface | What it is | Where it lives |
| --- | --- | --- |
| The site | plain HTML, CSS and vanilla JavaScript, no bundler, 24 files | `frontend/` |
| The API | one Express process, two modes, three data layers behind one row shape | `backend/` |
| The stores | MySQL for the relational side, MongoDB for documents and logs, a shipped JSON mirror | `database/`, `frontend/data/` |
| The collector | a scheduled Actions run that fetches, gates, dedupes, exports and commits the catalogue | `scripts/ingestion/`, `scripts/export/`, `.github/workflows/daily-catalog-sync.yml` |

Three facts decide what a page can do, and each is a file:

1. **Whether an API is configured.** `frontend/js/api-config.js` turns the API on when the page was
   loaded with `?api=<origin>`, when `localStorage.hytApiBase` is set, or when `/api/v1/ping` answers
   on the same origin. With no API the catalogue still works from the shipped JSON and every account
   surface says it is read-only.
2. **Which mode the process runs in.** `backend/mode.js` resolves `DATABASE_MODE` to `full` (MySQL and
   MongoDB), `lite` (the shipped dataset, no database) or `auto` (probe MySQL, serve `full` when it
   answers).
3. **Which role the session holds.** Four roles, seven admin scopes, and the API is the only real
   gate: every account route reads the account id from the token, never from the body or the query.

What the site talks to at load time: its own origin, and nothing else.

## 2. The pages

Twenty-four HTML files: the landing page, twenty-two under `frontend/pages/`, and the 404. There is no
router: each file is the page. Sizes are the file on disk at `561bbb49`, in kilobytes.

Two attributes matter on every row. **Guard** is the page's own `data-allowed-roles`, read by
`frontend/js/guard.js` in the browser. **Gate** is `backend/middleware/page-gate.js`, which refuses
the document itself; it covers exactly four files, and `tests/page-gate.test.js` fails when a page
states a role the table does not know, in either direction.

### The public catalogue, no account needed

| # | Page | What it is for | Guard | Gate | Size |
| --- | --- | --- | --- | --- | --- |
| 1 | `index.html` | the landing page: the globe, the platform totals, a reviewed row of courses and internships, the hero card | - | - | 177 |
| 2 | `pages/courses.html` | the course catalogue: filter rail, For You strip, card stream, count figures | - | - | 100 |
| 3 | `pages/internships.html` | the internship board: filters, cards, apply | - | - | 48 |
| 4 | `pages/jobs.html` | the job board, drawn from employers' own boards | - | - | 17 |
| 5 | `pages/providers.html` | the provider directory and its coverage | - | - | 13 |
| 6 | `pages/provider.html` | one provider's public page: identity, site, its courses and opportunities | - | - | 12 |
| 7 | `pages/details.html` | one course or one opportunity in full: description, save, follow, report, message | - | - | 123 |
| 8 | `pages/search.html` | results for the top bar's search box, filtered in the browser | - | - | 57 |
| 9 | `pages/students.html` | the directory of students who published a profile | - | - | 10 |
| 10 | `pages/person.html` | one person's published profile | - | - | 6 |
| 11 | `pages/profile.html` | the shared-profile landing: a link a student sent, or their own | - | - | 8 |
| 12 | `pages/roadmap.html` | the roadmap canvas: layers, boxes, arrows, done marks, saved projects, export and import | - | - | 25 |

`provider.html` is a public page on purpose: the top bar's search and the provider directory link to
it with `?id=<slug>`, and `provider-account.js` hides the account band from visitors and from every
other role. The private surface is `GET /provider/me` and the write routes, and those are gated where
they are defined.

### The three working seats, and the provider seat

| # | Page | What it is for | Guard | Gate | Size |
| --- | --- | --- | --- | --- | --- |
| 13 | `pages/student.html` | the student workspace: overview, My Track, roadmap, For You, achievements, messages, CV, settings | `student` | yes | 236 |
| 14 | `pages/employer.html` | the Hiring Hub: postings, applicants, deadlines, messages | `employer` | yes | 291 |
| 15 | `pages/admin.html` | the console: five groups, ten pages, every table in the schema | `admin` | yes | 474 |
| 16 | `pages/provider-settings.html` | the provider seat's settings: profile, the account, the theme | `provider` | yes | 27 |

### Sign in, onboarding and the rest

| # | Page | What it is for | Guard | Gate | Size |
| --- | --- | --- | --- | --- | --- |
| 17 | `pages/auth.html` | sign in, register, forgot a password | - | - | 25 |
| 18 | `pages/reset.html` | set a new password from the emailed link | - | - | 10 |
| 19 | `pages/onboarding.html` | three answers - path, track, skills - that build a first roadmap | - | - | 7 |
| 20 | `pages/cv-match.html` | the CV report: a CV against the catalogue, on the device | - | - | 35 |
| 21 | `pages/invite.html` | accept an invitation to a company account | - | - | 19 |
| 22 | `pages/splash.html` | the first-visit introduction | - | - | 6 |
| 23 | `pages/explore.html` | a redirect stub to `courses.html` | - | - | 3 |
| 24 | `404.html` | page not found, with its styles inline so it renders on any host | - | - | 83 |

The four gated documents are the four rows that state a role: `admin`, `student`, `employer` and
`provider-settings`. `provider.html` states no role and is not gated, which is the deliberate split
described above.

## 3. The browser

`frontend/` is 120 JavaScript modules, 32 stylesheets, 24 pages and 47 top-level data files, served as
files. Nothing is compiled at deploy time except the pages that the layout build generates, and the
one index `deploy.yml` builds before it uploads.

### 3.1 The two shells, and the pages with neither

| Shell | Module | On which pages | What it draws |
| --- | --- | --- | --- |
| Public bar | `frontend/js/site-bar.js` | the catalogue and public pages | the logo, the search box, the account menu, the language and theme controls |
| Workspace header | `frontend/js/shared-shell.js` | the three seats and their sub-pages | the seat's own bar and its dock |
| Neither | - | `auth`, `reset`, `invite`, `onboarding`, `splash`, `404` | each draws its own single-purpose frame |

`scripts/ci/site-bar.js` is the guard: it fails a page that keeps its own copy of the public bar, a
mount without its script, a script without its mount, and more than one mount on one host.

### 3.2 The layout build

`scripts/build/pages.js` generates a page from `layouts/`. At this commit it owns two of the 24 pages,
`pages/invite.html` and `pages/jobs.html`, and `node scripts/build/pages.js --check` fails when a
generated page disagrees with its layout. The other 22 carry their own head, bar and tail, which is
the first entry in section 19.

### 3.3 The modules that decide what a page can do

| Module | What it decides |
| --- | --- |
| `frontend/js/api-config.js` | whether an API is used at all, and which origin |
| `frontend/js/api.js`, `api-data.js`, `api-required.js` | how a call is made, and how a mirror fetch is swapped for it |
| `frontend/js/guard.js` | which page opens for the session's role, and where the wrong role is sent |
| `frontend/js/dock-model.js` | which destinations a role's dock shows |
| `frontend/js/auth.js` | where a sign-in lands, and which pages it may return to |
| `frontend/js/data-cache.js` | what a page keeps between loads |
| `frontend/js/local-api.js` | the browser-only store a static host uses |
| `frontend/js/catalog-store.js` | the catalogue a page holds: rows, favourites, enrolments, onboarding answers |

### 3.4 The page gate, in the browser and on the server

The browser guard is a redirect: it reads the session and sends a role to its own page. The server
gate is a refusal: `backend/middleware/page-gate.js` reads the session cookie, and answers 403 with a
small document naming the account type the page is for. The cookie authenticates the document request
and nothing else; no endpoint acts on it, and `tests/page-gate.test.js` asserts that.

## 4. The API process

One Node process serves the site and answers `/api/v1` on the same port. There is no nginx, no second
service, and no separate frontend deployment.

```
server.js -> app.js -> mode.js -> routes/*.api.routes.js -> lib/ -> db/mysql.js | db/mongo.js | lite/
                             \-> routes/legacy.bridge.js -> the five first-generation routers (/api/*)
```

| File or folder | What it does |
| --- | --- |
| `backend/server.js` | starts the process |
| `backend/app.js` | builds the Express app: trust proxy, CORS, compression, the request log, JSON body limits, the API rate limit, the page gate, static files, `/api/v1`, the legacy bridge, the site's own 404 page, one error handler |
| `backend/mode.js` | resolves `DATABASE_MODE` and mounts the matching layer |
| `backend/routes/*.api.routes.js` | 20 routers, 179 route registrations |
| `backend/cv/router.js` | the six CV routes, mounted before the mode split so they answer with no database |
| `backend/routes/legacy.bridge.js` | anything the current routers do not answer falls through to the five first-generation routers (`auth`, `courses`, `opportunities`, `cv`, `registry`), which answer under `/api/*` |
| `backend/lite/routes.js` | 155 registrations answering the shipped JSON, with `store.js` and `state.js` behind it |
| `backend/middleware/` | `auth.js`, `page-gate.js`, `api-rate-limit.js`, `rate-limit.middleware.js`, `schema-gate.js`, `error.middleware.js` |
| `backend/lib/` | 84 shared modules: row shapes, tokens, job identity, postings, admin scopes, the pipeline helpers |
| `backend/db/` | `mysql.js` pool, `mongo.js` collections and probe, `migrate.js` runner, `migration-plan.js`, `schema-state.js` |

### 4.1 Every route the current routers answer

179 registrations across 20 files, measured by counting `router.get|post|put|patch|delete` in
`backend/routes/*.api.routes.js`. The CV router adds six more, and the legacy bridge still answers the
five first-generation routers under `/api/*`.

| Router | Routes |
| --- | --- |
| `admin.api.routes.js` | 44 |
| `auth.api.routes.js` | 21 |
| `social.api.routes.js` | 15 |
| `data.api.routes.js` | 14 |
| `roadmap.api.routes.js` | 11 |
| `postings.api.routes.js` | 11 |
| `profiles.api.routes.js` | 10 |
| `employers.api.routes.js` | 9 |
| `opportunities.api.routes.js` | 8 |
| `catalog.api.routes.js` | 7 |
| `trust.api.routes.js` | 6 |
| `messages.api.routes.js` | 6 |
| `achievements.api.routes.js` | 5 |
| `health.api.routes.js` | 4 |
| `provider.api.routes.js` | 2 |
| `completions.api.routes.js` | 2 |
| `tracks.api.routes.js` | 1 |
| `media.api.routes.js` | 1 |
| `cv.api.routes.js` | 1 |
| `badges.api.routes.js` | 1 |
| **Total** | **179** |

Four routers carry no `router.*` registration of their own and are mounted through helpers or the
legacy bridge; the count above is of registrations, not of mounted files.

### 4.2 Three data layers, one shape

MySQL, MongoDB and the shipped JSON produce the same row shapes, and the response mappers are shared,
so a page cannot tell which one answered. That is what lets the same frontend run on a laptop with no
database, on the compose stack, and as static files.

| Layer | Mode | Answers |
| --- | --- | --- |
| `routes/*.api.routes.js` + `db/mysql.js` | `full` | the 179 routes above, from MySQL and MongoDB |
| `backend/lite/routes.js` | `lite`, and `auto` with no MySQL | 155 registrations from `frontend/data`, writing into `.data/lite-state.json` |
| `routes/legacy.bridge.js` | both | the five first-generation routers |

A path that genuinely needs a database - reconciliation, the moderation queue, some admin reads -
answers 501 in lite mode with a sentence saying so, rather than pretending to work.

### 4.3 The order a request passes through

`backend/app.js` mounts, in this order: the request log, CORS, compression, the body parsers (with a
larger limit for the achievements router), `apiRateLimit`, the mode-dependent API stack, the page
gate, static files, the legacy bridge, the 404 page, and one error handler.

The API rate limit is `backend/middleware/api-rate-limit.js`: a general per-client limit in front of
the handlers, whose store is chosen in one place so an in-memory store ships and a shared one is a
drop-in. Sign-in keeps its own token bucket in `backend/lib/rate-limit.js`, which is a different shape
on purpose: a bucket has no window boundary to sit on.

## 5. What is gated, and where

The API is the only real gate. Every account route reads the account id from the token and never from
the body or the query. `backend/middleware/auth.js` resolves each request in this order:

1. no `Bearer` header, or a token starting `simulated-token-`, is not a session at all;
2. the token must match a row in `app_sessions` that is neither revoked nor expired;
3. the account's `status` must be exactly `active`; an unreadable status is refused rather than assumed;
4. the account's `admin_scopes` rows are loaded onto the request.

Then `requireAuth` answers 401 without a session, `requireRole(...)` answers 403 for the wrong role, and
`adminScope(scope)` answers 403 for an administrator without that grant. An administrator holding no
scopes holds no permissions: the empty list is refused, never read as "all of them".

Refusals carry one shape, from `backend/lib/failures.js`: the same keys, a code for the client and a
sentence for the person, in full mode and in lite mode alike.

| Where a role is decided | The file | What it decides |
| --- | --- | --- |
| API | `backend/middleware/auth.js` | what a session may call |
| Server-rendered documents | `backend/middleware/page-gate.js` | which four pages are refused outright |
| Browser | `frontend/js/guard.js` | which page opens, and where the wrong role is sent |
| Dock | `frontend/js/dock-model.js` | which destinations a role's dock shows |
| Sign-in landing | `frontend/js/auth.js` | where a sign-in lands and which pages it may return to |

Five files, one role vocabulary. `tests/page-gate.test.js` holds the two server-side copies together,
and `tests/roles.test.js` holds the client-side ones.

## 6. The stores and the shipped dataset

There are three stores, and the product reads all three.

### 6.1 MySQL, the relational side

The 50 tables and 2 views of section 7, behind `backend/db/mysql.js` (a `mysql2` pool). Every row the
account, catalogue, roadmap, achievement, message and admin surfaces read in `full` mode comes from
here. `backend/db/schema-state.js` reports what the live database has applied against what the
manifest expects, and `GET /api/v1/health/schema` is its endpoint.

### 6.2 MongoDB, what is not relational

`backend/db/mongo.js` opens six collections for the application:

| Collection | What it holds |
| --- | --- |
| `course_details` | the long course document a detail page reads, beyond the row in MySQL |
| `course_localizations` | the Arabic localisation blob |
| `message_threads` | the thread document |
| `event_log` | application events |
| `saved_searches` | a student's saved searches |
| `taxonomies` | the taxonomy documents |

The collector keeps its own: `scripts/ingestion/reverse-api-ingestion.js` writes `courses`,
`opportunities` and `ingestion_logs`, and `backend/sync/` writes `sync_log`. MySQL also has a `courses`
table and a `message_threads` table; the relational copy is the one the API reads, and the Mongo copies
are the collector's record and the run log. That overlap is entry 3 in section 16.

The health probe builds its own client with a shorter timeout (`MONGO_PROBE_TIMEOUT_MS`, default
1500 ms) than the application client's five seconds, because the Kubernetes readiness probe waits five
seconds: a probe that waited out the driver's default made the pod flap at exactly that boundary.

### 6.3 The shipped dataset, which is what a static host serves

`frontend/data/` holds 47 JSON files at the top level plus four generated directories:

| Path | Files | What it is |
| --- | --- | --- |
| `frontend/data/*.json` | 47 | the catalogue, its index, providers, opportunities, jobs, counts, covers, logos, maps, tracks |
| `frontend/data/course-shards/` | 128 | one shard of course rows per bucket, so a detail page fetches one file |
| `frontend/data/descriptions/` | 256 | course descriptions, split so a page loads only what it shows |
| `frontend/data/job-descriptions/` | 64 | the same for postings |
| `frontend/data/provider-shards/` | 256 | the same for providers |

The largest files, measured on disk at `561bbb49`:

| File | Size | Rows |
| --- | --- | --- |
| `courses-catalog.json` | 37 MB | 34,589 catalogue courses |
| `catalogue-index.json` | 15 MB | the index the pages read to search without loading the catalogue |
| `jobs-live.json` | 3.6 MB | 2,264 postings |
| `card-images.json` | 3.0 MB | the image map the cards draw from |
| `provider-connectors.json` | 3.0 MB | the connector registry and its health |
| `providers.json` | 2.1 MB | 5,476 providers |

That first row is the price of the static deployment: a visitor on the published site downloads the
catalogue to search it in the browser, because there is no server to search it for them. The API has a
working full-text search (`GET /api/v1/search`); the pages filter the array they already loaded. The
`catalogue-index.json` added since V12 is the mitigation, not the cure.

### 6.4 The figures the site prints about itself

`frontend/data/counts.json`, dated `2026-12-24` and written by the export
(`scripts/export/frontend-data.js`), checked by `scripts/ci/verify-data-counts.js`, which recomputes
every number from the files and fails when they disagree:

| Figure | Value | What it counts |
| --- | --- | --- |
| `courses` | 35,046 | everything the catalogue holds, including the 457 hand-added rows |
| `catalogueCourses` | 34,589 | what a collector fetched |
| `handAddedCourses` | 457 | rows an administrator added by hand |
| `providers` | 5,476 | providers in the registry |
| `providersWithCourses` | 1,262 | providers that own at least one course |
| `providersNamedByCourses` | 1,285 | provider names the course rows carry |
| `trackFamilies` | 31 | the track families |
| `internships` | 307 | internship rows |
| `jobs` | 2,264 | postings, of which `jobsAtsFeed` is 2,263 and `jobsPageChecked` is 1 |
| `logos` | 2,000 | provider marks |
| `countries` | 193 | countries the catalogue reaches |
| `guidedProjects` | 161 | guided projects |
| `localisations` | 1,757 | Arabic localisations |

`docs/architecture/data-figures.md` maps each printed figure to the file it is counted from, and
`figure-sources.md` lists the commands.

### 6.5 The same data, twice

Most of what a page shows can arrive two ways, and which one it is decides what the page can do:

| Data | Mirror file | API path |
| --- | --- | --- |
| Courses | `data/courses-catalog.json`, `data/catalogue-index.json` | `GET /courses?page=&limit=` (max 200 a page), `?all=1` |
| Course detail | `data/course-shards/NNN.json` | `GET /courses/:id` (adds the MongoDB document) |
| Providers | `data/providers.json` | `GET /providers` |
| Jobs | `data/jobs-live.json` | `GET /jobs` |
| Opportunities | `data/opportunities.json` | `GET /internships`, `GET /opportunities` |
| Counts | `data/counts.json` | `GET /stats` |

The mirror is not a cache: it is the shipped copy, and `frontend/js/api-data.js` swaps the API in for a
mirror fetch when one is configured, in the shape the page already expects. A page that looks right
with no server can still disagree with the API, which is why the count guards exist (section 17).

## 7. The data model

50 tables and 2 views, 594 columns, 56 foreign-key columns across 61 relations, built by 77 migration
files. `backend/db/migrate.js` also creates `schema_migrations` itself, so a live database holds 53
objects and a count of "what the migrations leave" is 52.

The sentence to use, and the only one this document quotes:

> **50 tables and 2 views, which is 52 objects, and 53 in a live database once the migrator's own
> `schema_migrations` is counted.**

### 7.1 How the schema is built

| Thing | Where it is | The rule |
| --- | --- | --- |
| The migrations | `database/mysql/{core,provider,employer,student,admin}/` - 20, 15, 11, 24 and 7 files | a file is never renamed, even when it moves between folders |
| The order | `database/mysql/manifest.json`, 77 entries, `seq` 1 to 77 | **the manifest is the schedule, the folders are a taxonomy.** Nothing sorts by file name |
| The runner | `backend/db/migrate.js` | applies each file in manifest order, writes one `schema_migrations` row per applied file, keyed on the file name |
| The ownership map | `database/mysql/tables.json` | which role folder owns each table and view, by the role that reads and writes the row, not the file that created it |
| The drawing | `docs/architecture/erd.puml`, generated by `tools/make-erd.py` | regenerated from the same replay, so it cannot drift unless someone forgets to rerun it |

The manifest is deliberately not numeric: `seq` 74 is `student/071_roadmap_folders.sql` and it runs
after `seq 73` (`student/073_achievement_course.sql`), because the file was written later than the
number in its name suggests. A reader who sorts by file name gets a different order from the one the
runner uses.

Ownership, as `tables.json` states it (53 entries, `schema_migrations` and the two views included):

| Folder | Objects | Which |
| --- | --- | --- |
| core | 14 | `account_media`, `accounts`, `app_password_resets`, `app_sessions`, `app_users` (view), `message_reactions`, `message_threads`, `messages`, `notifications`, `roles`, `schema_migrations`, `seed_runs`, `sessions`, `users` (view) |
| provider | 12 | `arabic_courses`, `connector_sources`, `course_attributes`, `course_completions`, `course_listings`, `course_skills`, `courses`, `courses_catalog`, `provider_connector_runs`, `provider_connectors`, `providers`, `skill_index` |
| employer | 7 | `employer_invitations`, `employer_members`, `employer_postings`, `internship_skills`, `internships`, `job_skills`, `jobs` |
| student | 13 | `applications`, `completion_verifications`, `cv_files`, `follows`, `for_you_renders`, `opportunity_applications`, `profile_publications`, `saved_items`, `student_achievements`, `student_course_enrollments`, `student_skills`, `student_profiles`, `user_roadmaps` |
| admin | 7 | `admin_head_transfers`, `admin_scopes`, `moderation_queue`, `record_verifications`, `reports`, `service_actions`, `verification_runs` |

### 7.2 The seven packages the drawing groups them into

The ERD's own packages, counted from the generated source:

| Package | Entities | What it covers |
| --- | --- | --- |
| Identity and access | 13 | `accounts`, the two views over it, roles, admin scopes and headship, sessions and password resets, student profiles, account media, CV files, published profiles, achievements |
| Catalogue | 12 | providers, the connector registry, courses and what hangs off a course, the skill index, the Arabic mirror, completions, the catalogue copy, enrolments, completion verifications, service actions |
| Opportunities | 8 | internships and jobs with their skills, employer postings, employer members and invitations, opportunity applications |
| Learner activity | 6 | applications, follows, saved items, roadmaps, For You renders, earned skills |
| Messaging and trust | 7 | threads, messages, reactions, reports, the moderation queue, notifications, seed runs |
| Provider connectors | 3 | the connector registry, its runs, and the sources it reads |
| Record verification | 2 | verification runs and the records they produce |
| Views | 2 | `app_users` and `users`, read over `accounts` |

### 7.3 Two generations of the identity table

`database/mysql/core/016_accounts.sql` creates the one account table by **renaming** the old `app_users`
to `accounts`, then exposing `app_users` and `users` as views over it, so code written against either
older shape keeps working. Two consequences worth knowing:

- A count that follows only `CREATE TABLE` misses `accounts` entirely and draws it as an empty box.
  That is the defect `tools/count-schema-objects.py` exists to catch, and the reason it prints
  `the drawing matches the migrations` after the counts.
- `provider/030_provider_accounts.sql` extended `accounts.role` to a fourth value, `provider`, and
  deliberately leaves provider rows out of the legacy `users` view: the view maps role with
  `CASE admin 3, employer 2, ELSE 1`, and a provider would have read as a student.

### 7.4 The tables added since V11

Two tables have been added since V11 drew 48: `student_skills` (migration 067, 17 December) and
`for_you_renders` (migration 072, 23 December). The second records what a For You render showed and
which profile produced it, so a recommendation can be explained after the fact.

### 7.5 Counting, and the four answers this repository used to give

`docs/architecture/HOW-TO-COUNT-THE-SCHEMA.md` is the record. The rule: replay the migrations in
manifest order, count `CREATE TABLE` as a table, `CREATE VIEW` as a view, `DROP TABLE` as a removal,
and `RENAME TABLE` as a move that keeps its kind; report `schema_migrations` separately, because the
migrator makes it, not a migration.

Run at `561bbb49`, the script prints:

```
migrations replayed: 77
tables: 50
views:  2  ['app_users', 'users']
objects the migrations leave (tables + views, WITHOUT schema_migrations): 52
objects in a live database (WITH schema_migrations):                        53

erd.puml declares 53 entities, 53 of them distinct
  the drawing matches the migrations
```

## 8. Ingestion and enrichment

One scheduled run fetches the catalogue and commits it. There is no orchestrator service: the schedule
is a cron in the workflow and the workflow runs the stages as ordered steps.

### 8.1 The run, step by step

`.github/workflows/daily-catalog-sync.yml`, `cron: '0 4 * * *'` plus `workflow_dispatch`. The job is
one `sync-catalog` job of 40 named steps:

| # | Step | # | Step |
| --- | --- | --- | --- |
| 1 | Checkout Repository | 21 | Re-check every card image URL |
| 2 | Setup Node.js 20 | 22 | Rebuild the card image map from those verdicts |
| 3 | Install Backend Dependencies | 23 | The built map is a shape the packer can pack |
| 4 | Install Dependencies | 24 | Pack the card image map |
| 5 | Which day this run is checking | 25 | The client's card map is the record it copies |
| 6 | Today's Coursera link check, from the cache when a re-run already paid for it | 26 | Internship seed rows must not be course pages |
| 7 | Write today's Coursera link check | 27 | The fetch and the database must agree |
| 8 | Run Multi-Provider Ingestion Pipeline | 28 | The shipped data must match the database |
| 9 | Refresh live jobs board | 29 | Hand-added link health |
| 10 | Fetch provider catalogues | 30 | Internship postings the boards have taken down |
| 11 | Stop if the fetch fell below the floor | 31 | Job postings the boards have taken down |
| 12 | Merge the cards the registry says are one course | 32 | Write this run's record |
| 13 | Copy the fetched tree aside for the comparison | 33 | Settle every file derived from the data |
| 14 | Build the schema | 34 | Every card photograph is asked for at card size |
| 15 | Seed the database from what the fetch wrote | 35 | Every row the index names is a row a shard can complete |
| 16 | Export the projection from the database | 36 | The derived files are what the catalogue produces |
| 17 | The fold declaration matches what the export dropped | 37 | Verify data counts before committing |
| 18 | Prune the duplicate entries the export has shipped | 38 | Move the floor to what this run shipped |
| 19 | Re-measure the unbacked rows | 39 | The repository's own tests pass on this tree |
| 20 | Rebuild the provider connectors and the coverage totals they carry | 40 | Keep the built tree |

The shape those steps describe:

```
registry -> connectors -> normalizer -> gate -> dedupe -> publish -> export -> derive -> guard -> commit
```

| Stage | Where it lives | What it does |
| --- | --- | --- |
| Source registry | `database/registry/providers/providers.json`, `BOARDS[]` in `scripts/ingestion/ats-jobs-ingestion.js`, `VERIFIED_INTERNSHIP_SOURCES[]`, `CANONICAL_OPEN_COURSES[]` | which providers and boards are read, and which are paused |
| Connectors | `scripts/ingestion/reverse-api-ingestion.js`, `scripts/ingestion/ats-jobs-ingestion.js`, `scripts/ingestion/run-providers.js`, `scripts/ingestion/providers/` | one reader per source family, each with its own paging and failure mode |
| Normalizer | `backend/lib/shapes.js` (`toRow`, `makeRow`) | one row shape for every source; a field the source does not state is left empty, never filled in |
| Gate | the HTTP 200 and image checks, `isSoft404()`, `isGenuineInternshipTitle()`, `scripts/ingestion/lib/page-identity.js`, `scripts/ci/verify-seed-kinds.js` | a record that fails is counted and dropped, never published |
| Dedupe | `normaliseUrl()`, `slugOfUrl()`, `backend/lib/job-identity.js`, `scripts/ci/course-merges.js` | one posting, one canonical URL, one row |
| Publish | the write block in `reverse-api-ingestion.js`, then `npm run migrate` and the seed | the database is built from what the fetch wrote |
| Export | `npm run data:export` (`scripts/export/frontend-data.js`) | every catalogue copy in one run |
| Derive | `scripts/build/rebuild-derived.js` | the files that are derived from the catalogue, rebuilt in the same run |
| Guard | `data-floor.js`, `data-diff.js`, `data:check`, `verify-data-counts.js`, `verify-unbacked-rows.js`, `verify-client-map.js` | nothing is committed unless every step is green |
| Commit | the last step | one commit, with the run report kept as an artifact when a step fails |

There is no model call anywhere in this path. Every field is read from the source or left empty.

### 8.2 What a run rebuilds because the catalogue moved

These files are derived from the catalogue, and not one of them is written by the fetch or by the
export:

| Derived file | Written by | What it is |
| --- | --- | --- |
| `frontend/data/course-shards/` | `scripts/build/course-shards.js` | the one row a detail page fetches, keyed by course id |
| `frontend/data/catalogue-index.json` | the index build in `scripts/build/` | the index the pages search instead of loading 37 MB |
| `frontend/data/skill-courses.json` | `scripts/build/skill-courses.js` | for each skill, the course the catalogue offers for it, or "none" |
| `frontend/data/cv-index.json`, `frontend/js/cv-engine.js` | `scripts/build/build-cv-index.js` | the index the CV matcher reads, and the browser copy of the matcher |
| `frontend/data/earth-pins.json` | `scripts/build/earth-pins.js` | the globe's pins and the provider totals they are counted from |
| `frontend/data/track-ladders.json` | `tools-roadmap/build.py` | the 31 ladders, every step naming a course id and copying that row's own title and provider |
| `frontend/data/course-instructors.json` | `scripts/ingestion/coursera-instructors.js` | who teaches each Coursera course |
| `frontend/data/provider-shards/` | `scripts/build/provider-shards.js` | the provider shards a provider page fetches |
| `frontend/data/card-images.json` | `scripts/build/card-images.js` | which image a card may show |

`scripts/build/rebuild-derived.js` exists because on 15 December a run rewrote the catalogue and
committed a tree that thirteen of the repository's own tests rejected: shards still describing the
previous catalogue, `skill-courses.json` and `cv-index.json` still carrying 11 December's date, the
globe's pins counting 5,347 providers against 5,372.

### 8.3 What a run reads over the network, and what protects a source

Everything is plain HTTP through node's own `http`/`https` in `scripts/ingestion/providers/lib/http.js`:
one helper that follows up to four redirects, retries three times with a 750 ms backoff and times out
at 20 seconds. Pages are parsed with cheerio plus the schema.org `JobPosting` block when a page
publishes one. A headless browser exists as the second tier for pages the HTTP tier marks unreadable,
and it is measured rather than assumed: on 30 live posting pages across 9 ATS hosts, the first tier
produced the same 18 records in 3.2 s that the second produced in 37.9 s, and the second was needed on
2 of the 30.

Nothing is fetched behind a login, and no source is read by signing in. If a board starts requiring
authentication, its postings stop arriving rather than being worked around.

What protects a provider from the link-health passes is not a rate limit but the mass-dead guard: when
a host's refused rows exceed a quarter of its own rows or 20, whichever is smaller, the pass writes
nothing, keeps last night's verdicts and fails loudly.

### 8.4 What it refuses to publish

- **A page must be about the row it fills.** `scripts/ingestion/lib/page-identity.js` checks the row's
  title, provider and canonical URL against the page's title, headings, canonical link and the URL
  that answered. A page whose words say nothing about the row is refused, and the refusal is recorded
  with the row id and the URL.
- **An image must belong to the page the record points at**: the page's own site, an address that
  names it, or a CDN recorded for that site in `database/registry/image-cdns.json`.
- **A row is a course, an internship or a job by the list it arrived on**, not by anything inside it.
  `scripts/ci/verify-seed-kinds.js` asks the page behind every internship seed row whether it reads
  like a course page; a finding stops the run.
- **A fetch that drops rows fails loudly and leaves the shipped files alone.** `data-floor.js` holds a
  floor per file and refuses a run that falls below it, and `data-diff.js` compares what the fetch
  wrote with what the database holds.

### 8.5 Enrichment, images and the Arabic mirror

| Piece | Where | What it does |
| --- | --- | --- |
| Course enrichment | `scripts/enrichment/` (`build-course-enrichment.js`, `apply-course-enrichment.js`, `recompute-course-skills.js`, `build-track-skills.js`, `coverage.js`, `read-course-pages.js`), registry `database/registry/course-enrichment.json` | reads a course's own page for the fields the feed does not carry, and writes only what the page states |
| Skills | `backend/lib/course-enrichment.js`, `backend/lib/skill-prune.js`, `skill_index`, `course_skills` | the vocabulary a course is tagged with, and the index the CV matcher and the roadmap read |
| Card images | `scripts/build/card-images.js`, `check-card-images.js`, `scripts/covers/`, registry `image-cdns.json`, `covers.json`, `card-images-stored.json` | which image a card may show, and from where |
| Provider marks | `scripts/logos/` (`build-logo-pairs.js`, `apply-mark-verdicts.js`, `png-mask.js`), `database/registry/company-logo-sources.json` | a provider's logo and wordmark, cut and paired |
| Arabic mirror | `frontend/data/courses-arabic.json`, `backend/lib/arabic-names.js`, migration `070` | Arabic course titles and Arabic name folding, so a search for هنا finds هناء |

### 8.6 The schedule, and the two gates that changed it

The cron is `0 4 * * *`. It was commented out from 13 to 15 December while two conditions were fixed,
and the file records why. Two rules about it have changed since V12 and both are in the code:

- The floor's no-loss comparison now allows the larger of 25 rows and 2 percent, and prints the
  shortfall every run whether it continues or not. On 23 December run 49 fetched 34,444 courses
  against a floor of 34,454 - ten rows, three hundredths of a percent - and the night stopped before
  the catalogue could be written. `--exact` did not move: on a committed tree the floor is the count,
  and no tolerance belongs there.
- The record a run leaves is dated by the catalogue's own generation stamp
  (`database/registry/catalogue-generation.json`), not by `counts.json`, which only moves when a run
  commits and is therefore older than the file it is compared with.

## 9. The catalogue end to end

This is the first of the three flows in section 15, told at the level of the files rather than the
stages.

```
provider feed ──> connector ──> normalizer ──> gate ──> dedupe ──> registry copy
                                                             │
                                    MySQL  <── seed ──────────┘
                                      │
                                      └── export ──> frontend/data/courses-catalog.json
                                                              │
                                                    card on courses.html
```

| # | What happens | The file | What it decides |
| --- | --- | --- | --- |
| 1 | a source is chosen | `database/registry/providers/providers.json`, `BOARDS[]` | which feeds are read, and which are paused |
| 2 | the feed is fetched | `scripts/ingestion/providers/`, `reverse-api-ingestion.js`, `ats-jobs-ingestion.js` | paging, retries, per-board caps |
| 3 | a row is shaped | `backend/lib/shapes.js` | one row shape; a field the source omits stays empty |
| 4 | the row is checked against its page | `scripts/ingestion/lib/page-identity.js` | whether the page is about this row |
| 5 | duplicates are folded | `backend/lib/catalogue-identity.js`, `scripts/ci/course-merges.js` | one course, one row |
| 6 | the corrections list is applied | `database/registry/course-corrections.json`, `backend/lib/catalogue-copies.js` | which rows a page check removed, and they stay removed |
| 7 | the registry copy is written | `backend/lib/catalogue-copies.js` → `database/registry/courses-catalog.json` | the harvest's own copy, full description text |
| 8 | the schema is built | `backend/db/migrate.js`, `database/mysql/manifest.json` | the 50 tables |
| 9 | the rows are seeded | `backend/seed/seed.js` | upsert by `external_id`, then `pruneMissing` deletes every row this run did not name |
| 10 | the projection is exported | `scripts/export/frontend-data.js` | the shipped copy, card excerpt text, shards and index |
| 11 | the copies are compared | `backend/lib/catalogue-copies.js` (`copyDisagreements`) | the export refuses to leave a sibling copy holding a course it does not |
| 12 | the counts are written | `scripts/export/frontend-data.js` → `frontend/data/counts.json` | the figures the site prints |
| 13 | the guards run | `scripts/ci/data-floor.js`, `verify-data-counts.js`, `shipped-course-count.js` | whether the tree may be committed |
| 14 | a page reads a row | `frontend/js/catalog-store.js`, `frontend/js/courses.js` | which array the card comes from, mirror or API |
| 15 | the card is drawn | `frontend/js/card-identity.js`, `card-images.js`, `opportunities.js` | the card's identity, its picture, its labels |

The seed's removal rule is the one line worth quoting, because it is where a row actually disappears:
`pruneMissing(table, externalIds)` reads every row of the table and deletes those whose key this run
did not name. It runs for `providers` (keyed by slug), `courses`, `internships`, `jobs` and
`arabic_courses`. A night that fetches fewer rows therefore deletes rows, which is exactly why the
floor guard runs before the seed and not after it.

Between step 6 and step 10 there is a disagreement that the code names rather than hides: the registry
copy and the shipped copy carry different description text (the harvest's full text, the card's
excerpt), so they are written by different producers on purpose. `copyDisagreements()` is what the
export asks before it writes.

## 10. Accounts, roles and permissions

Four account types, one session mechanism, seven admin scopes, and a second permission model inside
an employer account.

### 10.1 The four roles

| Role | What it is | Its page |
| --- | --- | --- |
| `student` | the person the product is for: browse, save, plan, apply | `pages/student.html` |
| `employer` | publishes postings and screens applicants, as a company seat | `pages/employer.html` |
| `admin` | the console, behind seven named permissions | `pages/admin.html` |
| `provider` | a course provider's own seat, bound to one provider slug | `pages/provider.html`, `pages/provider-settings.html` |

`accounts.role` is an ENUM of those four. The `provider` value came with
`database/mysql/provider/030_provider_accounts.sql`, which also added `accounts.provider_slug` and
extended `messages.sender_role`, and it leaves provider rows out of the legacy `users` view on purpose
(section 7.3).

### 10.2 The seven admin scopes, and where each one gates

`backend/lib/admin-scopes.js` is the one list:

`approve_posts`, `moderate_reports`, `answer_support`, `manage_users`, `manage_catalogue`,
`view_numbers`, `manage_settings`.

Where they gate, counted from the routes at this commit:

| Scope | Routes that require it | Where |
| --- | --- | --- |
| `manage_catalogue` | 33 | `admin.api.routes.js`: courses, providers, connectors, verifications, sources, sync, services, the whole pipeline control |
| `manage_users` | 8 | `/admin/users` and its role, scope, status, head and delete paths, `/admin/team`, `/admin/applications` |
| `approve_posts` | 2 | `postings.api.routes.js`: `GET /approvals`, `PATCH /approvals/:id` |
| `moderate_reports` | 1 | `GET /admin/reports` |
| `answer_support` | 1 | `POST /admin/notifications` |
| `view_numbers` | 1 | `GET /admin/stats` |
| `manage_settings` | 1 | `GET /auth/dev-mailbox` |

That is 47 scoped routes, and all 44 routes in `admin.api.routes.js` carry one. An administrator
holding no scopes holds no permissions: the empty list is refused, never read as "all of them". The
console hides every section the account does not hold, and the API refuses the section's routes as
well, so a hidden control is not a 200.

### 10.3 The employer's own permission model

An employer account is a company with seats, not a single user. `backend/lib/employer-membership.js`
holds the one list of what a seat may do, and three readers use it: the routes (through
`requireCompanyPermission`), the team screen (which draws its role control and disabled buttons from
it), and the tests.

| Seat role | May |
| --- | --- |
| `owner` | everything, including the team: `company.read`, `team.manage`, `postings.manage`, `applicants.decide` |
| `manager` | the hiring: `company.read`, `postings.manage`, `applicants.decide` |
| `screener` | the queue: `company.read`, `applicants.decide` |

A seat is a row in `employer_members`; an invitation is a row in `employer_invitations` with the role
it will grant, who sent it, and who accepted it. Every employer query keys on the company id, never on
the id of the person making the request, so a seat cannot read another company by changing a parameter.

### 10.4 Where a role is decided, and what closed since V11

Five files decide what a role may do, and all five know the provider exists: `auth.js` (API),
`page-gate.js` (four documents), `guard.js` (browser), `dock-model.js` (dock), `auth.js` (landing).
The four inconsistencies V11 listed are closed in code, and the provider settings page is the gate's
fourth document, which was the one gap V12 closed on the day it wrote it.

## 11. The admin console

One page, `pages/admin.html`, 474 KB, behind `admin` in both gates. It is five groups and ten pages,
drawn from one list.

| Group | Pages |
| --- | --- |
| Platform | Overview, Attention, Charts, Pipeline |
| People | People, Approvals |
| Content | Catalog & Providers, Reports |
| Support | Messages |
| Account | Settings |

`frontend/js/admin-groups.js` owns that list, and the bar each group carries is drawn into every member
page from it, so the five cannot drift apart. A group with a single destination draws no bar: a bar
that switches between one page is a title band, not a switch.

| Module | What it draws |
| --- | --- |
| `admin-groups.js` | the five groups and their bars |
| `admin-accounts.js` | the people table, roles, scopes, head transfer |
| `admin-perms.js` | the scope editor |
| `admin-catalogue-views.js`, `admin-cat-pages.js` | the catalogue tables and their pages |
| `admin-pipeline.js` | the pipeline control: steps, guards, connections, the GitHub run, start, stop, review |
| `admin-services.js`, `admin-health.js`, `admin-health-report.js` | the services block, the health block, the health report |
| `admin-stats-live.js`, `dash-charts.js`, `dash-viz.js`, `dash-vocab.js` | the figures and their charts |
| `admin-export.js` | the CSV export |
| `approvals.js`, `messages.js` | the shared approval queue and the message surface |

**The pipeline control.** The console can run the catalogue pipeline from the browser instead of
waiting for the cron: 14 routes under `/admin/pipeline` (verify, source, steps, run, walk, run status,
stop, review, guards, connections, the GitHub run, its jobs and its log), all behind
`manage_catalogue`, backed by `backend/lib/pipeline-{runner,steps,guards,connections,github}.js` and
`data-pipeline.js`. A run started there records what it answered, which is what the
`Record what the pipeline answered [skip ci]` commits in the history are.

What the console does not do: it does not edit a course's content (it sets visibility), it does not
read student-to-student messages unless they were reported, and it does not create accounts except
through the provisioning form on the sign-in page.

## 12. The CV engine

The CV feature is deterministic. The same text always produces the same profile, the same score and the
same order of results, which is what makes the answer explainable to the person who uploaded the file.
No model provider is called in the analysis.

| File | What it does |
| --- | --- |
| `backend/cv/router.js` | the routes, the upload handling, the size limit |
| `backend/cv/text.js` | extracts text from a PDF or a DOCX (`pdf-parse`, `mammoth`), normalises it, enforces `MAX_BYTES` |
| `backend/cv/source.js` | loads the catalogue rows the match runs against: courses, internships, jobs, skills |
| `backend/cv/match.js` | scores the text against the catalogue's own skill vocabulary |
| `backend/cv/analyse.js` | turns the match into the report: skills found, skills missing, postings that fit |
| `backend/cv/sample.js` | the sample CV the page offers, so the feature can be tried with no file |
| `database/mongodb/ats_keywords.json` | the curated ATS lexicon that extends the built-in track keywords |
| `frontend/js/cv-engine.js`, `cv-text.js`, `cv-match.js` | draw the report in `pages/cv-match.html` |

Six routes in the CV router: `POST /cv/analyze`, `POST /cv/analyze/stream`, `GET /cv/sample`,
`GET /cv/sample.txt`, `POST /cv/parse-keywords`, `GET /cv/ats-keywords`. They are mounted twice in
`backend/app.js`, once inside each mode's stack, because they work with no database at all and must
answer in `lite` mode from the shipped dataset. `POST /cv/generate` in `cv.api.routes.js` is the
seventh, and the only endpoint in the product that can call a model, and only when `GEMINI_API_KEY` is
configured; without the key it returns a fixed template. Nothing in the nightly pipeline uses it.

The five tracks it reads: `ai-deeplearning`, `cybersecurity`, `cloud-devops`, `fullstack-web`,
`data-science`, each with its own keyword list in `backend/cv/router.js`, extended by the curated ATS
lexicon.

What to watch: the analysis is only as good as the catalogue's skill vocabulary. A skill the catalogue
does not carry cannot be found in a CV, so a gap in the catalogue reads as a gap in the person.

## 13. Build, deploy and the nine workflows

Four ways to run the same code. One of them is the deployment; the others exist so the thing can be
demonstrated and tested.

| Shape | What runs | Where it is defined |
| --- | --- | --- |
| One container | the app serves the site and `/api/v1` on one origin, against MySQL and MongoDB | `Dockerfile`, `docker-compose.yml` |
| Static files | `frontend/` alone, no API: the catalogue works, the account surfaces say they are read-only | `.github/workflows/deploy.yml` |
| Kubernetes | the same stack as manifests, never applied to a cluster | `deploy/k8s/` |
| A plain machine | `npm start` (auto), `npm run start:full`, `npm run start:lite` | `package.json` |

### 13.1 The image and the compose stack

`Dockerfile` is the only image file in the repository, and it is two stages: a dependency stage that
proves `mysql2` and `mongodb` actually load before the image is called built, and a runtime stage on
`node:20-alpine` running as the unprivileged `hyt` user. `scripts/docker/docker-entrypoint.sh` waits for both
databases, migrates, seeds on first boot, then serves.

| Service | Image | Port | Notes |
| --- | --- | --- | --- |
| `app` | built from `Dockerfile` | 3000 | waits for both health checks, then serves the site and the API |
| `mysql` | `mysql:8.0.36` | 3306 (`MYSQL_PORT_PUBLISHED`) | volume `mysql-data` |
| `mongodb` | `mongo:7.0.14` | 27017 (`MONGO_PORT_PUBLISHED`) | volume `mongo-data` |

The container refuses to start unless `DATABASE_MODE=full`: the image exists to serve the database, not
the shipped dataset. `npm run start:lite` on a checkout is the way to run the dataset-only demo.

### 13.2 Kubernetes

`deploy/k8s/` holds nine manifests and a README: namespace, config map, secret template, MySQL,
MongoDB, the app (2 replicas), an optional ingress, an ingestion CronJob and a migrate-and-seed Job.
Nothing in the folder has been applied to a cluster, there is no cluster and no `kubectl` where they
were written, and the README says exactly that. They are checked mechanically (YAML parses, every
referenced name, port and env key resolves), not by running them. The folder moved from `k8s/` to
`deploy/k8s/` since V12, which is why V12's path no longer resolves.

### 13.3 The variables that change behaviour

Every name is read by `backend/config/env.js`.

| Variable | Why it matters |
| --- | --- |
| `DATABASE_MODE` | `full`, `lite` or `auto`; the one switch between the database and the shipped dataset |
| `PUBLIC_ORIGIN` | the only thing a password-reset link is built from. Unset means no reset mail is sent, and the app says so at boot |
| `TRUST_PROXY` | off by default. On, `X-Forwarded-Host` and `X-Forwarded-For` are believed |
| `ALLOWED_ORIGINS` | blank allows the host the request arrived on and nothing else |
| `TOKEN_SECRET`, `TOKEN_TTL_SECONDS`, `BCRYPT_ROUNDS` | token signing and session lifetime; the session row in MySQL is what actually authenticates |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | required by the compose stack, no default |
| `DEMO_PASSWORD` | the seeded demo accounts. Unset in a deployment, the seed generates one and prints it once |
| `GEMINI_API_KEY` | optional, used only by `POST /api/v1/cv/generate` |
| `MONGO_PROBE_TIMEOUT_MS` | the health probe's own timeout, 1500 ms by default |
| `LITE_STATE_FILE` | where lite mode keeps its state; `.data/lite-state.json` by default |

### 13.4 The nine workflows

| Workflow | Trigger | What it does |
| --- | --- | --- |
| `ci.yml` | push to main, pull request, dispatch | 14 jobs: which paths changed, code standards, the security audit, six Playwright shards, the unsharded browser suites, the browser gate, the suite wiring, the node suite, team metrics, the quality gate, the data path, the migration manifest check, full-mode boot |
| `deploy.yml` | push to main touching `frontend/**` or `database/**`, dispatch | verifies the data counts, builds the catalogue index, stamps asset versions, uploads the Pages artifact, deploys the static site |
| `daily-catalog-sync.yml` | `cron 0 4 * * *`, dispatch | the 40-step collector of section 8, ending in one commit |
| `page-verify.yml` | push to main touching `frontend/**`, dispatch | every page in a real browser |
| `stack-smoke.yml` | push to main touching `backend/**`, `database/**`, `frontend/**` | `docker compose` end to end: health reports both databases, the seeded counts answer |
| `team-metrics.yml` | dispatch | regenerates the team metrics document |
| `sprint-monitor.yml` | `cron 0 8 * * *` | the sprint deadline monitor |
| `check-status.yml` | `workflow_run` completed on CI | records the check results in `frontend/data/check-status.json` |
| `commit-identity.yml` | push, pull request | refuses a commit authored or committed by an address no account stands behind |

`check-status.yml` exists because the job that wrote the status used to be the last job of `ci.yml`,
and it pushed to main while the run that produced the answer was still in flight: every push to main
cancelled the run in progress, so the workflow raced itself and no `ci.yml` run on main completed after
09:07 on 23 December. The write now happens after the run finishes, triggered by the run finishing, so
the run that measures never moves the tree it measured.

## 14. The tests and the guards

Two runners and a set of guards. The guards are the part that matters most: they are what stops a
plausible file from being wrong in a way no test would notice.

### 14.1 The node suite

`npm test` runs `scripts/test/run-tests.js`, which reads `tests/test-list.txt` - 338 test files, one path
per line, sorted - and runs them as one `node --test --test-force-exit --test-timeout=60000`
invocation, then 18 data and generated-file checks, then `tests/run-api-if-databases.js`.

| Thing | Count | Where it comes from |
| --- | --- | --- |
| test files listed | 338 | `tests/test-list.txt` |
| test files on disk | 360 | `tests/*.test.js` |
| excluded with a reason | 22 | `EXCLUDED` in `tests/test-suite-wiring.test.js`, every one of them needing a live database |
| data checks after the tests | 18 | `CI_STEPS` in `scripts/test/run-tests.js` |

The list is a file rather than one long line in `package.json` because two branches that each added a
test both edited that line, and one merge resolved it by dropping an entry: `tests/one-deploy.test.js`
sat on disk for a day never running. `tests/test-suite-wiring.test.js` reads the same file, so a name
in the list is a name that runs, and a test file on disk that is neither listed nor excluded with a
reason fails the suite.

The 18 checks, in the order the runner runs them:

| Check | What it holds |
| --- | --- |
| `verify-data-counts.js` | `counts.json` against the files it counts, and the catalogue copies against each other |
| `verify-provider-links.js` | a provider's own links |
| `data-floor.js --no-loss`, `--exact` | no file fell below its recorded floor, and the totals are what the files say |
| `recompute-jobs-meta.js --check` | the job board's own `meta` against its rows |
| `verify-course-shards.js`, `verify-provider-shards.js` | the shards against the catalogue they were cut from |
| `verify-course-duplicates.js` | one row per course |
| `verify-track-ladders.js` | every ladder step names a course the catalogue still has |
| `verify-unbacked-rows.js` | rows with no source behind them |
| `verify-cascade-bindings.js` | a delete that should cascade does |
| `verify-flag-grid.js` | the flag sprite against the flags the data names |
| `verify-env-example.js` | `.env.example` names what the code reads |
| `verify-registry-ids.js` | no id appears twice in the registry |
| `verify-ladder-build.js` | the ladders are what their builder produces |
| `build-job-titles.js --check` | the posting index against the live postings |
| `roadmap-tree-doc.js --check` | the roadmap page against the ladders |
| `run-report.js --check` | the run report page against its JSON |

### 14.2 The browser suite

128 Playwright specs in `tests/*.spec.ts`, run on two projects - mobile at 375x812 and desktop at
1440x900 - and split into six shards in CI. The suite runs against the real Express app in `lite` mode
on port 4322 and the static site on 4321, with its own lite state file per run so a run cannot inherit
the previous one. Both Playwright packages are pinned to an exact version on purpose: the bundled
Chromium 159 crashes the renderer on the sign-in overlay at phone width, and the config records the
measurement that proved it and the browser that does not.

The shard count moved from fourteen to six since V12, and the reason is written in the workflow: the
shards read no output from the jobs before them, so nothing gates a shard, and one shard's red must
not cancel the others.

### 14.3 The guards that are not tests

| Guard | What it refuses |
| --- | --- |
| `scripts/ci/site-bar.js` | a page that keeps its own copy of the public bar, a mount without its script, a script without its mount, more than one mount on one host |
| `node scripts/build/pages.js --check` | a page that disagrees with the layout it is generated from |
| `tests/shared-core.test.js` | a tenth copy of `apiBase()` or `escapeHtml()` outside the allowlist |
| `tests/migration-layout.test.js` | a migration that creates an object `tables.json` does not own, or a name claimed by two folders |
| `tests/mermaid-erd-current.test.js` | a domain cut of the ERD that no longer matches `erd.puml` |
| `tests/architecture-pdfs-have-sources.test.js` | a PDF in `docs/architecture/` with no `.puml` beside it, unless it is the one named exception |
| `scripts/ci/style-guard.js` | a hex colour, font stack, radius or shadow written as a literal outside `frontend/css/system.css` |
| `python3 docs/architecture/tools/check-versioned-titles.py` | a versioned source with a title directive, a source that differs from its recorded render hash, a missing SVG, PNG or PDF |
| `tests/page-gate.test.js` | a server gate table that disagrees with a page's own `data-allowed-roles`, in either direction |
| `tests/test-suite-wiring.test.js` | a test file on disk that the list does not name |
| `scripts/ci/commit-author-guard.js`, `commit-identity.yml` | a commit whose author or committer is not an address the repository recognises |

## 15. The three flows that matter most

Section 9 told the catalogue at pipeline level. This section tells the three flows the owner asked
for, at the level of the click and the row: a course onto a card, a plan onto disk, a CV onto a score.
Each has a diagram in this folder, drawn from a `.puml` beside it.

### 15.1 A course, from the feed to the card

![catalogue to card](v13-flow-catalogue.png)

[SVG](v13-flow-catalogue.svg) | [PlantUML](v13-flow-catalogue.puml)

| Step | Who does it | The file | The fact that moves |
| --- | --- | --- | --- |
| 1 | the cron | `.github/workflows/daily-catalog-sync.yml` | 04:00 UTC, or a dispatch |
| 2 | the connector | `scripts/ingestion/reverse-api-ingestion.js` | a provider's page becomes a row |
| 3 | the gate | `scripts/ingestion/lib/page-identity.js` | the page must be about the row |
| 4 | the writer | `backend/lib/catalogue-copies.js` | the row reaches `database/registry/courses-catalog.json`, with the corrections list applied |
| 5 | the migrator | `backend/db/migrate.js` | 77 migrations in manifest order |
| 6 | the seed | `backend/seed/seed.js` | `courses` in MySQL, upserted by `external_id`, then pruned |
| 7 | the export | `scripts/export/frontend-data.js` | `frontend/data/courses-catalog.json`, `catalogue-index.json`, the shards, `counts.json` |
| 8 | the guards | `scripts/ci/data-floor.js`, `verify-data-counts.js`, `shipped-course-count.js` | the tree may be committed |
| 9 | the deploy | `.github/workflows/deploy.yml` | `frontend/` reaches Pages, stamped with the commit |
| 10 | the page | `frontend/js/catalog-store.js` | reads `catalogue-index.json` (or `/courses`), holds the rows |
| 11 | the card | `frontend/js/card-identity.js`, `card-images.js`, `opportunities.js` | one card, one identity, one picture |

The two places a reader should look if a card is wrong: step 4 (the corrections list is the only
place a row is dropped before the database) and step 7 (the shipped copy is a different producer from
the registry copy, so a fix applied to one is not a fix applied to both).

### 15.2 A roadmap plan, from the canvas to the row and back

![plan to disk](v13-flow-roadmap.png)

[SVG](v13-flow-roadmap.svg) | [PlantUML](v13-flow-roadmap.puml)

| Step | What happens | The file | What decides it |
| --- | --- | --- | --- |
| 1 | the canvas holds the plan | `frontend/pages/roadmap.html`, `frontend/js/roadmap*.js` | layers, boxes, arrows, done marks, folders |
| 2 | the page saves | `PUT /api/v1/roadmap` | the body is `{track, projectId, roadmap}`; an unknown key is refused, not ignored |
| 3 | the route validates | `backend/routes/roadmap.api.routes.js` | `application/json` (415 otherwise), a depth limit, a size limit |
| 4 | the transaction opens | `transaction(...)` in the route | `SELECT ... FOR UPDATE` on the project row, so an older save cannot replace a just-uploaded picture |
| 5 | the row is written | `user_roadmaps` | `INSERT` for a new plan, `UPDATE` for an existing one; the payload is serialised JSON |
| 6 | removed proofs are deleted | `deleteProofs(...)` | a picture whose step is gone goes with it |
| 7 | skills are awarded | `awardQuietly(...)` | a finished step can earn a `student_skills` row and an achievement |
| 8 | the page reads back | `GET /roadmap`, `GET /roadmaps` | the plan and the account's projects, newest first |
| 9 | lite mode | `backend/lite/routes.js` → `.data/lite-state.json` | the same save, in a file, with no database |

What this flow proves about the schema: the plan is one row per project, keyed to the account, and the
track is a column on it. Migration `student/071_roadmap_folders.sql` added the folder, and
`student/074_repair_spliced_folder.sql` repairs the damage the first one did to folders it spliced.

### 15.3 A CV, from the upload to the score

![CV to score](v13-flow-cv.png)

[SVG](v13-flow-cv.svg) | [PlantUML](v13-flow-cv.puml)

| Step | What happens | The file | What decides it |
| --- | --- | --- | --- |
| 1 | a file is chosen | `frontend/pages/cv-match.html` | PDF, DOCX, or the sample |
| 2 | it is uploaded | `POST /api/v1/cv/analyze` | multipart, one file, `MAX_BYTES` |
| 3 | text is extracted | `backend/cv/text.js` | `pdf-parse` or `mammoth`, then normalised |
| 4 | the catalogue is loaded | `backend/cv/source.js` | courses, internships, jobs, the skill vocabulary |
| 5 | the text is scored | `backend/cv/match.js` | the catalogue's own skills, no model |
| 6 | the report is built | `backend/cv/analyse.js` | skills found, skills missing, postings that fit |
| 7 | the page draws it | `frontend/js/cv-match.js` | the same report, in the page |
| 8 | optionally, a template | `POST /api/v1/cv/generate` | a model only when `GEMINI_API_KEY` is set |

Two properties worth stating plainly, because they are what makes the score defensible: the analysis
is deterministic (the same text always gives the same report), and it can only find a skill the
catalogue carries. A missing skill in the report can mean a missing skill in the person or a missing
skill in the catalogue, and the report does not distinguish the two.

## 16. One value, two writers

One value with two writers is the fault this project keeps producing. These are the ones in the tree
at `561bbb49`, each with the file that writes it twice, and what holds them together (if anything).

| # | The value | Writer 1 | Writer 2 | What holds it |
| --- | --- | --- | --- | --- |
| 1 | the catalogue's rows | the harvest: `backend/lib/catalogue-copies.js` → `database/registry/courses-catalog.json` | the export: `scripts/export/frontend-data.js` → `frontend/data/courses-catalog.json` | `copyDisagreements()` refuses an export that would leave a sibling copy holding a course it does not; `verify-data-counts.js` compares them |
| 2 | `counts.json` | the export, as a pure function of the files | `scripts/ci/job-link-health.js`, which rewrites `counts.jobs` after the boards are re-checked | the comment in `job-link-health.js` records the drift: the pass once left the file saying 2,266 jobs while its own arithmetic said otherwise |
| 3 | the country and region files | the export: `scripts/export/frontend-data.js` | `scripts/ci/rebuild-country-files.js` | nothing: both write `country-courses.json` and `region-courses.json`, and the second exists to repair the first |
| 4 | "courses" | MySQL `courses`, read by the API | MongoDB `courses`, written by the collector | nothing structural: two stores, one name, different rows and different readers |
| 5 | the floor | `database/registry/data-floor.json`, the record | `frontend/data/counts.json`, the printed figure | `data-floor.js --exact`, which fails when the two disagree on a committed tree |
| 6 | a removed row | `database/registry/course-corrections.json`, applied at write time | `pruneMissing()` in `backend/seed/seed.js`, applied at seed time | nothing: two removal mechanisms for one table, at two stages |
| 7 | the hand-added rows' health | `scripts/ci/manual-link-health.js`, which decides by where the request landed and whether the title is on the page | `scripts/ci/run-report.js`, which decides by the status code alone | nothing: both run, they can disagree about the same row on the same night |
| 8 | a job figure's name | `backend/lib/counts-from-files.js` computes `jobsPageChecked` and `jobsAtsFeed` | `scripts/ci/job-link-health.js` writes both; `frontend/js/site-totals.js` reads `pageChecked` or `v.pageChecked` or `j.jobsPageChecked` | a fallback chain in the reader, which is a third spelling rather than a fix |
| 9 | an admin scope's name | `backend/lib/admin-scopes.js`, the seven real names | `SCOPE_PLAIN` in `admin.api.routes.js`, which still carries `manage_content`, `manage_services` and `publish_roadmap` | nothing: a refusal for a scope outside the map prints "this action" |

Entries 1, 2, 3 and 8 are the four the owner named when this version was commissioned. Entry 5 is the
floor that is computed in two places; entry 9 is the vocabulary that has two spellings.

## 17. What each check catches and misses

A check is only worth what it fails on. This table says, for each one, what it would catch and the
case it would let through.

| Check | Catches | Misses |
| --- | --- | --- |
| `scripts/ci/data-floor.js --no-loss` | a night that loses more than the larger of 25 rows and 2 percent | a slow drift of 24 rows a night, and any loss inside the tolerance unless the log is read |
| `scripts/ci/data-floor.js --exact` | a committed tree whose count and floor disagree by one | a floor and a count that were both edited in the same commit |
| `scripts/ci/verify-data-counts.js` | a `counts.json` that disagrees with the files it counts, and the catalogue copies disagreeing | two copies that are wrong in the same way, since it compares them with each other as well as with the arithmetic |
| `backend/lib/catalogue-copies.js` (`copyDisagreements`) | an export that would leave a sibling copy holding a course it does not | a copy that is absent: it skips a missing file, which is exactly how the retired nosql copy went unnoticed for five nights |
| `scripts/ci/shipped-course-count.js` | a shipped count that moved without a run, and a removal whose row is gone | a removal that was applied twice, which it cannot tell from one applied once |
| `scripts/ci/verify-seed-kinds.js` | an internship seed row whose page reads like a course page | a row that is the right kind and the wrong course |
| `scripts/ingestion/lib/page-identity.js` | a page that says nothing about the row it fills | a page that names the row and describes something else, which is what the gambling copy on 13 December did |
| `scripts/ci/style-guard.js` | a hex colour, font stack, radius or shadow written as a literal outside `system.css`, in stylesheets, style blocks, style attributes, page scripts and modules | a colour built at runtime from a token, and a visual decision expressed as a number the guard does not name |
| `tests/page-gate.test.js` | a gate table that disagrees with a page's own `data-allowed-roles`, in both directions | a page that states no role and should |
| `tests/test-suite-wiring.test.js` | a test file on disk that neither runs nor has a stated reason | a test that runs and asserts nothing |
| `tests/migration-layout.test.js` | a migration that creates an object `tables.json` does not own | a table created by two migrations in the same folder |
| `tools/count-schema-objects.py` | a count that follows only `CREATE TABLE` and misses a renamed table | a migration that alters an object's kind without renaming it |
| `tools/check-versioned-titles.py` | a versioned source with a title, a changed source with stale renders, a missing render | a render that exists and is wrong |
| `scripts/ci/site-bar.js` | a page that keeps its own copy of the public bar, a mount without its script | a bar that is correct and on the wrong pages |
| `node scripts/build/pages.js --check` | a generated page that disagrees with its layout | a page that is not generated and has drifted from the layout by hand |
| `commit-identity.yml` | a commit authored or committed by an address no account stands behind | an address that is allowed and belongs to nobody active |
| `scripts/ci/verify-unbacked-rows.js` | a row with no source behind it | a row whose source has since died |
| `roadmap-tree-doc.js --check`, `run-report.js --check`, `build-job-titles.js --check` | a generated page that no longer matches the file it was built from | a page and a source that are both stale |

The cautionary entry is row 4. A check that skips a missing file passes because the thing it checks is
absent, and that is not a check. It is written down here rather than removed, because the same shape
will be proposed again.

## 18. Planned and not built

Nothing in sections 1 to 17 is a plan. This section is the only place a design that is not in the tree
is described, and it is short on purpose: the repository holds one such artefact and no other.

### 18.1 The 2 November 2026 architecture

`docs/architecture/planned-architecture/2026-11-02/` holds the architecture as it was designed before
the schema existed: `DESIGNS.md` (use cases, class model, state machine, component and data flow, the
resume-to-ATS sequence), five PlantUML sources in `diagrams/`, five PDFs in `pdf_exports/`, and a
provenance note. It was committed on 2 November, deleted from the tree on 8 December, and recovered
from `cff7c95b` byte for byte.

It is kept so the plan and the build can be read side by side, and it is not the current architecture.
Its table counts, its column lists and its service names are a plan; every count in this document is
measured from the migrations and the tree.

### 18.2 What is designed and absent

- **A cluster.** `deploy/k8s/` is written, checked and never applied. That is a gap rather than a plan
  (section 19, entry 7), because the manifests exist and the cluster does not.
- **Nothing else.** No page, route, table, script or workflow in this repository is described here as
  planned. If a future version adds one, it belongs in this section and not in the sections above.

## 19. What is not covered yet

Named rather than left out, because a gap that is written down is one the owner can decide about.

| # | Gap | What it means in practice |
| --- | --- | --- |
| 1 | **Two shells, and six pages with neither.** The public bar is `site-bar.js`; the workspace header is `shared-shell.js`; `auth`, `reset`, `invite`, `onboarding`, `splash` and `404` draw their own frame. | A change to "the header" is still two changes, in two modules, for two kinds of page. |
| 2 | **Three implementations of one API surface.** 179 registrations in the current routers, 155 in `backend/lite/routes.js`, and the five first-generation routers behind the bridge. | A new endpoint has to be added in more than one place or it exists in one mode and not the other. Lite answers 501 for the paths that need a database. |
| 3 | **The published site downloads the catalogue.** `courses-catalog.json` is 37 MB, and `catalogue-index.json` adds 15 MB; a visitor on the static host fetches the index to search. | The static deployment is heavy on a phone; the API's own search is not used by any page. The index is a mitigation, not a cure. |
| 4 | **Two rules judge the same 457 link-health rows and nothing reconciles them** (section 16, entry 7). | The same row can be `dead` in one file and `alive` in the other on the same night. This wants a decision. |
| 5 | **`erd-icons.pdf` was an original drawing, not an export, and it is now gone.** Its family-to-glyph mapping is transcribed in [table-icons.md](../../table-icons.md), and the drawing was deleted on 24 December 2026; the exception it needed in `tests/architecture-pdfs-have-sources.test.js` went with it. | Every PDF in `docs/architecture/` is now an export of a `.puml` beside it, and no render draws the icons. The transcription is the record, and it cannot drift from a renderer because there is no renderer. |
| 6 | **The Kubernetes manifests have never been applied** (`deploy/k8s/`). | They parse and their references resolve; they have not been run on a cluster. |
| 7 | **The older architecture notes are not kept in step.** `docs/architecture/current-system.md` and the seven numbered files describe the system at 13-16 December: `04-ingestion-pipeline.md` still has a section headed "The schedule is off, on purpose", and the schedule is on. | This document is the current account. The older notes are the record of what was true then. |
| 8 | **Lite mode writes to a JSON file, not a database.** `LITE_STATE_FILE` (`.data/lite-state.json`) is the whole store in that mode. | It is a demo and a test surface, not a deployment: two processes do not share it, and a container restart loses it. |
| 9 | **Two scope vocabularies.** `backend/lib/admin-scopes.js` declares the seven real scopes; `SCOPE_PLAIN` in `admin.api.routes.js` carries three names that are not among them. | A refusal for a scope outside the map prints "this action". Nothing is mis-gated. |
| 10 | **A skill the catalogue does not carry cannot be scored** (section 15.3). | A CV gap can be a catalogue gap, and the report does not say which. |

One gap V12 carried is closed and is not listed above: the layout build owned 2 of 24 pages at
`740dc1bb`, and at `561bbb49` it owns 22 - `layouts/pages.json` lists every page but `index.html` and
`pages/auth.html`. That is the shape a gap should leave in: closed, with the file that proves it.

## 20. How the numbers were made

Every figure in this document is reproducible from the tree. These are the commands, run at
`561bbb49`.

```bash
# the schema: 77 migrations, 50 tables, 2 views, and whether the drawing agrees
python3 docs/architecture/tools/count-schema-objects.py .

# regenerate the ERD from the same replay, and check the committed one
python3 docs/architecture/tools/make-erd.py
python3 docs/architecture/tools/make-erd.py --check     # erd.puml matches 53 objects

# columns and foreign keys, counted from the generated source
python3 - <<'PY'
import re
lines = open('docs/architecture/erd.puml').read().split('\n')
cols = rel = fk = 0
inside = False
for line in lines:
    if re.match(r'\s*entity ', line):
        inside = True
        continue
    if inside and line.strip() == '}':
        inside = False
        continue
    if inside and ' : ' in line:
        cols += 1
        fk += line.strip().startswith('+')
    if '}o--' in line or '||--' in line:
        rel += 1
print(cols, fk, rel)                                   # 594 56 61
PY

# the versioned sources: no title directive, hash matches the recorded render, renders exist
python3 docs/architecture/tools/check-versioned-titles.py

# the pages, and the ones the layout build owns
ls frontend/*.html frontend/pages/*.html | wc -l        # 24
python3 -c "import json;print(len(json.load(open('layouts/pages.json'))['pages']))"   # 22

# the files
ls frontend/js/*.js | wc -l                             # 120
ls frontend/css/*.css | wc -l                           # 32
ls frontend/data/*.json | wc -l                         # 47
ls frontend/data/course-shards | wc -l                  # 128
ls frontend/data/descriptions | wc -l                   # 256
ls frontend/data/job-descriptions | wc -l               # 64
ls frontend/data/provider-shards | wc -l                # 256
ls backend/lib/*.js | wc -l                             # 84

# the API: 179 registrations across the 20 current routers
grep -cE "router\.(get|post|put|patch|delete)\(" backend/routes/*.api.routes.js | awk -F: '{s+=$2} END{print s}'
grep -cE "(app|router)\.(get|post|put|patch|delete)\(" backend/lite/routes.js    # 155

# the admin scopes, and how many routes each one gates
grep -oE "adminScope\('[a-z_]+'\)" backend/routes/admin.api.routes.js | sort | uniq -c

# the tests
grep -cvE '^\s*(#|$)' tests/test-list.txt               # 338
ls tests/*.test.js | wc -l                              # 360, of which 22 are excluded with a reason
ls tests/*.spec.ts | wc -l                              # 128
grep -cE "^\s+\['scripts/" scripts/test/run-tests.js         # 18 data checks

# the workflows, and the nightly run's steps
ls .github/workflows/*.yml | wc -l                      # 9
grep -cE "^\s+- name: " .github/workflows/daily-catalog-sync.yml   # 40

# the shipped figures
python3 -c "import json;d=json.load(open('frontend/data/counts.json'));print(d['generated'],d['courses'],d['catalogueCourses'],d['providers'],d['jobs'],d['internships'])"
```

The ERD in this folder was rendered with the toolchain the repository pins:

```
plantuml 1.2024.7
openjdk 11.0.30
dot - graphviz 2.43.0
flags: -tpng -Sdpi=140 for the png, -tsvg for the svg
PDF: PyMuPDF conversion from the matching SVG
```

The four drawings in this folder were rendered from their `.puml` sources with the same PlantUML
version, and `versions/render-sources.txt` records each source's SHA-256 so a render that no longer
matches its source can be detected rather than trusted.

---

[Previous: V12](../v12-2026-12-22-whole-system/README.md) | [All versions](../README.md)

## 21. What the tree does not say for itself

Sections 1 to 17 can be read out of the code. This section holds the things that are true, are load
bearing, and are written down only in a rule, a comment, a generated document or a workflow - the parts
a reader of the code would have to reconstruct. Every claim names the file it came from and the date it
was read (`origin/main` at `501f34d`, 24 December 2026).

### 21.1 The failure envelope

Every refusal, from every layer, answers with one shape, defined in `backend/lib/failures.js` and
described in `docs/reference/failures.md` (which is generated from that module by
`scripts/ci/render-failures-doc.js`, and held to it by `tests/failure-catalogue.test.js`).

| Key | What it is |
| --- | --- |
| `success` | always `false`, so a client can test one thing before reading anything else |
| `status` | the HTTP status, repeated in the body so a log line or a cached body still carries it |
| `code` | the stable machine code; this is what a client branches on |
| `error`, `message` | the same sentence under both names, because the frontend reads the older one |
| `fix` | what to do about it: the caller's action for a 4xx, the operator's for a 5xx |
| `source` | the module that raised it, repo-relative, with no line number |
| `path` | the request path that failed |

A failure may carry more keys when it has more to say (`retryAfter` on a 429, `schema` and `hint` when
the schema is behind, `driver` with the driver's own code, `field` where one field is at fault), and
those are additions, never replacements. An answer never carries a stack, a line number, an absolute
path, a SQL statement, another account's row, or a driver's own sentence: the stack goes to the server
log and the answer says which failure it is and where in the code it lives.

The rule that makes it useful: one code per meaning. `AUTH_REQUIRED` and `AUTH_SESSION_EXPIRED` are
both 401 and are different failures with different repairs, and no two codes share a sentence.

### 21.2 The numbers written by more than one pass

Section 16 lists the values two *writers* produce today. `docs/project/number-writers.md` records a
narrower and older version of the same fault: one slot on a page painted by two passes, a fast one from
`counts.json` and a slow one that recomputes the figure once the big files land. That is how the header
band came to show 10,080 courses and then 10,241 a few seconds later on 9 December 2026. The document is
dated (its figures are the ones at `08dca48`) and says so in its own first paragraph; where it and
`counts.json` disagree, the file is right.

The internship count is the worked example of why this document names a file and a date for every
figure, and there are three of them in the tree at this commit:

| Figure | Where it is | What it is |
| --- | --- | --- |
| 307 | `frontend/data/counts.json` (`internships`), `docs/project/DATA_RUN_REPORT.md` | the shipped internship rows |
| 318 | `docs/project/demo-script.md`, twice | the figure read off the deployed build on 15 December |
| 301 | `frontend/data/run-report.json` | the figure the last recorded run wrote |

None of the three is wrong: they count different things at different moments, and only the first is the
shipped count. A document that prints "the internships" without naming which of the three it means is
the reason this repository has held three different answers.

### 21.3 What each workflow proves

A workflow is a claim with a runner attached. Nine of them, and the claim each one backs:

| Workflow | The claim it proves |
| --- | --- |
| `ci.yml` | the tree passes its own standards: code style, the security audit, the browser suites, the node suite, the data path, the migration manifest, full-mode boot |
| `deploy.yml` | the frontend that reached Pages is the frontend at that commit, with its data counts verified and its asset versions stamped |
| `daily-catalog-sync.yml` | the catalogue a visitor sees was fetched, gated, seeded, exported, derived, guarded and committed in one run, or nothing was committed |
| `page-verify.yml` | every page loads in a real browser |
| `stack-smoke.yml` | the compose stack comes up, both databases answer health, and the seeded counts are the ones the pages print |
| `commit-identity.yml` | no commit is authored or committed by an address no account stands behind |
| `check-status.yml` | the check results a console reads were recorded by a run that had finished, not by one still in flight |
| `team-metrics.yml` | the team metrics document is what the repository produces |
| `sprint-monitor.yml` | the sprint monitor ran that day |

Two of these exist because the claim was false when they were written: `check-status.yml` because the
status job pushed to main while the run that produced the answer was still in flight, cancelling
itself; `commit-identity.yml` because thirty commits on 22 December were authored
`agent@huntyourtrack.local`, `dev@huntyourtrack.local` and `agent@local`, and a `.mailmap` had made them
print as the owner while the commit objects stayed wrong.

### 21.4 The commit identity rule, and the two checks that disagree about it

The rule is about two different fields, and the whole of it lives in one script.
`scripts/ci/commit-author-guard.js`, run by `ci.yml` (line 151):

- **The author identifies who wrote a commit; the committer can be GitHub.** A web or API merge is
  authored with the account's address and committed by `GitHub <noreply@github.com>`, so a guard that
  refused GitHub as a committer would refuse the merge that lands it.
- **The owner's personal address (`mohamedelabsy.biz@gmail.com`) is allowed as an author only on a
  merge whose committer is GitHub's noreply.** The committer alone used to be enough, and that was too
  wide: a commit relayed through a push route whose committer is GitHub passed with the personal
  address on it. A commit that is not a merge is a commit somebody made, whoever committed it.
- **The names do not matter; the address does.** The earlier check matched display names, and
  "Mohamed Elabsy", "EngMohamedelabsy" and "Mohamed Yasser Elabsy" all passed while the address was
  whatever the machine had.
- **The comparison is case-insensitive**, because GitHub writes its noreply address in a fixed case and
  a whole-string comparison would refuse a commit that is correct.

That is the rule. It is not the only check of it.

**Two checks enforce it and they disagree.** `.github/workflows/commit-identity.yml` carries its own
allow-list as a `grep -E` over the two identity fields, and that list permits the personal address
unconditionally - it has no notion of a merge, because a grep cannot see one. So a commit authored with
the personal address and committed by GitHub on a *non*-merge is refused by `ci.yml`'s guard and passed
by the workflow. At the commit this was written (`da98993`, 24 December 2026) both checks exist, and
nothing compares them.

This is the same shape as the three internship counts in 21.2 and the two job populations in section
16: one fact, two deciders, one narrower than the other. Unlike those, this one is settled.

**Settled on 24 December 2026 at `6c19807b72`.** `commit-identity.yml` no longer carries an allow-list:
it runs `scripts/ci/commit-author-guard.js` over the range it computed, so one file answers "may this
commit carry this author", and a merge can be expressed as a merge - which a grep over `%ae%n%ce` could
not do. Both of the owner's personal addresses now sit in one set, allowed only as the author of a merge
committed by GitHub's noreply. `tests/commit-identity.test.js` asserts that no workflow carries an
author allow-list of its own - one of its 13 tests - so a second opinion fails a check rather than
being created.

One fact the rule does not change, and no other document states: **202 non-merge commits on main are
authored with the personal address, and they stay.** Both checks look only at the range a push or a pull
request adds, so the rule governs what is pushed from here, and nothing rewrites the past. A reader who
learns the rule will assume the tree satisfies it; it satisfies it from that commit forward, not in its
history.

### 21.5 The single-root administrator

A platform has one head administrator, and the schema says so: `uq_accounts_single_root` is a unique
index over `is_root` (see `backend/seed/create-admin.js`, which quotes it). The consequences are
practical and are not visible in any page:

- a fresh stack creates its head on first boot only when the database holds no root at all;
- a second seeded administrator answers to the first rather than becoming a second head, and
  `backend/seed/test-accounts.js` prints that as a note when it happens;
- headship moves by transfer (`admin_head_transfers`), which is why that table exists at all rather than
  the root flag being editable in place.

### 21.6 The catalogue's no-loss guard, and the tolerance the file says it does not have

The catalogue has one guard against losing rows, and one floor under it. The run refuses to write a
catalogue that drops rows (`scripts/ci/data-floor.js --no-loss`), and the floor is the smallest
catalogue it will accept, recorded per figure in `database/registry/data-floor.json` with a `why` on
each one.

The record and the script disagree about tolerance, and it is one subject, not two.
`data-floor.json` opens with "There is no tolerance: the floor is the count, so a run that loses a row
fails". The script does not behave that way any more: `--no-loss` allows the larger of 25 rows and 2
percent and prints the shortfall every run whether it continues or not, because on 23 December run 49
fetched 34,444 courses against a floor of 34,454 - ten rows - and the night stopped before the
catalogue could be written. `--exact` still refuses any movement in either direction, and that is the
comparison that runs on a committed tree, where the floor *is* the count.

So the file's sentence describes `--exact` and reads as if it described both modes. **This is
unestablished in the tree**: no document says which sentence is authoritative for a reader, and this
document does not choose one. What is measured is the file's floors, the script's two modes, and the
run that prompted the change.

### 21.7 The deploy path filter, and what lands without a deploy

`deploy.yml` triggers on a push to main touching `frontend/**`, `database/**` or the workflow file
itself. A commit that touches only `scripts/`, `backend/`, `tests/` or `docs/` therefore merges green
and does not deploy. That is correct for most of them - nothing a visitor loads changed - and it is
wrong for one class of them: a script that rewrites a shipped file without touching `frontend/**` would
land without a deploy. The workflow's own comment records the case that made this deliberate: the site
reads the shipped JSON out of `database/`, so a data-only commit must redeploy, and it is listed for
that reason.

### 21.8 The link-check verdicts have a date and no age rule

The link-health passes decide four states for a row - `course`, `sign_in`, `dead`, `unreachable` - and
stamp the day they decided it (`scripts/ci/manual-link-health.js`: `const today = new
Date().toISOString().slice(0, 10)`). Nothing compares that date to a limit. There is no constant in the
pass, in `job-link-health.js`, in `opportunity-link-health.js` or in the run report that treats a
verdict as stale after any number of days.

So the rule that exists is "a verdict carries the day it was reached", and the rule that does not exist
is "a verdict older than N days must be re-checked". A row checked a year ago and a row checked this
morning are the same object to every reader in the tree. That is worth writing down rather than
leaving to be inferred, because a rule that lives only in the code is a rule the next person changes
without knowing it was one - and here the absence of a rule is itself the decision nobody has made.

### 21.9 A check that can pass empty

The most dangerous check is one whose passing condition can be met without the thing it checks
existing. Three in this tree, each verified:

| Check | How it passes empty | What that hides |
| --- | --- | --- |
| `tests/failure-catalogue.test.js`, "every code in the catalogue is raised somewhere" | it exempts every code that appears in `failures.BY_STATUS` (one default code per status) and in `UPSTREAM_CODES` / `SESSION_REASONS` | a code that exists only as a status default is never proven to be raised by anything, and the test is green |
| `scripts/ci/card-image-drift.js` | with no `database/registry/card-images-stored.json` it prints "nothing is stored, so there is nothing to compare. Nothing to do." and exits green | a store that was never written, or was deleted, looks exactly like a store with no drift |
| `backend/lib/catalogue-copies.js` (`copyDisagreements`) | it skips a copy whose file is absent | the retired nosql copy sat in `CATALOGUE_COPIES` for five nights after it was deleted, and the next harvest would have recreated it |

The shape is the same in all three: the check is written over a collection, and an empty collection
satisfies it. The fix is never "make the check louder" but "make the absence a failure" - which is what
`verify-data-counts.js` does at its connector check (`if (!rows.length) { connectorFailures += 1 }`)
and what the two fixed entries above now do. A reader who learns only that the checks pass has learned
nothing about what they would miss.

