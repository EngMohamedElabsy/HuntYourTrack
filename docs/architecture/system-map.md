# The system map

What exists, what it is for, what it loads, and what it reads.

Measured on `main` at `90ace46` (the #2178 merge), on 13 December 2026. The route and page
inventory below was taken from the code and then checked against a running process:
`DATABASE_MODE=lite node backend/server.js` on port 3111, every page and every asset it
references fetched, and every API path called as each of the four roles. Where a number
appears here it came from that run or from a file measured on disk, not from the README.

The README describes a smaller product than the one in the repository. This map follows the
code.

---

## 1. Three layers

**The site.** `frontend/` is plain HTML, CSS and vanilla JS with no build step. Twenty pages
plus `404.html`, served by the same process as the API. Each page carries its own markup
inline: `index.html` is 167 KB, `pages/student.html` 170 KB, `pages/admin.html` 343 KB, before
any script runs.

**One Express process, two modes.** `backend/app.js` builds one app. In `full` mode it mounts
the modular routers under `/api/v1`; in `lite` mode the same paths are answered from the JSON in
`frontend/data` by `backend/lite/routes.js`, so the site works with no MySQL and no MongoDB.
Anything the new API does not answer falls through to the original modular backend
(`backend/routes/legacy.bridge.js`).

**Storage.** MySQL for accounts, catalogue and student rows; MongoDB for course detail documents
and the Arabic localisation blob; and a mirror of most of it as JSON under `frontend/data/`, which
is what a page reads when no API is behind it. The mirror is not a cache: it is the shipped copy,
built by `scripts/export/frontend-data.js`.

```
browser ──> static page ──> frontend/js/api.js ──> /api/v1/* ──> MySQL / MongoDB
                    │
                    └──> frontend/data/*.json  (when no API is configured)
```

The switch is `frontend/js/api-config.js`: a page uses the API when it was loaded with `?api=` or
`localStorage.hytApiBase` is set, or when `/api/v1/ping` answers on the same origin.
`frontend/js/api-data.js` sits in front of `window.fetch` and answers a request for one of the
mirror files from the API instead, in the shape the page already expects.

---

## 2. Every route and page

Twenty-one addresses. "Guard" is the page's own `data-allowed-roles`; an empty cell means the page
has no guard and anyone may load it.

| # | Route | Title | What it is for | Guard | Main modules | Main endpoints | Main tables |
|---|-------|-------|----------------|-------|--------------|----------------|-------------|
| 1 | `/` and `/index.html` | HuntYourTrack | Landing page: globe, totals, a reviewed row of courses and internships | none | catalog-store, home-rows, opportunities, hero-galaxy, dock | `/courses` (full hydrate), `/saves`, `/follows`, `/notifications`, `/stats` | courses, course_skills, providers, saved_items, follows, notifications |
| 2 | `/pages/courses.html` | Global Courses Catalogue | The catalogue with filter rail and for-you strip | none | catalog-store, filter-rail, for-you, opportunities | `/courses`, `/providers`, `/tracks`, `/meta/facets`, `/saves`, `/follows` | courses, course_skills, providers, saved_items, follows |
| 3 | `/pages/internships.html` | Verified Internships & Training | Internship board, filters, apply | none | opportunities, filter-rail, for-you | `/internships`, `/saves`, `/applications`, `/notifications` | internships, internship_skills, employer_postings, applications, saved_items |
| 4 | `/pages/jobs.html` | Jobs | Job board, apply, employer-posted rows | none | jobs, opportunities, approvals | `/jobs`, `/opportunities`, `/saves`, `/applications` | jobs, job_skills, employer_postings, applications |
| 5 | `/pages/details.html` | Course & Internship Details | One course or one opportunity, apply, save, report | none | course-shard, description-shards, details-applied, messages | `/courses/:id`, `/providers/:slug`, `/saves`, `/follows`, `/reports`, `/threads` | courses, providers, course_skills, saved_items, follows, reports, message_threads |
| 6 | `/pages/search.html` | Search Results | Results for the top bar's search box | none | catalog-store, opportunities | none for search (filters the loaded catalogue in the browser), `/saves`, `/follows` | courses, internships, jobs, saved_items |
| 7 | `/pages/providers.html` | Verified Provider Directory | Provider list and coverage | none | providers, filter-rail, catalog-store | `/providers`, `/follows` | providers, follows |
| 8 | `/pages/provider.html` | Provider | One provider's own page and its courses | none (reads the session) | provider, provider-account | `/provider/me`, `/provider/courses` | providers, courses, accounts |
| 9 | `/pages/students.html` | Students who published a profile | Directory of published profiles | none | students-directory | `/profiles` | profile_publications |
| 10 | `/pages/profile.html` | Student profile | A student's own profile, or a shared link | none (reads the session or the link) | student-profile, profile-share, profile-plan | `/profiles/:id`, `/achievements`, `/profile/publish` | profile_publications, student_achievements, courses |
| 11 | `/pages/roadmap.html` | Your Roadmap | The canvas: layers, boxes, arrows, done marks | none (reads the session) | roadmap-graph, roadmap-map, roadmap-layers, roadmap-done, achievements | `/roadmap` (GET, PUT), `/achievements`, `/courses` | user_roadmaps, student_achievements, courses |
| 12 | `/pages/student.html` | Student Workspace | The student's whole dashboard in eight sections | `student` | guard, shared-shell, workspace-dock, roadmap-*, for-you, achievements, messages, cv-* | `/auth/me`, `/roadmap`, `/achievements`, `/applications`, `/saves`, `/follows`, `/notifications`, `/threads`, `/messages`, `/profile/publish`, `/cv/*`, `/saved-searches` | accounts, student_profiles, user_roadmaps, student_achievements, applications, saved_items, follows, notifications, message_threads, messages, profile_publications |
| 13 | `/pages/employer.html` | Employer Workspace | Post, screen applicants, message | `employer` | guard, shared-shell, workspace-dock, approvals, messages | `/opportunities/mine`, `/opportunities` (POST, PATCH, DELETE), `/employer/applicants`, `/employer/approvals`, `/employers/me/followers`, `/threads`, `/messages` | employer_postings, applications, follows, message_threads, messages |
| 14 | `/pages/admin.html` | Admin Console | Eleven sections from overview to settings | `admin` | guard, shared-shell, workspace-dock, admin-* (8 modules), approvals, messages | 37 `/admin/*` paths plus `/approvals`, `/stats`, `/health`, `/ping` | every table in `database/mysql/tables.json` is reachable from here except `schema_migrations` and `seed_runs` |
| 15 | `/pages/onboarding.html` | Welcome & Onboarding | Three answers: path, track, skills | none | onboarding-flow, roadmap-layers, cv-engine | `/auth/onboarding`, `/auth/me`, `/auth/profile` | accounts, student_profiles |
| 16 | `/pages/cv-match.html` | CV match report | CV against the catalogue, on this device | none | cv-engine, cv-text, cv-match | `/cv/analyze`, `/cv/sample` | none (analysis runs in the page) |
| 17 | `/pages/auth.html` | Sign in | Sign in, register, forgot, provision the demo admin | none | auth, local-api | `/auth/login`, `/auth/register`, `/auth/forgot`, `/auth/reset`, `/auth/admin/provision` | accounts, app_sessions, app_password_resets, admin_scopes |
| 18 | `/pages/reset.html` | Set a new password | The page the emailed reset link opens | none | api | `/auth/reset` | app_password_resets, accounts |
| 19 | `/pages/splash.html` | Welcome | A first-visit introduction | none | none | none | none |
| 20 | `/pages/explore.html` | Redirecting to Courses | A redirect stub to `courses.html` | none | none | none | none |
| 21 | `/404.html` | Page not found | Mistyped address | none | none | none | none |

Measured: all 21 return 200, and every `script`/`link` they reference resolves. 21 pages, 706
asset references, zero 404s.

---

## 3. The modules that make the shell

Eleven files are loaded by almost every page and decide what the rest of the page can do.

| Module | What it owns |
|--------|--------------|
| `api-config.js` | Whether the page talks to an API at all, and to which base |
| `api.js` | Account calls: login, register, session, profile, CV, password, sessions, account deletion |
| `api-required.js` | The sentence a page shows when there is no server, and the read-only flag |
| `guard.js` | Page gating: resolves `/auth/me`, reveals the page, or shows one of three cards |
| `shared-shell.js` | The top bar, its seven links, the account menu, the search box, the notification bell |
| `dock-model.js` | The one destination list: five public, and one list per role |
| `dock.js`, `workspace-dock.js` | Draw the dock: phone bar, desktop rail, sheet |
| `mobile-nav.js` | An older phone bar. Suppressed whenever the dock exists (see the navigation audit) |
| `catalog-store.js` | The catalogue in the browser: courses, providers, opportunities, saves, follows |
| `api-data.js` | Answers a mirror-file fetch from the API when one is configured |
| `server-mode.js` | The page-level writes: apply, save, follow, roadmap, approval |
| `local-api.js` | The demo backend in `localStorage`, used when there is no server |

`catalog-store.js` is 4,874 lines and is the centre of gravity of the front end. It is what
"the catalogue" means to every page.

---

## 4. The API surface

135 endpoints in the full-mode routers under `/api/v1`, plus six in the CV router and whatever
the legacy bridge still answers. Grouped by the router that owns them:

| Mount | File | Endpoints | The ones that matter | Tables |
|-------|------|-----------|----------------------|--------|
| `/auth` | `auth.api.routes.js` | 18 | register, login, me, profile, onboarding, cv, sessions, password, account | accounts, app_sessions, student_profiles, admin_scopes |
| `/` | `catalog.api.routes.js` | 7 | courses, courses/:id, providers, providers/:slug, tracks, search, meta/facets | courses, course_skills, providers |
| `/` | `opportunities.api.routes.js` | 7 | internships, internships/:id, jobs, jobs/:id, applications | internships, jobs, internship_skills, job_skills, employer_postings, applications |
| `/` | `social.api.routes.js` | 12 | follows, saves, people, notifications, saved-searches, follows/feed | follows, saved_items, notifications, accounts |
| `/` | `messages.api.routes.js` | 6 | threads, threads/:id, messages, reactions, read | message_threads, messages, message_reactions |
| `/` | `trust.api.routes.js` | 6 | reports, reports/:id/reply, moderation/queue, moderation/:id/decision | reports, moderation_queue, notifications |
| `/roadmap` | `roadmap.api.routes.js` | 2 | GET and PUT one plan per account per track | user_roadmaps |
| `/admin` | `admin.api.routes.js` | 37 | users, team, scopes, head transfer, reports, sync, pipeline, services, courses, providers, verifications, connectors, sources, stats | all of them |
| `/` | `postings.api.routes.js` | 9 | opportunities (POST, PATCH, DELETE), approvals, employer/applicants | employer_postings, applications, opportunity_applications |
| `/profile`, `/profiles` | `profiles.api.routes.js` | 5 | publish, unpublish, profiles/:id (no auth), profiles | profile_publications |
| `/provider` | `provider.api.routes.js` | 2 | provider/me, provider/courses | providers, courses, accounts |
| `/achievements` | `achievements.api.routes.js` | 4 | the account's own achievement rows | student_achievements |
| `/data` | `data.api.routes.js` | 14 | the DB-backed mirrors: counts, courses-catalog, providers, jobs-live | courses, providers, jobs, internships, skills |
| `/health`, `/stats` | `health.api.routes.js` | 4 | health, health/report, health/schema, stats | counts across courses, providers, jobs, internships |
| `/employers` | `employers.api.routes.js` | 1 | employers/me/followers | follows |
| `/cv` | `cv.api.routes.js`, `cv/router.js` | 1 + 6 | generate, analyze, sample, parse-keywords | none (analysis) |

Two of those are worth naming because pages assume they exist everywhere: `GET /api/v1/search`
(full-text over the catalogue in MySQL) is called by no page, and `GET /api/v1/data/*` is the
API side of the mirror.

---

## 5. The tables, by the folder that owns them

51 tables and views (48 tables, the 2 read views, and the migrator's `schema_migrations`), from
`database/mysql/tables.json`, which `tests/migration-layout.test.js` holds against the migrations.
Ownership follows the role that reads and writes the row.

| Folder | Count | Tables |
|--------|-------|--------|
| core | 14 | account_media, accounts, app_password_resets, app_sessions, app_users (view), message_reactions, message_threads, messages, notifications, roles, schema_migrations, seed_runs, sessions, users (view) |
| provider | 12 | arabic_courses, connector_sources, course_attributes, course_completions, course_listings, course_skills, courses, courses_catalog, provider_connector_runs, provider_connectors, providers, skill_index |
| employer | 7 | employer_invitations, employer_members, employer_postings, internship_skills, internships, job_skills, jobs |
| student | 11 | applications, completion_verifications, cv_files, follows, opportunity_applications, profile_publications, saved_items, student_achievements, student_course_enrollments, student_profiles, user_roadmaps |
| admin | 7 | admin_head_transfers, admin_scopes, moderation_queue, record_verifications, reports, service_actions, verification_runs |

`accounts` is the only identity table. `users` and `app_users` are read views over it, kept so
code written against either older shape keeps working (`database/mysql/core/016_accounts.sql`).
There is no `provider` row in the legacy `users` view: a provider account is deliberately left
out of it rather than read as a student (`database/mysql/provider/030_provider_accounts.sql`).

---

## 6. The same data, twice

Most of what a page shows can arrive two ways, and which one it is decides what the page can do.

| Data | Mirror file | API path | Which pages read which |
|------|-------------|----------|------------------------|
| Courses (10,063 rows) | `data/courses-catalog.json`, 10.9 MB raw / 1.62 MB gzip | `GET /courses?page=&limit=` (max 200 a page), `?all=1` for everything | Every page reads the mirror through `catalog-store.js`; `api-data.js` swaps in the API when one is configured |
| Course detail | `data/course-shards/NNN.json` (128 shards) | `GET /courses/:id` (adds the MongoDB document) | `details.html` tries the shard first, then the full catalogue |
| Providers (5,347) | `data/providers.json`, 2.03 MB / 0.24 MB gzip | `GET /providers` | `providers.html`, `catalog-store.js` |
| Jobs (2,500) | `data/jobs-live.json`, 2.79 MB / 0.23 MB gzip | `GET /jobs` | `jobs.html` |
| Opportunities (310) | `data/opportunities.json`, 0.38 MB / 0.06 MB gzip | `GET /internships`, `GET /opportunities` | `internships.html`, `jobs.html` |
| Track ladders (31) | `data/track-ladders.json`, 0.28 MB / 0.05 MB gzip | none | `roadmap.html`, `student.html`, `onboarding.html` |
| Counts | `data/counts.json` | `GET /stats` | Totals on the landing page and the catalogue |

**Measured on the deployed Pages build, 13 December 2026.** A cold visit to `/` made 149 requests,
3.85 MB over the wire and 22.56 MB decoded. The data files alone are 20.0 MB decoded:
`courses-catalog.json` 10.9 MB, `jobs-live.json` 2.85 MB, `providers.json` 2.08 MB,
`manual-postings.json` 0.9 MB fetched twice, `courses-arabic.json` 0.77 MB,
`provider-courses.json` 0.55 MB, `opportunities.json` 0.40 MB, `provider-logos.json` 0.34 MB,
`course-instructors.json` 0.31 MB. The catalogue request starts 573 ms after navigation in one
origin's dump and 1.07 s in another, and finishes within 1.5 s.

**Cross-check on the method.** Two origins measuring the same page agreed within five per cent on
decoded bytes (22.56 MB here, 23.73 MB there) while their compressed totals did not (3.85 MB here,
22.84 MB there, the second summing bodies that the first counted gzipped). Decoded bytes are the
figure to compare across origins; the compressed total depends on whether the server gzipped and on
what the harness counted.

The mirror is what makes the static host work, and it is why the catalogue is downloaded in full:
search and every filter run in the browser over the array the page loaded
(`pages/search.html:363`, `catalog-store.js:675`). The server has a working full-text search
(`catalog.api.routes.js`, `MATCH(c.title, c.description) AGAINST (...)`) that no page calls.

---

## 7. What lite mode does not answer, and what the console does about it

Measured as an administrator on a lite server, ten paths answer 404. Five of them are called by no
page, and the five that are called each handle the answer:

| Path | Called by the console? | Where it is called | What a person sees in lite |
|------|------------------------|--------------------|----------------------------|
| `GET /admin/courses` | no | the Course records section reads the shipped catalogue files (`admin.html:760`); the only call is `PATCH /admin/courses/:id/visibility`, which lite answers | nothing |
| `GET /admin/providers` | no | the catalog panel reads `/providers` | nothing |
| `GET /reports` | no | only `POST /reports` is used, from `api.js` and `admin.html` | nothing |
| `GET /moderation/queue` | no | the console uses `/admin/reports` and `PATCH /reports/:id` | nothing |
| `GET /health/schema` | no | nothing calls it | nothing |
| `GET /admin/services` | yes | catalog section, services block (`admin.html:604`) | the block is hidden (`admin-services.js:141-168`) |
| `GET /health/report` | yes | catalog section, health block (`admin.html:581`) | "This server runs in lite mode, which has no health report to read" (`admin-health-report.js:155-175`) |
| `GET /admin/connectors` | yes | catalog section, connector registry (`admin.html:2555`) | "This build runs on the shipped dataset... the live table is on the full stack" (`admin.html:2602-2612`) |
| `GET /admin/sources` | yes | catalog section, source terms (`admin.html:2375`) | "The source terms are read from the full stack, which this build does not run on." (`admin.html:2528-2535`) |
| `GET /admin/verifications` | yes | catalog section, verifications block (`admin.html:2425`) | "The last check is read from the full stack..." (`admin.html:2458-2460`) |

So no section of the console is broken in lite mode. What is left is narrower: three of the five
panels still send a request they could know will fail, because the mode is already on
`window.HYT_ADMIN_SERVER_MODE` (`admin.html:1309`), and the two modules that were fixed check it
before asking (`admin-services.js:146`, `admin-health-report.js:160`). The three that were not
leave a 404 and a `console.warn` in the log on every console load.

Everything else in this map is the same in both modes, including the account, catalogue,
opportunity, roadmap, achievement, save, follow, message and admin-user paths.
