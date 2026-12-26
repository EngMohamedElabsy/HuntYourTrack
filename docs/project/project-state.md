# HuntYourTrack — Project Execution State

**Current Phase:** Production Ready (Sprint 14 complete; documentation and folder structure
reorganised 2026-12-08)
**Last Updated:** 2026-12-10
**Git Branch:** `main`

## Current state (2026-12-10)

- 10,241 courses, 5,346 providers, 309 internships, 2,500 live job postings, 21 track families,
  1,937 provider marks.
  These are the numbers in `frontend/data/counts.json`, and `scripts/ci/verify-data-counts.js` fails a
  deploy that disagrees with them.
- 48 MySQL tables and 2 read views, plus the migrator's own `schema_migrations`, which is 51 objects in a
  live database, and 10 MongoDB collections. The count, and how it is reached from the migrations, are in
  [architecture/HOW-TO-COUNT-THE-SCHEMA.md](architecture/HOW-TO-COUNT-THE-SCHEMA.md).
- The collector is `scripts/ingestion/`, run by `.github/workflows/daily-catalog-sync.yml` on
  `workflow_dispatch` only: the 04:00 UTC schedule is commented out in the file, and the reason is
  written above it. Architecture and diagrams: `docs/architecture/`.
- The sprint log below is history. Where it names a file that has since moved, the path is the one the
  file had at that sprint.

---

