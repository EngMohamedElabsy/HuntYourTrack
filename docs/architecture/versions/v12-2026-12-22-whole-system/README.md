# V12 - The whole system

**22 December 2026** | read at commit `740dc1bb` | 49 tables, 2 views, 583 columns, 60 foreign keys | 70 migrations | 24 pages | 169 API endpoints | 264 node test files, 93 browser specs

Every number and every claim below was read from the tree at `740dc1bb` on 22 December 2026, not
carried over from an earlier document. Where a figure was measured by a script in the repository,
the command that reproduces it is in the last section. Where the code does not do a thing, this
document does not say it does. Where something is genuinely not covered yet, it is named in
[section 13](#13-what-is-not-covered-yet) rather than left out.

The commit matters and is named because the landing lanes were merging while this was written:
`origin/main` had already moved to `ccaf6e7f` when the reading finished. This is the system as of
`740dc1bb`, with one exception that is marked where it appears: the provider settings page joined the
server page gate and lost its wrong title in the same change that carries this document, because the
document named the defect and the fix was three lines.

## The diagrams

### The ERD for V12

![v12-erd](v12-erd.png)

[PDF](v12-erd.pdf) | [SVG](v12-erd.svg) | [PlantUML source](v12-erd.puml)

The image above is a thumbnail: 49 tables at page width cannot be read. Open `v12-erd.pdf` for the
drawing at full size, or `docs/architecture/mermaid/` for one package at a time.

Drawn from the migrations replayed in manifest order at `740dc1bb`: `CREATE TABLE`, `CREATE VIEW`,
`ALTER TABLE`, `RENAME TABLE` and `DROP TABLE`. The counts in the heading are that replay's own
output (`python3 docs/architecture/tools/make-erd.py`).

The other three drawings are not per-version: they describe the system as it is now, so they live
one level up and are current at this commit rather than copied into the folder.

| Drawing | Source | What it shows |
| --- | --- | --- |
| [Component](../component.puml) | `docs/architecture/component.puml` | the browser, the one Express process, the two databases, the shipped dataset |
| [Deployment](../deployment.puml) | `docs/architecture/deployment.puml` | the static host, the Actions runner, the compose host, the unapplied Kubernetes manifests, a plain machine |
| [Ingestion sequence](../ingestion-sequence.puml) | `docs/architecture/ingestion-sequence.puml` | one nightly run end to end, including the guard and the commit |

## What changed from V11

V11 drew 48 tables and 2 views at `a0c341b3` on 14 December. Eight migrations have landed since,
and exactly one of them changes the set of objects:

- **Added: `student_skills`** (`database/mysql/student/067_student_skills.sql`, 17 December). A skill
  a finished roadmap step earned, on the student's own row set. This is the one box that makes V12
  a version rather than a column change.

The other seven are column work, which by the repository's own rule does not start a version:

| Migration | What it did |
| --- | --- |
| `student/061_achievement_repo_and_linkedin.sql` | a project's repository and its post, on the achievement row |
| `student/062_for_you_profile.sql` | the For You profile kept on the account, the browser copy as a cache |
| `student/063_follow_person.sql` | following a person, not only a provider or an employer |
| `core/064_widen_course_duration.sql`, `core/066_course_duration_is_text.sql` | a duration holds its whole sentence, as text, not a width |
| `student/065_projects.sql` | a plan saved as a named project inside My Roadmap |
| `core/068_job_pictures.sql`, `core/069_internship_pictures.sql` | the posting's picture on the posting's own row, so the export writes the file |
| `core/070_accounts_full_name_ar_fold.sql` | an Arabic name is found by either spelling (هناء by هنا) |

Everything else that changed since V11 is not schema, and it is the reason this version is a whole
system document rather than another ERD: the pages gained a layout build and one public bar, the
server grew a page gate, the admin console grew a pipeline control, the provider role was closed
across four files that had each been deciding it differently, the nightly catalogue run came back
on, and the shipped catalogue grew from about ten thousand courses to 34,454.

## How to read this

| Section | The question it answers |
| --- | --- |
| [1](#1-the-system-in-one-page) | what the thing is, in one page |
| [2](#2-the-pages) | every page, what it is for, who may open it, what it loads |
| [3](#3-the-browser) | the modules, the two shells, the layout build, the page gate |
| [4](#4-the-api-process) | one process, two modes, three layers, every endpoint |
| [5](#5-the-data-model) | the 49 tables and 2 views, the groups, the keys, how they are counted |
| [6](#6-the-stores-and-the-shipped-dataset) | MySQL, MongoDB, and the JSON the site reads with no server |
| [7](#7-ingestion-and-enrichment) | the nightly run, step by step, its sources, gates and guards |
| [8](#8-accounts-roles-and-permissions) | four roles, seven scopes, how a session is decided |
| [9](#9-the-admin-console) | five groups, ten pages, forty routes, and the pipeline it can run |
| [10](#10-the-cv-engine) | the deterministic CV report and the one place a model may be called |
| [11](#11-build-and-deploy) | the image, the compose stack, the static site, the seven workflows |
| [12](#12-the-tests) | the node suite, the browser suite, and the guards that hold the data |
| [13](#13-what-is-not-covered-yet) | the gaps, named |
| [14](#14-how-the-numbers-were-made) | every figure, and the command that produces it |

## 1. The system in one page

HuntYourTrack is a career-track site for students: a catalogue of courses, internships and jobs, a
roadmap built from that catalogue, a profile, a CV report, and three working seats behind it
(student, employer, provider) plus an admin console over all of them.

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
| The stores | MySQL for the relational side, MongoDB for documents and logs, and a shipped JSON mirror | `database/`, `frontend/data/` |
| The collector | a scheduled GitHub Actions run that fetches, gates, dedupes, exports and commits the catalogue | `scripts/ingestion/`, `scripts/export/`, `.github/workflows/daily-catalog-sync.yml` |

Three facts decide most of what a page can do:

1. **Whether an API is configured.** `frontend/js/api-config.js` turns the API on when the page was
   loaded with `?api=<origin>`, when `localStorage.hytApiBase` is set, or when `/api/v1/ping`
   answers on the same origin. With no API the catalogue still works from the shipped JSON and every
   account surface says it is read-only.
2. **Which mode the process runs in.** `DATABASE_MODE` is `full` (MySQL and MongoDB), `lite` (the
   shipped dataset, no database), or `auto` (probe MySQL, serve `full` when it answers).
3. **Which role the session holds.** Four roles, seven admin scopes, and the API is the only real
   gate: every account route reads the account id from the token, never from the body or the query.

What the site talks to at load time: its own origin, and nothing else. No page calls a third-party
service while it renders.

## 2. The pages

Twenty-four HTML files: the landing page, twenty-two under `frontend/pages/`, and the 404. There is
no router: each file is the page. Measured sizes are the file on disk before a script runs.

Two attributes matter on every row. **Guard** is the page's own `data-allowed-roles`, read by
`frontend/js/guard.js` in the browser. **Gate** is `backend/middleware/page-gate.js`, the server-side
gate that refuses the document itself, and it covers exactly three files.

### The public catalogue, no account needed

| # | Page | What it is for | Guard | Gate | Size |
| --- | --- | --- | --- | --- | --- |
| 1 | `index.html` | the landing page: the globe, the platform totals, a reviewed row of courses and internships, the hero card | - | - | 180 KB |
| 2 | `pages/courses.html` | the course catalogue: filter rail, For You strip, card stream, count figures | - | - | 84 KB |
| 3 | `pages/internships.html` | the internship board: filters, cards, apply | - | - | 43 KB |
| 4 | `pages/jobs.html` | the job board, drawn from employers' own boards; applying opens the employer's posting | - | - | 17 KB |
| 5 | `pages/providers.html` | the provider directory and its coverage | - | - | 13 KB |
| 6 | `pages/provider.html` | one provider's public page: identity, site, its courses and opportunities | - | - | 11 KB |
| 7 | `pages/details.html` | one course or one opportunity in full: description, save, follow, report, message | - | - | 118 KB |
| 8 | `pages/search.html` | results for the top bar's search box; every filter runs in the browser over the loaded catalogue | - | - | 55 KB |
| 9 | `pages/students.html` | the directory of students who published a profile | - | - | 9 KB |
| 10 | `pages/person.html` | one person's published profile | - | - | 6 KB |
| 11 | `pages/profile.html` | the shared-profile landing: a link a student sent, or their own | - | - | 8 KB |
| 12 | `pages/roadmap.html` | the roadmap canvas: layers, boxes, arrows, done marks, saved projects, export and import | - | - | 21 KB |

`provider.html` is a public page on purpose and the server gate says so in a comment: the top bar's
search and the provider directory link to it with `?id=<slug>`, and `provider-account.js` hides the
account band from visitors and from every other role. The private surface is `GET /provider/me` and
the write endpoints, and those are gated where they are defined.

### The three working seats, and the provider seat

| # | Page | What it is for | Guard | Gate | Size |
| --- | --- | --- | --- | --- | --- |
| 13 | `pages/student.html` | the student workspace: overview, My Track, roadmap, For You, achievements, messages, CV, settings | `student` | yes | 216 KB |
| 14 | `pages/employer.html` | the Hiring Hub: postings, applicants, deadlines, messages | `employer` | yes | 268 KB |
| 15 | `pages/admin.html` | the console: five groups, ten pages, every table in the schema | `admin` | yes | 455 KB |
| 16 | `pages/provider-settings.html` | the provider seat's settings: profile, the account, the theme | `provider` | yes | 27 KB |

Row 16 was the one mismatch in this table until the change that carries this document: the page
stated a role the server gate did not know, so the document was served to anyone, and its `<title>`
read "Employer Workspace". Both are fixed, and `tests/page-gate.test.js` now asserts the direction
that was missing - every page that states a role must be in the gate's table, not only every entry in
the table agreeing with its page.

### Sign in, onboarding and the rest

| # | Page | What it is for | Guard | Gate | Size |
| --- | --- | --- | --- | --- | --- |
| 17 | `pages/auth.html` | sign in, register, forgot a password; the page the sign-in overlay frames | - | - | 24 KB |
| 18 | `pages/reset.html` | set a new password from the emailed link | - | - | 9 KB |
| 19 | `pages/onboarding.html` | three answers - path, track, skills - that build a first roadmap | - | - | 7 KB |
| 20 | `pages/cv-match.html` | the CV report: a CV against the catalogue, on the device | - | - | 34 KB |
| 21 | `pages/invite.html` | accept an invitation to a company account | - | - | 19 KB |
| 22 | `pages/splash.html` | the first-visit introduction | - | - | 6 KB |
| 23 | `pages/explore.html` | a redirect stub to `courses.html` | - | - | 3 KB |
| 24 | `404.html` | page not found, with its styles inline so it renders on any host | - | - | 83 KB |

### What each page loads

The count is the page-specific modules it names, with the shell (section 3) discounted: the shared
set every page loads - `api-config`, `api`, `api-data`, `api-required`, `components`, `icons`,
`i18n`, `labels`, `data-cache`, `local-api`, `shared-shell`, `shared-core`, `site-bar`, `guard`,
`dock`, `dock-model`, `workspace-dock`, `mobile-nav`, `appearance-boot`, `boot-loader`,
`motion-pref`, `theme-reveal`, `nav-pending`, `page-frame`, `popover-menu`, `count-up`,
`date-format`, `brand-lockup`, `ocean-background` - is left out. What remains is how much of the
page's own behaviour lives in its own files, and it is why `student.html` and `admin.html` are the
two largest pages in the repository.

| Page | Modules | The modules |
| --- | --- | --- |
| `index.html` | 23 | counts-date, site-totals, touch-zoom, logo-form, logo-kind, strip-marquee, manual-postings, card-identity, job-identity, card-images, home-covers, catalog-store, course-skills, topbar-account, server-mode, galaxy, egypt-note, hero-galaxy, hero-card-drag, opportunity-label, home-rows, opportunities, auth-overlay |
| `pages/courses.html` | 21 | save-notice, server-mode, logo-form, logo-kind, manual-postings, opportunity-label, card-identity, job-identity, card-images, home-covers, catalog-store, course-skills, topbar-account, egypt-note, for-you, catalog-subbar, catalog-feed, course-shard, filter-rail, region-mark, auth-overlay |
| `pages/internships.html` | 22 | counts-date, save-notice, server-mode, logo-form, opportunities, logo-kind, manual-postings, opportunity-label, card-identity, job-identity, card-images, home-covers, catalog-store, course-skills, topbar-account, for-you, catalog-subbar, catalog-feed, filter-rail, region-mark, auth-overlay, board-scroll |
| `pages/jobs.html` | 20 | save-notice, server-mode, logo-form, logo-kind, manual-postings, opportunity-label, card-identity, job-identity, card-images, catalog-store, course-skills, topbar-account, approvals, catalog-subbar, catalog-feed, jobs, for-you, filter-rail, region-mark, auth-overlay |
| `pages/providers.html` | 16 | counts-date, logo-form, logo-kind, manual-postings, opportunity-label, card-identity, job-identity, save-notice, card-images, catalog-store, course-skills, topbar-account, providers, filter-rail, region-mark, auth-overlay |
| `pages/provider.html` | 16 | server-mode, logo-form, logo-kind, manual-postings, opportunity-label, card-identity, job-identity, catalog-store, course-skills, counts-date, topbar-account, provider-account, messages, provider-shard, provider, auth-overlay |
| `pages/details.html` | 20 | record-source-line, track-chips, course-skills, save-notice, server-mode, logo-form, opportunities, logo-kind, manual-postings, opportunity-label, course-shard, card-identity, job-identity, catalog-store, topbar-account, description-shards, messages, course-ids, auth-overlay, details-applied |
| `pages/search.html` | 18 | server-mode, logo-form, opportunities, logo-kind, manual-postings, opportunity-label, card-identity, job-identity, card-images, home-covers, catalog-store, course-skills, jobs, topbar-account, filter-rail, region-mark, search-facets, auth-overlay |
| `pages/students.html` | 5 | topbar-account, header-auth, auth-overlay, profile-share, students-directory |
| `pages/person.html` | 13 | topbar-account, header-auth, auth-overlay, profile-share, card-identity, job-identity, catalog-store, course-skills, opportunity-label, server-mode, roadmap-skills-view, messages, person |
| `pages/profile.html` | 8 | topbar-account, header-auth, auth-overlay, profile-share, profile-plan, course-skills, roadmap-skills-view, student-profile |
| `pages/roadmap.html` | 18 | server-mode, rail-prepaint, roadmap-surface, logo-kind, manual-postings, opportunity-label, card-identity, job-identity, catalog-store, course-skills, course-ids, achievements, roadmap-layers, roadmap-file, roadmap-graph, roadmap-done, roadmap-map, mobile-shell |
| `pages/student.html` | 30 | save-notice, server-mode, rail-prepaint, roadmap-surface, logo-form, logo-kind, manual-postings, card-identity, job-identity, course-ids, home-covers, catalog-store, profile-share, course-skills, opportunity-label, dash-viz, dash-charts, opportunities, achievements, roadmap-layers, roadmap-graph, roadmap-done, roadmap-map, mobile-shell, settings-folds, messages, cv-text, auth-overlay, for-you, student-frame |
| `pages/employer.html` | 22 | save-notice, server-mode, rail-prepaint, logo-form, logo-kind, manual-postings, card-identity, job-identity, home-covers, catalog-store, course-skills, profile-share, opportunity-label, opportunities, dash-viz, dash-charts, admin-export, mobile-shell, settings-folds, approvals, messages, employer-group-message |
| `pages/admin.html` | 30 | counts-date, server-mode, rail-prepaint, logo-form, opportunities, logo-kind, manual-postings, opportunity-label, card-identity, job-identity, catalog-store, course-skills, mobile-shell, settings-folds, approvals, messages, admin-perms, admin-export, dash-viz, dash-charts, dash-vocab, admin-stats-live, admin-health-report, admin-health, admin-services, admin-pipeline, admin-accounts, admin-catalogue-views, admin-cat-pages, admin-groups |
| `pages/provider-settings.html` | 6 | save-notice, server-mode, rail-prepaint, logo-form, logo-kind, mobile-shell |
| `pages/onboarding.html` | 15 | logo-form, pending-cv, logo-kind, manual-postings, opportunity-label, card-identity, job-identity, catalog-store, course-skills, topbar-account, roadmap-layers, cv-text, cv-engine, onboarding-flow, auth-overlay |
| `pages/cv-match.html` | 7 | server-mode, rail-prepaint, cv-text, cv-engine, cv-match, mobile-shell, achievements |
| `pages/auth.html` | 3 | logo-form, pending-cv, auth |
| `pages/invite.html` | 0 | none |
| `pages/splash.html` | 1 | logo-form |
| `pages/reset.html` | 0 | none |
| `pages/explore.html` | 0 | none |
| `404.html` | 0 | none |
## 3. The browser

`frontend/` is 24 HTML files, 114 ES modules and 32 stylesheets, served as files. There is no
bundler: a page names its scripts and the browser fetches them. What there is, and what did not
exist at V11, is a **build for the shared chrome** (section 3.2) and a set of **guards** that keep
the copies from coming back.

### 3.1 The two shells, and the six pages with neither

The site has two shells, and which one a page carries decides what its header is:

| Shell | Module | Pages |
| --- | --- | --- |
| The public bar | `frontend/js/site-bar.js` (145 lines, mounts into `#hyt-sitebar`) | `courses`, `internships`, `jobs`, `providers`, `provider`, `details`, `search`, `students` - 8 |
| The workspace header | `frontend/js/shared-shell.js` (2,388 lines: bar, seven links, account menu, search box, notification bell) | `index`, `admin`, `employer`, `student`, `roadmap`, `person`, `profile`, `provider-settings`, `onboarding`, `cv-match` - 10 |
| Neither | - | `auth`, `reset`, `splash`, `explore`, `invite`, `404` - 6 |

The public bar used to be markup duplicated in every page, then markup in a layout with its
destinations in a second file. It is now one module that owns both, and
`scripts/ci/site-bar.js` is the guard: no page may keep a copy of the bar's markup, every mount has
its script, every script has its mount, and **one mount per `#hyt-sitebar` host**. That last clause
is the one added on 22 December, because a page with two mounts rendered as nothing at all: the bar
mounted, the page rendered, and no screenshot showed the field that had stopped driving it.

Run today it prints:

```
✓ One bar: no page keeps a copy, every mount has its script, every script has its mount.
```

### 3.2 The layout build

`scripts/build/pages.js` expands a page from a layout instead of letting each page carry its own
copy of the head, the bar and the tail:

| File | What it owns |
| --- | --- |
| `layouts/page.html` | the page's shape: doctype, theme boot before first paint, meta and Open Graph block, favicon, stylesheet and script slots, the bar slot, the tail slot |
| `layouts/bar.html` | the public bar, once: the `#hyt-sitebar` host and the mount call |
| `layouts/assets.json` | the stylesheet and script order, once. Layers run tokens (1), chrome (2), type (3), base (4), page (5), components (6), motion (7) |
| `layouts/pages.json` | the pages the generator owns, and where each one's config lives |
| `layouts/config/<page>.json` | what only that page knows: title, description, body attributes, its own assets, whether it carries the bar, the dock and the tail |

A converted page keeps three hand-written regions (`<!-- @@head -->`, `<!-- @@top -->`,
`<!-- @@body -->`); everything outside them is written by the script, so a hand edit there is lost
on the next run. `node scripts/build/pages.js --check` is the guard, and today it prints
`[pages] 2 page(s) match the layout`: `pages/invite.html` and `pages/jobs.html` are converted, the
other 22 are not yet (section 13).

### 3.3 The modules that decide what a page can do

| Module | Lines | What it owns |
| --- | --- | --- |
| `catalog-store.js` | 6,965 | the catalogue in the browser: courses, providers, opportunities, saves, follows. What "the catalogue" means to every page |
| `local-api.js` | 2,652 | the demo backend in `localStorage`, used when no server answers |
| `shared-shell.js` | 2,388 | the workspace header and its menus |
| `workspace-dock.js` | 1,284 | the dock as a phone bar, a desktop rail and a sheet |
| `dock.js` | 1,063 | the dock the public pages draw |
| `api.js` | 998 | the account calls: login, register, session, profile, CV, password, sessions, deletion |
| `mobile-shell.js` | 681 | one mobile shell in three shapes, reading the section list the page already built |
| `guard.js` | 547 | the client-side page gate: `/auth/me`, then reveal, three cards, or a redirect |
| `server-mode.js` | 294 | the page-level writes: apply, save, follow, roadmap, approval |
| `dock-model.js` | 229 | the one destination list: five public destinations, and one list per role - including the provider's own page |
| `site-bar.js` | 145 | the public bar |
| `shared-core.js` | 54 | the one copy of `apiBase()`, `escapeHtml()` and the storage keys; an allowlist in `tests/shared-core.test.js` names every file that still keeps its own, so the list can only shrink |

`api-config.js` decides whether a page talks to an API at all; `api-data.js` sits in front of
`window.fetch` and answers a request for a shipped JSON file from the API in the shape the page
already expects; `api-required.js` draws the sentence a page shows when there is no server and
turns every write control off.

### 3.4 The page gate, in the browser and on the server

**In the browser.** `guard.js` is loaded on the four pages that state a role in
`data-allowed-roles`, right after the two prepaint scripts. It resolves `/auth/me`, then reveals the
page, draws a signed-out card, draws a wrong-workspace card, or redirects to
`auth.html?redirect=...`. It never trusts a locally stored
role. All four roles are known: an administrator, an employer, a student, and a provider, whose home
is `provider.html`.

**On the server.** `backend/middleware/page-gate.js` is mounted in `backend/app.js` before
`express.static`, and it refuses the document itself for three files:

| Document | Role |
| --- | --- |
| `/pages/admin.html` | `admin` |
| `/pages/student.html` | `student` |
| `/pages/employer.html` | `employer` |

No session is a 302 to `auth.html?redirect=<page>&error=login_required`; a bad session is the same
place with `session_expired`; the wrong role is a 403 with a small document that names the account
type the page is for; the right role gets the file with `Cache-Control: private, no-store` and
`Vary: Cookie`. The path is resolved the way `express.static` resolves it, so `/pages/admin` and
`/pages/%61dmin.html` are gated too, and a spelling the static handler would 404 is left a 404.
`tests/page-gate.test.js` holds the server's table against each page's own `data-allowed-roles`, so a
role change cannot land in one place only.

The static host has no server, so on the published site only the browser gate runs. That is the
whole difference between the two deployments, and it is why the API is described as the only real
gate: the document is hidden, the data is refused.

## 4. The API process

One Node process serves the site and answers `/api/v1` on the same port. There is no nginx, no
second service and no separate frontend deployment.

```
server.js -> app.js -> mode.js -> routes/*.api.routes.js -> lib/ -> db/mysql.js | db/mongo.js | lite/
                             \-> routes/legacy.bridge.js -> the first-generation routers
```

| File or folder | What it does |
| --- | --- |
| `backend/server.js` | starts the process |
| `backend/app.js` | builds the Express app: trust proxy, CORS, compression, request log, JSON body limits, the page gate, static files, `/api/v1`, the legacy bridge, the site's own 404 page, one error handler |
| `backend/mode.js` | resolves `DATABASE_MODE`: `full` mounts the MySQL and MongoDB layer, `lite` answers the same paths from `frontend/data`, `auto` probes MySQL and serves `full` when it answers |
| `backend/routes/*.api.routes.js` | 20 routers, 169 route registrations |
| `backend/routes/legacy.bridge.js` | anything the current routers do not answer falls through to the five first-generation routers (`auth`, `courses`, `opportunities`, `cv`, `registry`), 14 path branches |
| `backend/lite/routes.js` | 5,328 lines answering about 130 distinct paths from the shipped JSON, with `store.js` and `state.js` behind it |
| `backend/middleware/` | `auth.js`, `page-gate.js`, `rate-limit.middleware.js`, `schema-gate.js`, `error.middleware.js` |
| `backend/lib/` | 67 shared modules: row shapes, tokens, job identity, postings, admin scopes, the pipeline helpers |
| `backend/db/` | `mysql.js` pool, `mongo.js` collections and probe, `migrate.js` runner, `migration-plan.js`, `schema-state.js` |

### 4.1 Every endpoint the current routers answer

169 registrations across 20 files. The CV router adds six more (section 10), and the legacy bridge
still answers 14 path branches that this list does not cover. Two entries are dynamic paths rather
than one path each: the admin reports row link and `/data/<file>`.

| Router | Count | Endpoints |
| --- | --- | --- |
| `achievements.api.routes.js` | 5 | GET /achievements, POST /achievements, PATCH /achievements/:id, GET /achievements/:id/file, DELETE /achievements/:id |
| `admin.api.routes.js` | 41 | GET /admin/stats, GET /admin/users, GET /admin/reports, GET ${r.entity_type}:${String(r.entity_id)}, PATCH /admin/users/:id/role, PATCH /admin/users/:id/scopes, PATCH /admin/courses/:id/visibility, PATCH /admin/users/:id/status, GET /admin/team, DELETE /admin/users/:id, POST /admin/users/:id/head, GET /admin/courses, GET /admin/providers, GET /admin/connectors, GET /admin/verifications, GET /admin/sources, GET /admin/applications, POST /admin/sync, GET /admin/services, POST /admin/services/:service/ping, POST /admin/services/:service/restart, POST /admin/services/:service/stop, GET /admin/sync/status, GET /admin/sync/latest, GET /admin/pipeline, POST /admin/pipeline/verify, GET /admin/pipeline/source, GET /admin/pipeline/steps, POST /admin/pipeline/run, POST /admin/pipeline/walk, GET /admin/pipeline/run/:id, POST /admin/pipeline/run/:id/stop, POST /admin/pipeline/run/:id/review, GET /admin/pipeline/guards, GET /admin/pipeline/connections, GET /admin/pipeline/github, GET /admin/pipeline/github/jobs, GET /admin/pipeline/github/log, PATCH /providers/:id/status, DELETE /providers/:id, POST /admin/notifications |
| `auth.api.routes.js` | 21 | POST /register, POST /login, GET /me, GET /session-token, GET /session, POST /logout, GET /logout, PATCH /profile, PUT /onboarding, PUT /cv, GET /cv, GET /cv/file, DELETE /account, POST /forgot, POST /reset, GET /mail-status, GET /dev-mailbox, GET /sessions, POST /sessions/revoke, POST /password, POST /admin/provision |
| `badges.api.routes.js` | 1 | GET /badges |
| `catalog.api.routes.js` | 7 | GET /courses, GET /courses/:id, GET /providers, GET /providers/:slug, GET /tracks, GET /meta/facets, GET /search |
| `completions.api.routes.js` | 2 | GET /completions, GET /completions/skills |
| `cv.api.routes.js` | 1 | POST /cv/generate |
| `data.api.routes.js` | 14 | GET /data/courses-catalog.json, GET /data/providers.json, GET /data/provider-courses.json, GET /data/opportunities.json, GET /data/jobs-live.json, GET /data/tracks-hierarchy.json, GET /data/provider-logos.json, GET /data/courses-arabic.json, GET /data/counts.json, GET /data/skill-courses.json, GET /data/country-courses.json, GET /data/region-courses.json, GET /data/providers-first.json, GET /data/${file} |
| `employers.api.routes.js` | 9 | GET /employers/me, GET /employers/me/followers, GET /employers/team, POST /employers/invitations, GET /invitations/open, POST /invitations/accept, DELETE /employers/invitations/:id, PATCH /employers/team/:id, DELETE /employers/team/:id |
| `health.api.routes.js` | 4 | GET /health, GET /health/schema, GET /health/report, GET /stats |
| `media.api.routes.js` | 1 | GET /media/:id |
| `messages.api.routes.js` | 6 | POST /threads, GET /threads, GET /threads/:id, POST /messages, POST /messages/:id/reactions, POST /threads/:id/read |
| `opportunities.api.routes.js` | 8 | GET /internships, GET /internships/:id, GET /jobs, GET /jobs/:id, POST /opportunities/apply, POST /applications, GET /applications, PATCH /applications/:id/status |
| `postings.api.routes.js` | 11 | POST /opportunities, PATCH /opportunities/:id, POST /opportunities/:id/stop, POST /opportunities/:id/restore, DELETE /opportunities/:id, GET /opportunities/mine, GET /approvals, GET /employer/approvals, GET /employer/applicants, PATCH /employer/applicants/:id, PATCH /approvals/:id |
| `profiles.api.routes.js` | 7 | POST /profile/publish, GET /profile/publish, DELETE /profile/publish, GET /profiles/:id, GET /profiles, GET /profile/for-you, PUT /profile/for-you |
| `provider.api.routes.js` | 2 | GET /provider/me, GET /provider/courses |
| `roadmap.api.routes.js` | 7 | GET /roadmap, GET /roadmaps, GET /roadmap/skills, PUT /roadmap, POST /roadmap/projects, PATCH /roadmap/projects/:id, GET /roadmap/projects/:id |
| `social.api.routes.js` | 15 | POST /follows, GET /people, GET /people/:id/public, GET /people/:id, GET /follows, DELETE /follows/:id, GET /follows/feed, POST /saves, GET /saves, GET /saves/summary, DELETE /saves/:id, POST /saved-searches, GET /saved-searches, GET /notifications, POST /notifications/read-all |
| `tracks.api.routes.js` | 1 | POST /tracks/enroll |
| `trust.api.routes.js` | 6 | POST /reports, GET /reports, POST /reports/:id/reply, PATCH /reports/:id, GET /moderation/queue, POST /moderation/:id/decision |

**Total: 169.**

Three things about that list:

- `data.api.routes.js` is the API side of the shipped mirror: 14 paths that serve `frontend/data/*.json` through the API, so a page pointed at a server reads the same file it would have read from disk.
- `health.api.routes.js` carries the four paths an operator uses: `/health` (each store it tried and how long the probe took), `/health/schema`, `/health/report`, `/stats`.
- `admin.api.routes.js` is the largest router at 40 routes, and every one of them names the scope it needs (section 9).

### 4.2 Three data layers, one shape

MySQL, MongoDB and the shipped JSON all produce the same row shapes, and the response mappers are
shared, so a page cannot tell which one answered. That is what lets the same frontend run on a
laptop with no database, on the compose stack, and as static files.

| Layer | Mode | Answers |
| --- | --- | --- |
| `backend/routes/*.api.routes.js` + `db/mysql.js` | `full` | the 169 paths above, from MySQL and MongoDB |
| `backend/lite/routes.js` | `lite`, and `auto` with no MySQL | about 130 paths from `frontend/data`, writing into `.data/lite-state.json` |
| `backend/routes/legacy.bridge.js` | both | the 14 branches neither of the above answers |

A path that genuinely needs a database - reconciliation, the moderation queue, some admin reads -
answers 501 in lite mode with a sentence saying so, rather than pretending to work.

### 4.3 What is gated, and where

The API is the only real gate. Every account route reads the account id from the token and never
from the body or the query. `backend/middleware/auth.js` resolves each request in this order:

1. no `Bearer` header, or a token starting `simulated-token-`, is not a session at all;
2. the token must match a row in `app_sessions` that is neither revoked nor expired;
3. the account's `status` must be exactly `active`; an unreadable status is refused rather than assumed;
4. the account's `admin_scopes` rows are loaded onto the request.

Then `requireAuth` answers 401 without a session, `requireRole(...)` answers 403 for the wrong role,
and a scope check answers 403 for an administrator without that grant. An administrator holding no
scopes holds no permissions: the empty list is refused, never read as "all of them".

Refusals carry one shape, from `backend/lib/failures.js`: the same keys, a code for the client and a
sentence for the person, in full mode and in lite mode alike.

## 5. The data model

49 tables and 2 views, 583 columns, 60 foreign keys, built by 70 migration files. `backend/db/migrate.js`
also creates `schema_migrations` itself, so a live database holds 52 objects and a count of "what the
migrations leave" is 51.

The sentence to use, and the only one this repository quotes:

> **49 tables and 2 views, which is 51 objects, and 52 in a live database once the migrator's own
> `schema_migrations` is counted.**

### 5.1 How the schema is built

| Thing | Where it is | The rule |
| --- | --- | --- |
| The migrations | `database/mysql/{core,provider,employer,student,admin}/` - 20, 14, 9, 20 and 7 files | a file is never renamed, even when it moves between folders |
| The order | `database/mysql/manifest.json`, 70 entries, `seq` 1 to 70 | **the manifest is the schedule, the folders are a taxonomy.** Nothing sorts by file name |
| The runner | `backend/db/migrate.js` | applies each file in manifest order, writes one `schema_migrations` row per applied file, keyed on the file name |
| The ownership map | `database/mysql/tables.json` | which role folder owns each table and view, by the role that reads and writes the row, not the file that created it. `tests/migration-layout.test.js` fails if a migration creates an object that is missing here, or if a name is claimed twice |
| The drawing | `docs/architecture/erd.puml`, generated by `tools/make-erd.py` | regenerated from the same replay, so it cannot drift from the migrations unless someone forgets to rerun it |

Ownership, as `tables.json` states it (52 entries, `schema_migrations` and the two views included):

| Folder | Objects | Which |
| --- | --- | --- |
| core | 14 | `account_media`, `accounts`, `app_password_resets`, `app_sessions`, `app_users` (view), `message_reactions`, `message_threads`, `messages`, `notifications`, `roles`, `schema_migrations`, `seed_runs`, `sessions`, `users` (view) |
| provider | 12 | `arabic_courses`, `connector_sources`, `course_attributes`, `course_completions`, `course_listings`, `course_skills`, `courses`, `courses_catalog`, `provider_connector_runs`, `provider_connectors`, `providers`, `skill_index` |
| employer | 7 | `employer_invitations`, `employer_members`, `employer_postings`, `internship_skills`, `internships`, `job_skills`, `jobs` |
| student | 12 | `applications`, `completion_verifications`, `cv_files`, `follows`, `opportunity_applications`, `profile_publications`, `saved_items`, `student_achievements`, `student_course_enrollments`, `student_skills`, `student_profiles`, `user_roadmaps` |
| admin | 7 | `admin_head_transfers`, `admin_scopes`, `moderation_queue`, `record_verifications`, `reports`, `service_actions`, `verification_runs` |

### 5.2 The seven packages, and what each one is for

| Package | Tables | What it covers |
| --- | --- | --- |
| Identity and access | 13, one of them `schema_migrations` | `accounts` and the two views over it, the roles table, admin scopes and headship transfers, the session and password-reset rows, student profiles, account media, CV files, published profiles, achievements |
| Catalogue | 12 | providers, the connector registry, courses and everything hanging off a course, the skill index, the Arabic mirror, completions, the catalogue copy, enrolments, completion verifications, service actions |
| Opportunities | 8 | internships and jobs with their skills, employer postings, employer members and invitations, opportunity applications |
| Learner activity | 5 | applications, follows, saved items, roadmaps, earned skills |
| Messaging and trust | 7 | threads, messages, reactions, reports, the moderation queue, notifications, seed runs |
| Provider connectors | 3 | the connector registry, its runs, and the sources it reads |
| Record verification | 2 | verification runs and the records they produce |
| Views | 2 | `app_users` and `users`, read over `accounts` |

### 5.3 Two generations of the identity table

`database/mysql/core/016_accounts.sql` creates the one account table by **renaming** the old
`app_users` to `accounts`, then exposing `app_users` and `users` as views over it, so code written
against either older shape keeps working. Two consequences worth knowing:

- A count that follows only `CREATE TABLE` misses `accounts` entirely and draws it as an empty box.
  That is the defect `tools/count-schema-objects.py` exists to catch, and the reason it prints the
  line `the drawing matches the migrations` after the counts.
- `provider/030_provider_accounts.sql` extended `accounts.role` to a fourth value, `provider`, and
  deliberately leaves provider rows out of the legacy `users` view: the view maps role with
  `CASE admin 3, employer 2, ELSE 1`, and a provider would have read as a student.

### 5.4 The newest table

`student_skills` (migration `067`, 17 December) holds one row per skill a student has earned from a
finished roadmap step: the account, the skill, the source, and when. It is the only table added
since V11, and it is what the profile and the roadmap read to show what a person can do without
re-deriving it from completed steps each time.

### 5.5 Counting, and the four answers this repository used to give

`docs/architecture/HOW-TO-COUNT-THE-SCHEMA.md` is the record. The rule: replay the migrations in
manifest order, count `CREATE TABLE` as a table, `CREATE VIEW` as a view, `DROP TABLE` as a removal,
and `RENAME TABLE` as a move that keeps its kind; report `schema_migrations` separately, because the
migrator makes it, not a migration.

Run today, the script prints:

```
migrations replayed: 70
tables: 49
views:  2  ['app_users', 'users']
objects the migrations leave (tables + views, WITHOUT schema_migrations): 51
objects in a live database (WITH schema_migrations):                        52

erd.puml declares 52 entities, 52 of them distinct
  the drawing matches the migrations
```

## 6. The stores and the shipped dataset

There are three stores and the product reads all three.

### 6.1 MySQL, the relational side

The 49 tables and 2 views of section 5, behind `backend/db/mysql.js` (a `mysql2` pool). Every row the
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
`opportunities` and `ingestion_logs`, and `backend/sync/` writes `sync_log`. MySQL also has a
`courses` table and a `message_threads` table; the relational copy is the one the API reads, and the
Mongo copies are the collector's record and the run log.

The health probe builds its own client with a shorter timeout (`MONGO_PROBE_TIMEOUT_MS`, default
1500 ms) than the application client's five seconds, because the Kubernetes readiness probe waits
five seconds: a probe that waited out the driver's default made the pod flap at exactly that
boundary instead of settling on "not ready".

### 6.3 The shipped dataset, which is what a static host serves

`frontend/data/` is 45 JSON files at the top level plus four generated directories:

| Path | Files | What it is |
| --- | --- | --- |
| `frontend/data/*.json` | 45 | the catalogue, providers, opportunities, jobs, counts, covers, logos, maps, tracks |
| `frontend/data/course-shards/` | 128 | one shard of course rows per bucket, so a detail page fetches one file instead of the catalogue |
| `frontend/data/descriptions/` | 256 | course descriptions, split so a page loads only what it shows |
| `frontend/data/job-descriptions/` | 64 | the same for postings |
| `frontend/data/provider-shards/` | 256 | the same for providers |

The largest files, measured on disk:

| File | Size | Rows |
| --- | --- | --- |
| `courses-catalog.json` | 36 MB | 34,454 courses |
| `jobs-live.json` | 3.9 MB | 2,480 postings |
| `providers.json` | 2.1 MB | 5,476 providers |
| `manual-postings.json` | 900 KB | the hand-written internship rows |
| `opportunities.json` | 564 KB | 318 opportunities |

That first row is the price of the static deployment: a visitor on the published site downloads the
catalogue to search it in the browser, because there is no server to search it for them. The API has
a working full-text search (`GET /api/v1/search`); the pages filter the array they already loaded.

### 6.4 The figures the site prints about itself

`frontend/data/counts.json` is written by the export (`scripts/export/frontend-data.js`) and checked
by `scripts/ci/verify-data-counts.js`, which recomputes every number from the files and fails when
they disagree. As shipped on 21 December:

| Figure | Value |
| --- | --- |
| courses | 34,454 |
| guided projects | 159 |
| localisations | 1,757 |
| courses across catalogues | 36,211 |
| providers | 5,476 |
| providers with courses | 1,263 |
| track families | 31 |
| internships | 318 |
| jobs | 2,480 |
| provider logos | 1,931 |
| countries | 193 |
| providers with a country | 3,641 |

`docs/architecture/data-figures.md` maps each printed figure to the file it is counted from;
`figure-sources.md` lists the commands.

### 6.5 The same data, twice

Most of what a page shows can arrive two ways, and which one it is decides what the page can do:

| Data | Mirror file | API path |
| --- | --- | --- |
| Courses | `data/courses-catalog.json` | `GET /courses?page=&limit=` (max 200 a page), `?all=1` |
| Course detail | `data/course-shards/NNN.json` | `GET /courses/:id` (adds the MongoDB document) |
| Providers | `data/providers.json` | `GET /providers` |
| Jobs | `data/jobs-live.json` | `GET /jobs` |
| Opportunities | `data/opportunities.json` | `GET /internships`, `GET /opportunities` |
| Track ladders | `data/track-ladders.json` | none |
| Counts | `data/counts.json` | `GET /stats` |

The mirror is not a cache: it is the shipped copy, and `frontend/js/api-data.js` swaps the API in
for a mirror fetch when one is configured, in the shape the page already expects. A page that looks
right with no server can still disagree with the API, which is why the count guards exist (section 12).

## 7. Ingestion and enrichment

One scheduled run fetches the catalogue and commits it. There is no orchestrator service: the
schedule is a cron in the workflow and the workflow runs the stages as ordered steps.

### 7.1 The run, step by step

`.github/workflows/daily-catalog-sync.yml`, `cron: '0 4 * * *'` plus `workflow_dispatch`. The job is
one `sync-catalog` job of 32 named steps:

1. Checkout Repository
2. Setup Node.js 20
3. Install Backend Dependencies
4. Install Dependencies
5. Run Multi-Provider Ingestion Pipeline
6. Refresh live jobs board
7. Fetch provider catalogues
8. Stop if the fetch fell below the floor
9. Merge the cards the registry says are one course
10. Copy the fetched tree aside for the comparison
11. Build the schema
12. Seed the database from what the fetch wrote
13. Export the projection from the database
14. Prune the duplicate entries the export has shipped
15. Re-measure the unbacked rows
16. Rebuild the provider connectors and the coverage totals they carry
17. Re-check every card image URL
18. Rebuild the card image map from those verdicts
19. The client's card map is the record it copies
20. Internship seed rows must not be course pages
21. The fetch and the database must agree
22. The shipped data must match the database
23. Hand-added link health
24. Internship postings the boards have taken down
25. Rebuild everything the catalogue is the source of
26. The derived files are what the catalogue produces
27. Write the data run report
28. Verify data counts before committing
29. Move the floor to what this run shipped
30. The repository's own tests pass on this tree
31. Commit Updated Catalog Data
32. Keep the run report on failure

The shape those steps describe:

```
registry -> connectors -> normalizer -> gate -> dedupe -> publish -> export -> derive -> guard -> commit
```

| Stage | Where it lives | What it does |
| --- | --- | --- |
| Source registry | `database/registry/providers/providers.json`, `BOARDS[]` in `scripts/ingestion/ats-jobs-ingestion.js`, `VERIFIED_INTERNSHIP_SOURCES[]`, `CANONICAL_OPEN_COURSES[]` | which providers and boards are read, and which are paused |
| Connectors | `scripts/ingestion/reverse-api-ingestion.js`, `scripts/ingestion/ats-jobs-ingestion.js`, `scripts/ingestion/run-providers.js`, `scripts/ingestion/providers/` | one reader per source family, each with its own paging and failure mode: Coursera's `courses.v1` and `partners.v1`, the canonical open-course pages, MIT OCW, OpenLearn, and the ATS boards (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Amazon.jobs) |
| Normalizer | `backend/lib/shapes.js` (`toRow`, `makeRow`) | one row shape for every source; a field the source does not state is left empty, never filled in |
| Gate | the HTTP 200 and image checks, `isSoft404()`, `isGenuineInternshipTitle()`, `scripts/ingestion/lib/page-identity.js`, `scripts/ci/verify-seed-kinds.js` | a record that fails is counted and dropped, never published |
| Dedupe | `normaliseUrl()`, `slugOfUrl()`, `backend/lib/job-identity.js`, `scripts/ci/course-merges.js` | one posting, one canonical URL, one row; a refetched row replaces its copy, a row not fetched tonight keeps the copy it had |
| Publish | the write block in `reverse-api-ingestion.js`, then `npm run migrate` and the seed | the database is built from what the fetch wrote |
| Export | `npm run data:export` (`scripts/export/frontend-data.js`) | every catalogue copy in one run |
| Derive | `scripts/build/rebuild-derived.js` | the seven files that are derived from the catalogue, rebuilt in the same run (7.3) |
| Guard | `data-floor.js`, `data-diff.js`, `data:check`, `verify-data-counts.js`, `verify-unbacked-rows.js`, `verify-client-map.js` | nothing is committed unless every step is green, so the site keeps the last good data |
| Commit | the last step | one commit, with the run report kept as an artifact when a step fails |

There is no model call anywhere in this path. Every field is read from the source or left empty.

### 7.2 The numbers the last shipped run carries

Read from `meta` inside `frontend/data/jobs-live.json`, which is dated 16 December 2026:

| Figure | Value |
| --- | --- |
| boards in the run | 57, across 7 ATS systems (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Amazon.jobs) |
| postings the boards offered | 11,950 |
| rows the per-board cap left out | 1,831 |
| rows the file ships | 2,480, because a posting not fetched that night keeps the copy it had |

The catalogue side, from `counts.json` (21 December): 34,454 courses from the Coursera API, the
canonical open-course pages, MIT OpenCourseWare, OpenLearn and the free-platform lists, plus 318
internships and 457 hand-written rows in `manual-postings.json` - rows an administrator added for
providers no collector reaches, each recording who added it, when, the page its facts were read from
and the status of its link. Those 457 are read beside the catalogue and never inside it, so
`counts.json` counts only what a collector fetched.

### 7.3 What a run rebuilds because the catalogue moved

Seven files are derived from the catalogue, and not one of them is written by the fetch or by the
export. On 15 December a run rewrote the catalogue and committed a tree that thirteen of the
repository's own tests reject: shards still describing the previous catalogue, `skill-courses.json`
and `cv-index.json` still carrying 11 December's date, the globe's pins counting 5,347 providers
against 5,372, roadmap ladders spelling two providers the old way. `scripts/build/rebuild-derived.js`
exists so that cannot happen again, and it is step 25 of the run:

| Derived file | Written by | What it is |
| --- | --- | --- |
| `frontend/data/course-shards/` | `scripts/build/course-shards.js` | the one row a detail page fetches, keyed by course id |
| `frontend/data/skill-courses.json` | `scripts/build/skill-courses.js` | for each skill, the course the catalogue offers for it, or "none" |
| `frontend/data/cv-index.json`, `frontend/js/cv-engine.js` | `scripts/build/build-cv-index.js` | the index the CV matcher reads, and the browser copy of the matcher |
| `frontend/data/earth-pins.json` | `scripts/build/earth-pins.js` | the globe's pins and the provider totals they are counted from |
| `frontend/data/track-ladders.json` | `tools-roadmap/build.py` | the 31 ladders, every step naming a course id and copying that row's own title and provider |
| `frontend/data/course-instructors.json` | `scripts/ingestion/coursera-instructors.js` | who teaches each Coursera course, from Coursera's own public API |
| `frontend/data/provider-shards/` | `scripts/build/provider-shards.js` | the provider shards a provider page fetches |

### 7.4 What a run reads over the network, and what protects a source

Everything is plain HTTP through node's own `http`/`https` in
`scripts/ingestion/providers/lib/http.js`: one helper that follows up to four redirects, retries
three times with a 750 ms backoff and times out at 20 seconds. Pages are parsed with cheerio plus
the schema.org `JobPosting` block when a page publishes one. A headless browser exists as the second
tier of the page reader for pages the HTTP tier marks unreadable, and it is measured rather than
assumed: on 30 live posting pages across 9 ATS hosts, the first tier produced the same 18 records in
3.2 s that the second produced in 37.9 s, and the second was needed on 2 of the 30.

Nothing is fetched behind a login, and no source is read by signing in. If a board starts requiring
authentication, its postings stop arriving rather than being worked around.

What protects a provider from the link-health passes is not a rate limit but the mass-dead guard:
when a host's refused rows exceed a quarter of its own rows or 20, whichever is smaller, the pass
writes nothing, keeps last night's verdicts and fails loudly, because a provider that refuses us does
it in one night and a provider that dies takes weeks.

### 7.5 What it refuses to publish

- **A page must be about the row it fills.** `scripts/ingestion/lib/page-identity.js` checks the
  row's title, provider and canonical URL against the page's title, headings, canonical link and the
  URL that answered. A page whose words say nothing about the row is refused, and the refusal is
  recorded with the row id and the URL rather than the row being dropped. The address alone is not
  enough: the page that carried gambling copy on 13 December was served from the row's own host at
  the row's own URL.
- **An image must belong to the page the record points at**: the page's own site, an address that
  names it, or a CDN recorded for that site in `database/registry/image-cdns.json`.
  `scripts/build/card-images.js` applies that rule to the whole map, and the nightly run re-checks
  every image URL (`check-card-images.js`) and rebuilds the map from the verdicts.
- **A row is a course, an internship or a job by the list it arrived on**, not by anything inside it.
  `scripts/ci/verify-seed-kinds.js` asks the page behind every internship seed row whether it reads
  like a course page; a finding stops the run, because which list a row belongs on is the owner's
  decision.
- **A fetch that drops rows fails loudly and leaves the shipped files alone.** `data-floor.js` holds
  a floor per file and refuses a run that falls below it by more than one percent, and `data-diff.js`
  compares what the fetch wrote with what the database holds.

### 7.6 Enrichment, images and the Arabic mirror

| Piece | Where | What it does |
| --- | --- | --- |
| Course enrichment | `scripts/enrichment/` (`build-course-enrichment.js`, `apply-course-enrichment.js`, `recompute-course-skills.js`, `build-track-skills.js`, `coverage.js`, `read-course-pages.js`), registry in `database/registry/course-enrichment.json` | reads a course's own page for the fields the feed does not carry, and writes only what the page states |
| Skills | `backend/lib/course-enrichment.js`, `backend/lib/skill-prune.js`, `skill_index`, `course_skills` | the vocabulary a course is tagged with, and the index the CV matcher and the roadmap read |
| Card images | `scripts/build/card-images.js`, `check-card-images.js`, `scripts/covers/` (covers, logos, mark ink), registry `image-cdns.json`, `covers.json`, `card-images-stored.json` | which image a card may show, and from where |
| Provider marks | `scripts/logos/` (`build-logo-pairs.js`, `apply-mark-verdicts.js`, `png-mask.js`), `database/registry/company-logo-sources.json` | a provider's logo and wordmark, cut and paired |
| Arabic mirror | `database/mongodb/courses-arabic.json`, `frontend/data/courses-arabic.json`, `backend/lib/arabic-names.js`, migration `070` | Arabic course titles and Arabic name folding, so a search for هنا finds هناء |

### 7.7 The schedule, which was off and is back on

The cron is `0 4 * * *`. It was commented out from 13 to 15 December, and the file says why: a
scheduled run on 13 December failed at the seed because the registry carried one opportunity id
twice, and a hand-dispatched run on 14 December failed the new fetch-versus-database guard by 205
MIT OpenCourseWare rows. Both conditions the pause named were then met, the first full run since 8
December committed its own rows on 15 December (run 49570662095), and the owner asked for the
schedule back. The file also records what it does not do: it does not run the node suite, which is
why the derived-file rebuild of 7.3 lives inside the run rather than in a later job.

### 7.8 The overlap worth knowing about

The same 457 hand-written rows are checked twice in one run by two scripts with two different rules.
`scripts/ci/manual-link-health.js` decides by where the request landed and whether the row's title is
on the page (`course`, `sign_in`, `listing`, `dead`); `scripts/ci/run-report.js` decides by the
status code alone (`alive`, `blocked`, `dead`, `unknown`). Both run, they can disagree about the same
row on the same night, and nothing reconciles them. Which rule is the authority is a decision, not a
bug, and it has not been made (section 13).

## 8. Accounts, roles and permissions

Four account types, one session mechanism, seven admin scopes, and a second permission model inside
an employer account.

### 8.1 The four roles

| Role | What it is | Its page |
| --- | --- | --- |
| `student` | the person the product is for: browse, save, plan, apply | `pages/student.html` |
| `employer` | publishes postings and screens applicants, as a company seat | `pages/employer.html` |
| `admin` | the console, behind seven named permissions | `pages/admin.html` |
| `provider` | a course provider's own seat, bound to one provider slug | `pages/provider.html`, `pages/provider-settings.html` |

`accounts.role` is an ENUM of those four. The `provider` value came with
`database/mysql/provider/030_provider_accounts.sql`, which also added `accounts.provider_slug` and
extended `messages.sender_role`, and it leaves provider rows out of the legacy `users` view on
purpose (section 5.3).

### 8.2 How a session is decided

A sign-in returns an opaque bearer token. The server stores `sha256(token)` in `app_sessions` with
`expires_at` and `revoked_at`, and `backend/middleware/auth.js` resolves each request in this order:

1. no `Bearer` header, or a token starting `simulated-token-`, is not a session at all;
2. the token must match a row that is neither revoked nor expired;
3. the account's `status` must be exactly `active`; an unreadable status is refused rather than assumed;
4. the account's `admin_scopes` rows are loaded onto the request.

The page gate reads the same session from a cookie rather than a header
(`backend/lib/session-cookie.js`), because a browser asking for a document cannot send a header the
gate can read. The cookie authenticates the document request and nothing else: no endpoint acts on
it, and `tests/page-gate.test.js` asserts that.

### 8.3 The seven admin scopes, and where each one gates

`backend/lib/admin-scopes.js` is the one list:

`approve_posts`, `moderate_reports`, `answer_support`, `manage_users`, `manage_catalogue`,
`view_numbers`, `manage_settings`.

Where they actually gate, read from the routes at this commit:

| Scope | Routes that require it |
| --- | --- |
| `manage_catalogue` | 29 admin routes: courses, providers, connectors, verifications, sources, sync, services, the whole pipeline control |
| `manage_users` | 8: `/admin/users` and its role, scope, status, head and delete paths, `/admin/team`, `/admin/applications` |
| `approve_posts` | 2: `GET /approvals` and `PATCH /approvals/:id` |
| `moderate_reports` | 1: `GET /admin/reports` |
| `answer_support` | 1: `POST /admin/notifications` |
| `view_numbers` | 1: `GET /admin/stats` |
| `manage_settings` | 1: `GET /auth/dev-mailbox`, the development mailbox reader |

An administrator holding no scopes holds no permissions: the empty list is refused, never read as
"all of them". The console hides every section the account does not hold, and the API refuses the
section's routes as well, so a hidden control is not a 200.

### 8.4 The employer's own permission model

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
it will grant, who sent it, and who accepted it.

### 8.5 Where a role is decided, and the four gaps that used to be here

Five files decide what a role may do, and at V11 two of them did not know the provider existed:

| File | What it decides | Knows `provider`? |
| --- | --- | --- |
| `backend/middleware/auth.js` | what the API allows | yes |
| `backend/middleware/page-gate.js` | which documents the server refuses | yes: four documents, the provider seat's settings among them |
| `frontend/js/guard.js` | which page opens in the browser | yes: a provider is sent to `provider.html`, not told it is a student |
| `frontend/js/dock-model.js` | which destinations a role's dock shows | yes: the provider has its own destination |
| `frontend/js/auth.js` | where a sign-in lands and which pages it may return to | yes: `provider.html` is a return target |

The four inconsistencies the previous architecture note listed are closed in the code at this
commit: the guard knows four roles, `auth.js` returns a provider to its own page, `dock-model.js` has
a provider destination, and the provider's public page is deliberately not behind the provider role.
What remains is narrower and is listed in section 13: the provider **settings** page states a role
the server gate does not enforce.

## 9. The admin console

One page, `pages/admin.html`, 455 KB, behind `admin` in both gates. It is five groups and ten pages,
drawn from one list.

| Group | Pages |
| --- | --- |
| Platform | Overview, Attention, Charts, Pipeline |
| People | People, Approvals |
| Content | Catalog & Providers, Reports |
| Support | Messages |
| Account | Settings |

`frontend/js/admin-groups.js` owns that list, and the bar each group carries is drawn into every
member page from it, so the five cannot drift apart. A group with a single destination draws no bar:
a bar that switches between one page is a title band, not a switch.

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

**The pipeline control is new since V11.** The console can now run the catalogue pipeline from the
browser instead of waiting for the cron: 14 routes under `/admin/pipeline` (verify, source, steps,
run, walk, run status, stop, review, guards, connections, the GitHub run, its jobs and its log), all
behind `manage_catalogue`, backed by `backend/lib/pipeline-{runner,steps,guards,connections,github}.js`
and `data-pipeline.js`. A run started there records what it answered, which is what the
`Record what the pipeline answered [skip ci]` commits in the history are.

What the console does not do: it does not edit a course's content (it sets visibility), it does not
read student-to-student messages unless they were reported, and it does not create accounts except
through the provisioning form on the sign-in page.

## 10. The CV engine

The CV feature is deterministic. The same text always produces the same profile, the same score and
the same order of results, which is what makes the answer explainable to the person who uploaded the
file. No model provider is called in the analysis.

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

Seven routes: `POST /cv/analyze`, `POST /cv/analyze/stream`, `GET /cv/sample`, `GET /cv/sample.txt`,
`POST /cv/parse-keywords`, `GET /cv/ats-keywords` in the CV router, and `POST /cv/generate` in
`cv.api.routes.js`. All but the last run with no database at all: the router is mounted before the
mode split in `backend/app.js`, so it answers in `lite` mode from the shipped dataset.

`POST /cv/generate` is the only endpoint in the product that can call a model, and only when
`GEMINI_API_KEY` is configured; without the key it returns a fixed template. Nothing in the nightly
pipeline uses it.

The five tracks it reads: `ai-deeplearning`, `cybersecurity`, `cloud-devops`, `fullstack-web`,
`data-science`, each with its own keyword list in `backend/cv/router.js`, extended by the curated ATS
lexicon.

What to watch: the analysis is only as good as the catalogue's skill vocabulary. A skill the
catalogue does not carry cannot be found in a CV, so a gap in the catalogue reads as a gap in the
person.

## 11. Build and deploy

Four ways to run the same code. One of them is the deployment; the others exist so the thing can be
demonstrated and tested.

| Shape | What runs | Where it is defined |
| --- | --- | --- |
| One container | the app serves the site and `/api/v1` on one origin, against MySQL and MongoDB | `Dockerfile`, `docker-compose.yml` |
| Static files | `frontend/` alone, no API: the catalogue works, the account surfaces say they are read-only | `.github/workflows/deploy.yml` |
| Kubernetes | the same stack as manifests, never applied to a cluster | `k8s/`, whose README says so |
| A plain machine | `npm start` (auto), `npm run start:full`, `npm run start:lite` | `package.json` |

### 11.1 The image and the compose stack

`Dockerfile` is the only image file in the repository, and it is two stages: a dependency stage that
proves `mysql2` and `mongodb` actually load before the image is called built, and a runtime stage on
`node:20-alpine` running as the unprivileged `hyt` user. `scripts/docker/docker-entrypoint.sh` waits for
both databases, migrates, seeds on first boot, then serves.

| Service | Image | Port | Notes |
| --- | --- | --- | --- |
| `app` | built from `Dockerfile` | 3000 | waits for both health checks, then serves the site and the API |
| `mysql` | `mysql:8.0.36` | 3306 (`MYSQL_PORT_PUBLISHED`) | volume `mysql-data` |
| `mongodb` | `mongo:7.0.14` | 27017 (`MONGO_PORT_PUBLISHED`) | volume `mongo-data` |

The container refuses to start unless `DATABASE_MODE=full`: the image exists to serve the database,
not the shipped dataset. `npm run start:lite` on a checkout is the way to run the dataset-only demo.

### 11.2 Kubernetes

`k8s/` holds nine manifests: namespace, config map, secret template, MySQL, MongoDB, the app
(2 replicas), an ingress, an ingestion CronJob and a migrate-and-seed Job. Nothing in the folder has
been applied to a cluster, there is no cluster and no `kubectl` where they were written, and
`k8s/README.md` says exactly that. They are checked mechanically (YAML parses, every referenced name,
port and env key resolves to something the repository defines), not by running them.

### 11.3 The variables that change behaviour

Every name is read by `backend/config/env.js`.

| Variable | Why it matters |
| --- | --- |
| `DATABASE_MODE` | `full`, `lite` or `auto`; the one switch between the database and the shipped dataset |
| `PUBLIC_ORIGIN` | the only thing a password-reset link is built from. Unset means no reset mail is sent, and the app says so at boot |
| `TRUST_PROXY` | off by default. On, `X-Forwarded-Host` and `X-Forwarded-For` are believed, which is right behind a proxy and wrong when the port is reachable directly |
| `ALLOWED_ORIGINS` | blank allows the host the request arrived on and nothing else |
| `TOKEN_SECRET`, `TOKEN_TTL_SECONDS`, `BCRYPT_ROUNDS` | token signing and session lifetime; the session row in MySQL is what actually authenticates |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | required by the compose stack, no default. `scripts/admin/ensure-admin.js` creates that account on first boot only when the database holds no admin |
| `DEMO_PASSWORD` | the seeded demo accounts. Unset in a deployment, the seed generates one and prints it once |
| `GEMINI_API_KEY` | optional, used only by `POST /api/v1/cv/generate` |
| `MONGO_PROBE_TIMEOUT_MS` | the health probe's own timeout, 1500 ms by default, shorter than the readiness probe's five seconds |
| `LITE_STATE_FILE` | where lite mode keeps its state; `.data/lite-state.json` by default |

### 11.4 The seven workflows

| Workflow | Trigger | What it does |
| --- | --- | --- |
| `ci.yml` | push, pull request, dispatch | 13 jobs: which paths changed, architecture and asset standards, the security audit, the Playwright shards (14), the unsharded browser suites, the browser gate, the node suite, team metrics, the executive quality gate, the data path, the migration manifest check, full-mode boot, and the job that records the check results |
| `deploy.yml` | push to `main` touching `frontend/**` or `database/**`, dispatch | verifies the data counts, stamps asset versions with the commit sha, uploads the Pages artifact, deploys the static site |
| `daily-catalog-sync.yml` | `cron 0 4 * * *`, dispatch | the 32-step collector of section 7, ending in one commit |
| `page-verify.yml` | push, pull request, dispatch | every page in a real browser |
| `stack-smoke.yml` | push, pull request, dispatch | `docker compose` end to end: health reports both databases, the seeded counts answer |
| `team-metrics.yml` | dispatch | regenerates the team metrics document |
| `sprint-monitor.yml` | `cron 0 8 * * *` | the sprint deadline monitor |

Two notes carried over because they still decide how the suite behaves: for an intermittent node
test timeout see `docs/architecture/node-ci-stall.md`; for why the Playwright shards run two tests at
a time and what more workers cost, see `docs/architecture/playwright-worker-count.md`.

## 12. The tests

Two runners and a set of guards. The guards are the part that matters most: they are what stops a
plausible file from being wrong in a way no test would notice.

### 12.1 The node suite

`npm test` runs `scripts/test/run-tests.js`, which reads `tests/test-list.txt` - 264 test files, one path
per line, sorted - and runs them as one `node --test --test-force-exit --test-timeout=60000`
invocation, then 18 data and generated-file checks, then `tests/run-api-if-databases.js`.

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
| `data-floor.js --no-loss`, `data-floor.js --exact` | no file fell below its recorded floor, and the totals are what the files say |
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

### 12.2 The browser suite

93 Playwright specs in `tests/*.spec.ts`, run on two projects - mobile at 375x812 and desktop at
1440x900 - and split into 14 shards in CI. The suite runs against the real Express app in `lite`
mode on port 4322 and the static site on 4321, with its own lite state file per run so a run cannot
inherit the previous one. Both Playwright packages are pinned to an exact version on purpose: the
bundled Chromium 159 crashes the renderer on the sign-in overlay at phone width, and the config
records the measurement that proved it and the browser that does not.

The unsharded job runs the specs that need no Playwright runner (the guards, the static checks, the
navigation and responsive passes that drive the page directly).

### 12.3 The guards that are not tests

| Guard | What it refuses |
| --- | --- |
| `scripts/ci/site-bar.js` | a page that keeps its own copy of the public bar, a mount without its script, a script without its mount, more than one mount on one host |
| `node scripts/build/pages.js --check` | a page that disagrees with the layout it is generated from |
| `tests/shared-core.test.js` | a tenth copy of `apiBase()` or `escapeHtml()` outside the allowlist |
| `tests/migration-layout.test.js` | a migration that creates an object `tables.json` does not own, or a name claimed by two folders |
| `tests/mermaid-erd-current.test.js` | a domain cut of the ERD that no longer matches `erd.puml` |
| `tests/architecture-pdfs-have-sources.test.js` | a PDF in `docs/architecture/` with no `.puml` beside it, unless it is the one named exception |
| `python3 docs/architecture/tools/check-versioned-titles.py` | a versioned source with a title directive, a source that differs from its recorded render hash, a missing SVG, PNG or PDF |
| `tests/page-gate.test.js` | a server gate table that disagrees with a page's own `data-allowed-roles`, in either direction: an entry that names the wrong roles, and a page that states a role and is not in the table |
| `tests/test-suite-wiring.test.js` | a test file on disk that the list does not name |
| `scripts/ci/commit-author-guard.js` | a commit whose author is not the owner's one identity (`EngMohamedElabsy <251619937+EngMohamedElabsy@users.noreply.github.com>`), or an approved teammate address |

## 13. What is not covered yet

Named rather than left out, because a gap that is written down is one the owner can decide about.

| # | Gap | What it means in practice |
| --- | --- | --- |
| 1 | **The layout build owns 2 of 24 pages.** `pages/invite.html` and `pages/jobs.html` are generated from `layouts/`; the other 22 still carry their own head, bar and tail. | Changing a shared thing still means editing many files on those 22. The build and its `--check` exist, and each page is converted one at a time. |
| 2 | **Two shells, and six pages with neither.** The public bar is `site-bar.js` on 8 pages; the workspace header is `shared-shell.js` on 10. | A change to "the header" is still two changes, in two modules, for two kinds of page. |
| 3 | **Closed in the change that carries this document.** `pages/provider-settings.html` stated `data-allowed-roles="provider"` while `page-gate.js` gated three documents and did not know it, so the page was served to anyone; its `<title>` also read "Employer Workspace". | The page is now the gate's fourth document, its head describes itself, and `tests/page-gate.test.js` fails when any page states a role the gate does not know. Kept in this list because a gap that closed on the day it was written is still worth seeing. |
| 4 | **Two scope vocabularies.** `backend/lib/admin-scopes.js` declares the seven real scopes; `SCOPE_PLAIN` in `admin.api.routes.js` carries seven different names (`manage_content`, `manage_services`, `publish_roadmap`, ...) for the sentence a refusal prints. | A refusal for a scope that is not in the plain map prints "this action". Nothing is mis-gated, but the vocabulary has two spellings. |
| 5 | **Three implementations of one API surface.** 169 endpoints in the current routers, about 130 paths in `backend/lite/routes.js`, 14 branches in the legacy bridge. | A new endpoint has to be added in more than one place or it exists in one mode and not the other. Lite answers 501 for the paths that need a database. |
| 6 | **The published site downloads the catalogue.** `courses-catalog.json` is 36 MB for 34,454 rows, and a visitor on the static host fetches it to search it in the browser. | The static deployment is slow on a phone and expensive on mobile data; the API's own search is not used by any page. |
| 7 | **Two rules judge the same 457 link-health rows and nothing reconciles them** (section 7.8). | The same row can be `dead` in one file and `alive` in the other on the same night. This wants a decision. |
| 8 | **`erd-icons.pdf` is an original drawing, not an export.** Hand-made on 15 December 2026: 48 tables and 2 views with a glyph per table family, and the one PDF in `docs/architecture/` with no `.puml` beside it, kept as a named exception in `tests/architecture-pdfs-have-sources.test.js`. | It cannot be regenerated because nothing made it, and it is a snapshot: the migrations now create 51 tables. Kept deliberately for the drawing; not carried as a debt. |
| 9 | **The Kubernetes manifests have never been applied.** | They parse and their references resolve; they have not been run on a cluster. |
| 10 | **This document set has drifted before.** `docs/architecture/current-system.md`, `system-map.md` and the seven numbered notes describe the system at 13-16 December: they still say 51 objects, 158 endpoints and four known role inconsistencies, all of which changed since. | V12 is the current account. The older notes are the record of what was true then, and are not kept in step. |
| 11 | **Lite mode writes to a JSON file, not a database.** `LITE_STATE_FILE` (`.data/lite-state.json`) is the whole store in that mode. | It is a demo and a test surface, not a deployment: two processes do not share it, and a container restart loses it. |

## 14. How the numbers were made

Every figure in this document is reproducible from the tree. These are the commands.

```bash
# the schema: 70 migrations, 49 tables, 2 views, and whether the drawing agrees
python3 docs/architecture/tools/count-schema-objects.py .

# regenerate the ERD from the same replay (49 tables, 2 views, 60 foreign keys)
python3 docs/architecture/tools/make-erd.py

# the versioned sources: no title directive, hash matches the recorded render, renders exist
python3 docs/architecture/tools/check-versioned-titles.py

# the page build and the one public bar
node scripts/build/pages.js --check          # [pages] 2 page(s) match the layout
node scripts/ci/site-bar.js                  # one bar: no page keeps a copy

# the files
ls frontend/*.html frontend/pages/*.html | wc -l        # 24
ls frontend/js/*.js | wc -l                             # 114
ls frontend/css/*.css | wc -l                           # 32
ls frontend/data/*.json | wc -l                         # 45
ls frontend/data/course-shards | wc -l                  # 128
ls frontend/data/descriptions | wc -l                   # 256
ls frontend/data/job-descriptions | wc -l               # 64
ls frontend/data/provider-shards | wc -l                # 256

# the API: 169 registrations across the 20 current routers
grep -rhoE "\.(get|post|put|patch|delete)\(\s*['\"\`][^'\"\`]+" backend/routes/*.api.routes.js | wc -l

# the tests
grep -cvE '^\s*(#|$)' tests/test-list.txt               # 264
ls tests/*.spec.ts | wc -l                              # 93

# the shipped figures
python3 -c "import json;d=json.load(open('frontend/data/counts.json'));print(d['courses'],d['providers'],d['jobs'],d['internships'])"
```

The ERD in this folder was rendered with the toolchain the repository pins:

```
plantuml 1.2024.7
openjdk 11.0.30
dot - graphviz 2.43.0
flags: -tpng -Sdpi=140 for the png, -tsvg for the svg
PDF: PyMuPDF conversion from the matching SVG
```

`v12-architecture.pdf` beside this file is this README rendered end to end, with the ERD inline. It is generated from the markdown rather than written by hand, so the
document and the PDF cannot disagree.

---

[Previous: V11](../v11-2026-12-14-employer-team-media-cv/README.md) | [All versions](../README.md)