## Completed Tasks
- [x] **Level 0–3:** Requirements discovery, repository audit (Checkpoint 1), architecture and standards baseline (Checkpoint 2), Arch Linux environment audit (Checkpoint 3).
- [x] **Level 4 — Sprint 1 (Merged PR #156, Closed Issue #155):** UI/UX cleanup, `kebab-case` logo normalization, tooltip fix, zero-Arabic compliance, CI/test updates; **Checkpoint 4 approved**.
- [x] **Level 4 — Sprint 2 (Merged PR #158, Closed Issue #157):** MySQL 8.0 DDL fixes, `.env` secret externalization, `bcryptjs` + MySQL/MongoDB backend wiring, paginated `/api/v1/courses` & `/api/v1/opportunities`, removed plaintext `SEEDED_ACCOUNTS` from `api.js`; **Checkpoint 5 approved**.
- [x] **Level 4 — Sprint 3 (Merged PR #160, Closed Issue #159):** Unlimited multi-provider ingestion, expired opportunity pruning, MongoDB/K8s CronJob sync, slimmed `catalog-store.js`; **Checkpoint 6 approved**.
- [x] **Level 4 — Sprint 4 & Pre-Launch Fixes (Merged PR #162, Closed Issue #161):**
  - Wired Student Onboarding Beginner & Experienced paths (`frontend/pages/onboarding.html`).
  - Implemented `POST /api/v1/courses/:id/verify` (Certificate URL / GitHub / Quiz) & `POST /api/v1/cv/generate` (`GEMINI_API_KEY` from `.env` + deterministic fallback) in `backend/` and `frontend/pages/student.html`.
  - Hydrated **1,186** verified English-only real courses and **5** live-verified `HTTP 200` + `og:image` internships into `database/mongodb/` and `frontend/data/`, with `window.HYT_LOGOS` logo boxes and company/instructor attribution on all cards.
  - Added `docs/reference/DEPLOYMENT.md` and passed all QA, Playwright DOM/logo, zero-Arabic, and `gitleaks` checks; **Checkpoint 7B approved**.

## Active Rules & Constraints
1. **English-only interface:** the interface is English and left to right, with no translated chrome.
   The site also ships a separate catalogue of 1,757 Arabic-language courses, because those are
   course titles a provider published in Arabic: the rule is about the interface, not about the rows.
2. **Zero Mock Data / Zero Fake Media:** every course, internship and job row is a record the collector read from a provider, and every card's picture comes from the provider's own server. A row is not a claim that its link still answers: the catalogue is a snapshot, and rule 6 says what that does and does not promise.
3. **Strict Logo Policy:** All curated partner logos preserved (`frontend/assets/logos/`).
4. **Mandatory Pre-Push Security Gate:** `.env`, `.env.*`, `local-credentials.csv`, and `backend/node_modules/` remain gitignored; `git status` and `git diff --cached` audited before every push.
5. **A grid of labels is an instrument that lies:** reading marks off a crowded contact sheet made the logo check name the French government marque on Clayton Christensen Institute when it was on Clermont Auvergne University. The mistake was caught by the per-file sheet, where the provider name is printed under each file, and it is recorded rather than quietly fixed: marks are judged one file at a time, every verdict carries a date and who checked it (`scripts/logos/mark-verdicts.json`), and a mark is drawn only when its source is named or its content was checked against the institution.
6. **A catalogue row is a snapshot, not an availability claim.** No sentence, badge or field says a course is
   open, running or current. No course row carries a start date, an end date or any other state (6,712 rows have
   `startDate` and `endDate` present and empty, 3,354 have no such keys, none carries a real value), and the
   shipped export carries `verifiedAt` on 0 of its 10,066 rows, so the site cannot know whether a course is
   still running. The statement is printed where the rows are: the courses page (dated from `counts.json`),
   the home page's courses section, a provider's course list, a single course's details page, and the README.
   A course card's button says "Enroll free" because the row's own source says the course is free; it is not
   a claim that enrolment is open today. Jobs are the one collection that carries a per-row sighting - `verification`
   reads "ATS feed returned this posting on <date>" on all 2,500 rows - and that sentence, with its date and how
   the row was seen, is the shape a course field would have to take before any course page claims more than
   the snapshot.

7. **The local walk's gate needs the suite's two databases.** The gate runs the tests the way CI
   runs them, in two steps. `npm test` runs with the database names unset, which is CI's node job,
   where no database is declared (`.github/workflows/ci.yml:891-892`). Then
   `node scripts/local/gate-databases.js` runs `tests/run-api-if-databases.js` against the suite's own
   `huntyourtrack_test` and `huntyourtrack_test_catalog`, which is CI's Data Path job
   (`.github/workflows/ci.yml:931`, with its mysql:8.0 and mongo:7 services). On a machine that has
   never run the database suite the second step prints a skip and exits 0, so the gate reads green
   while nineteen database-backed files have not run: create the databases first with
   `node scripts/local/test-databases.js --seed`, which creates, migrates and fills both and refuses
   the demo's names. Unsetting `MONGO_URI` in the first step also moves the port the suite looks for
   to 27017, which is why the second step carries the server's host and port across rather than
   assuming one.

### Known accepted trades
- **The courses page carries about 0.025 of CLS at mobile**, from the sticky bar reserving its height after
  first paint. That is under every threshold that matters, so it ships as it is; it is written down here
  rather than left to be rediscovered, and it is worth a proper look after the submission.

- [x] **Sprint 5 (Merged PR #164, Closed Issue #163):**
  - Fixed static/online login persistence in `frontend/js/api.js`, fixed `frontend/pages/details.html` async hydration, created dedicated `pages/courses.html` & `pages/internships.html` with Discipline/Region/Language filters, unified card layout (`window.HYT_CARDS`) with a banned `cc-logo.webp` fallback, and added Soft-404 + missing logo fetcher (`1,978` courses, `9` internships, `12` new logos).
- [x] **Sprint 6 (Merged PR #166, Closed Issue #165):**
  - Upgraded `window.HYT_CARDS.renderUnifiedCard` into a 60fps 3D Flip Card (`perspective: 1200px`, `preserve-3d`, `backface-visibility: hidden`) with mouse drag / touch swipe to flip 180°, backface summary/skills/dates/actions, and a 1.1s gold Save celebration flip.
  - Fixed `frontend/pages/employer.html` mobile 375px horizontal overflow and removed 4 unbacked logo paths in `frontend/js/catalog-store.js` for zero local 404s.
  - Added and passed `tests/sprint6-full-platform-qa.spec.js` across Desktop (1440px) and Mobile (375px), all 3 role dashboards (`student.html`, `employer.html`, `admin.html`), `npm test`, `test-9-screens-journey.spec.js`, `test-user-flow.spec.js`, and `gitleaks`.

- [x] **CI & Deep Algorithm/Logic Audit (Merged PR #167):**
  - Updated `.github/workflows/ci.yml` (`browser-smoke-tests`) to install both root and `backend/` dependencies (`npm ci --prefix backend --ignore-scripts`).
  - Added `region`/`language` filters + regex escaping in `backend/controllers/courses.controller.js`, word-boundary `matchesKeyword()` in `backend/controllers/cv.controller.js`, and `CSS.escape` in `frontend/js/catalog-store.js`.
- [x] **Sprint 7 (Merged PR #169, Closed Issue #168):**
  - Removed `Explore` from top navbar across `index.html`, `courses.html`, `internships.html`, `details.html`, and `explore.html`.
  - Implemented `window.HYT_SEARCH.searchAndRank()` with `\b` word-boundary matching + relevance scoring across `index.html`, `courses.html`, and `internships.html`.
  - Upgraded 3D cards in `catalog-store.js` & `screens.css` to directional drag-to-flip (`+180deg` / `-180deg`), fixed backface visibility, added `36x36` square icon-only Save & Details buttons, and redesigned `courses.html` & `internships.html` filter bars into a horizontal `.hyt-filter-toolbar`.
  - Expanded `scripts/ingestion/reverse-api-ingestion.js` (The Muse, Arbeitnow, Remotive, Greenhouse public boards + Egypt/global sources) to **45** verified HTTP 200 internships and added `.github/workflows/daily-catalog-sync.yml`.
- [x] **Sprint 8 & Polish (Merged PR #171, Closed Issue #170):**
  - Fixed blank `#opportunities` section on `index.html` (`initScrollReveals()` `opacity: 0` trap) + sliced Home internships to 9 + `View All Internships` CTA.
  - Centered Command Search modal showing Recent Searches only when empty, and added Facebook-style `pages/search.html` (All/Courses/Internships/Organizations) + Grid/Horizontal List view switcher across `search.html`, `courses.html`, and `internships.html`.
  - Added thumbnail shimmer + `object-fit: contain` banner framing, downloaded 15 missing official logos (`databricks`, `cloudflare`, `stripe`, `figma`, `creativa`, `iti`, `mahara-tech`), and enforced strict internship-only + per-company dedup (**41** unique verified internships, **7** Egypt programs).
- [x] **Sprint 9 (Merged PR #174, Closed Issue #173):**
  - Built shared workspace shell & floating icon-only side dock (`frontend/css/workspace-dock.css`, `frontend/js/workspace-dock.js`) across `admin.html`, `student.html`, and `employer.html` (desktop left dock + 375px mobile bottom dock, hover tooltips, global search bar, zero `Explore` links).
  - Rebuilt all 3 workspaces end-to-end: Admin (dark-mode WCAG AA badge contrast in `admin.css`, 5 sections including Provision Admin), Student (clean CSS grid, optional/dismissible CV prompt, 6-card Recommended grid + "Browse All Courses →", Roadmap, Saved & Applications, Settings), Employer (5 sections including Manage Postings Edit/Close/Delete, Post Opportunity, Applicant Screening, Organization Settings).
  - Implemented permanent profile/avatar persistence (`PATCH /api/v1/auth/profile`, `POST /api/v1/auth/admin/provision`, `hyt_user_profiles_v1` in `api.js` preserved across logout/login, synced to `pages/search.html` directory).
  - Expanded free courses with verified Grow with Google, Edraak, and DEPI entries (**1,981** verified courses, 2 new official logos `edraak.png` & `nti-egypt.png`).
  - Added & passed `tests/sprint9-workspaces-qa.spec.js`, `tests/frontend-smoke-test.js`, `tests/rigorous-e2e-audit.js`, `tests/sprint7-ux-polish.spec.js`, and `gitleaks` (0 real secrets).
- [x] **Sprint 10 (Hotfix PR #175 & DRY Shared Shell):**
  - Created `frontend/js/shared-shell.js` as single-source-of-truth workspace shell (hover-to-reveal `H` logo, unified topbar, `ocean-background.js` cosmic canvas, translucent glassmorphic cards, floating `.hyt-side-dock`) across `student.html`, `employer.html`, and `admin.html`.
  - Fixed `admin.html` dark-mode user name/email contrast (`#F8FAFC`, luminance >= 200) + added inline Delete control; added `process.exit(0)` to `tests/backend-modular-api.test.js`.
- [x] **Final Closeout (`US-55`..`US-68` & Project #5 Sync):**
  - Standardized all sprint & polish issues to sequential `US-55`–`US-68` (linked to PRs `#156`–`#177`), synced all items to GitHub Project #5 (`Done`), upgraded `README.md` (preserving Academic Evaluation Deliverables table), and verified green CI & GitHub Pages deployment.
- [x] **Sprint 11 (`US-69`, Issue `#183`, Merged PR `#184` — 2026-12-07 15:59 UTC+2):**
  - Hydrated `HYT_API.getSession()` / `hyt_session_user` across all public & catalog pages (`index.html`, `courses.html`, `internships.html`, `profile.html`, `search.html`, `details.html`) so logged-in users always see Avatar/Name + Dashboard + Sign Out.
  - Replaced centered `Ctrl+K` modal & cramped catalog filter search inputs with a unified inline Facebook-style Topbar search dropdown (`window.HYT_TOPBAR_SEARCH` in `catalog-store.js`) featuring `hyt_recent_searches_v1` and Levenshtein `"Did you mean"` typo correction (`window.HYT_SEARCH.searchWithSuggestion`).
  - Fixed `shared-shell.js` & `workspace-dock.css` to render `frontend/assets/favicon.svg` on a clean light/dark adaptive container in Light Mode, and cleaned clashing AI gradient colors on `index.html` / `landing.css`.
  - Cleaned `profile.html` to show Saved Favorites only and redirected legacy `explore.html` to `courses.html`.
  - Added `#section` URL hash routing, deep-linking, and `hashchange` support to `workspace-dock.js`.
  - Passed `tests/sprint11-us69-qa.spec.js` (5/5), `npm test`, and `gitleaks detect --no-git` (`0` real secrets).
- [x] **Sprint 12 (`US-71`, Issue `#188` — 2026-12-07 16:54 UTC+2):**
  - Created Master Registry (`database/registry/providers/`, `tracks/`, `courses/`, `internships/`) from `providers_1000.txt` (1,079 providers) & `tracks_master.txt` (2,536 tracks across 16 disciplines) via `scripts/build/build-master-registry.js`.
  - Upgraded `HYT_SEARCH` with Damerau-Levenshtein transposition distance (`cnna -> ccna`) and short-acronym matching (`aa -> ai`) + `search.html` closest-match banner.
  - Built Obsidian-style zoomable/pannable Neural Track Galaxy (`frontend/js/track-galaxy.js`) with semantic zoom & multi-layer skill progression + cross-domain skill links on `details.html`.
  - Added Admin **Providers Control Center**, **Reported Courses** moderation queue, and **Support Messages** chat (`backend/routes/registry.routes.js`, `admin.html`, `student.html`, `details.html`) + 24/7 rate-limited continuous sync (`reverse-api-ingestion.js`, `docker-compose.yml`, `deploy/k8s/07-ingestion-cronjob.yaml`).
  - Passed `tests/sprint12-us70-qa.spec.js` (4/4), `npm test` (9/9 E2E audit), and `gitleaks` (`0` real secrets).
- [x] **Sprint 13 (`US-72`, Issue `#190` — 2026-12-07 17:31 UTC+2):**
  - Upgraded `frontend/js/track-galaxy.js` & `frontend/index.html` to a true Obsidian-style Neural Track Galaxy (zero numbers inside nodes, zero `Layer` prefixes, `12 Master Disciplines · 2,536 Tracks · Sub-Tracks & Skill Nodes` counter, 3-level semantic zoom).
  - Merged Admin `Catalog & Content Control` + `Providers Control Center` into unified `Catalog & Providers` with 3 sub-tabs (`Catalog Items`, `Providers Registry`, `K8s & Ingestion Sync Health` + `Run Sync Now` via `POST /api/v1/admin/sync`) and preserved `#providers` deep-link compatibility.
  - Added Follow System & Topbar Notifications Bell (`+ Follow` / `Following ✓`, `/api/v1/follows`, `/api/v1/notifications`, `/api/v1/notifications/read-all`, `hyt_follows_v1`, `hyt_notifications_v1`) across public pages & workspaces.
  - Upgraded Executive Dashboard UI across `admin.html`, `employer.html`, and `student.html` (colored KPI icon badges, `Pending Review` & `Recent Activity` feeds, Employer `Followers` KPI & `Pending Applicant Reviews`, Student `Followed Providers & Employers Updates`, two-mode `Expanded Sidebar` / `Compact Icon Dock` + `UI, Layout & Notification Preferences` via `hyt_ui_prefs_v1`, preserving `frontend/assets/favicon.svg`).
  - Passed `tests/sprint13-us71-qa.spec.js` (4/4), `tests/sprint12-us70-qa.spec.js` (4/4), `npm test`, and `gitleaks` (`0` real secrets).
- [x] **Sprint 14 (`US-73`, Issue `#192` — 2026-12-07 18:26 UTC+2):**
  - Upgraded `frontend/js/track-galaxy.js` with label collision avoidance (`drawNonOverlappingLabel`), single-click focused drill-down (`drillToDiscipline`, `drillToSubTrack`), and `#galaxy-breadcrumb` navigation pill.
  - Upgraded Admin Overview (`Needs your attention`, `Accounts by role` bars, `Recent admin activity` with `Clear`, `Catalog at a glance` 2×2 grid) & Users Management (role/status filter pills with live counts, inline `Approve`/`Reject` for pending employers, `⋮` kebab dropdown menu, `What each role can do` cards, numbered pagination).
  - Set Compact Floating Icon Side Dock as default across all 3 workspaces, added macOS `Liquid Glass Dock Effect` toggle (OFF default), `Accent Color`, and `Reduced Motion` in `hyt_ui_prefs_v1` + Settings across Admin/Student/Employer.
  - Added numbered pagination (`< 1 2 3 ... >`) & sorting across Admin Users, Catalog, all **1,079** Providers, `courses.html`, and `internships.html`, plus live provider counts in K8s Sync Health (`deploy/k8s/07-ingestion-cronjob.yaml`).
  - Replaced stretched logo covers with clean Class Central-style branded headers (`.hyt-card-clean-cover`) and simplified 3D flip back into 3 scannable blocks (`Who it's for`, `What you'll learn`, `How it works`).
  - Passed `tests/sprint14-us73-qa.spec.js` (5/5), `tests/sprint13-us71-qa.spec.js` (4/4), `npm test`, and `gitleaks` (`0` real secrets).

## Status
- **Production Ready** on `main` (Sprints 1–8 merged and verified).
