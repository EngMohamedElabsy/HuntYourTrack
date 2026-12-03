# HuntYourTrack — Project Execution State

**Current Phase:** Sprint 8 — Checkpoint 11 Pending Review
**Last Updated:** 2026-12-03 10:05 UTC+2
**Git Branch:** `feature/sprint8-home-internships-search-egypt` (Issue `#170`)

---

## Completed Tasks
- [x] **Level 0–3:** Skill discovery, repository audit (Checkpoint 1), `.agents/` multi-agent setup & constitution sync (Checkpoint 2), Arch Linux environment audit (Checkpoint 3).
- [x] **Level 4 — Sprint 1 (Merged PR #156, Closed Issue #155):** UI/UX cleanup, `kebab-case` logo normalization, tooltip fix, zero-Arabic compliance, CI/test updates; **Checkpoint 4 approved**.
- [x] **Level 4 — Sprint 2 (Merged PR #158, Closed Issue #157):** MySQL 8.0 DDL fixes, `.env` secret externalization, `bcryptjs` + MySQL/MongoDB backend wiring, paginated `/api/v1/courses` & `/api/v1/opportunities`, removed plaintext `SEEDED_ACCOUNTS` from `api.js`; **Checkpoint 5 approved**.
- [x] **Level 4 — Sprint 3 (Merged PR #160, Closed Issue #159):** Unlimited multi-provider ingestion, expired opportunity pruning, MongoDB/K8s CronJob sync, slimmed `catalog-store.js`; **Checkpoint 6 approved**.
- [x] **Level 4 — Sprint 4 & Pre-Launch Fixes (Merged PR #162, Closed Issue #161):**
  - Wired Student Onboarding Beginner & Experienced paths (`frontend/pages/onboarding.html`).
  - Implemented `POST /api/v1/courses/:id/verify` (Certificate URL / GitHub / Quiz) & `POST /api/v1/cv/generate` (`GEMINI_API_KEY` from `.env` + deterministic fallback) in `backend/` and `frontend/pages/student.html`.
  - Hydrated **1,186** verified English-only real courses and **5** live-verified `HTTP 200` + `og:image` internships into `database/nosql/` and `frontend/data/`, with `window.HYT_LOGOS` logo boxes and company/instructor attribution on all cards.
  - Added `docs/DEPLOYMENT.md` and passed all QA, Playwright DOM/logo, zero-Arabic, and `gitleaks` checks; **Checkpoint 7B approved**.

## Active Rules & Constraints
1. **100% English Only:** Zero Arabic text anywhere in the repository.
2. **Zero Mock Data / Zero Fake Media:** All courses & internships use verified `HTTP 200` URLs & authentic thumbnails.
3. **Strict Logo Policy:** All curated partner logos preserved (`frontend/assets/logos/`).
4. **Mandatory Pre-Push Security Gate:** `.env`, `.env.*`, `local-credentials.csv`, and `backend/node_modules/` remain gitignored; `git status` and `git diff --cached` audited before every push.

- [x] **Sprint 5 (Merged PR #164, Closed Issue #163):**
  - Fixed static/online login persistence in `frontend/js/api.js`, fixed `frontend/pages/details.html` async hydration, created dedicated `pages/courses.html` & `pages/internships.html` with Discipline/Region/Language filters, unified card layout (`window.HYT_CARDS`) with live `1s` countdowns & banned `cc-logo.webp` fallback, and added Soft-404 + missing logo fetcher (`1,978` courses, `9` internships, `12` new logos).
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
- [x] **Sprint 8 (PR Pending Checkpoint 11, Issue #170):**
  - Fixed blank `#opportunities` section on `index.html` by removing `.section-wrapper`/`.opp-card`/`.course-card` from `initScrollReveals()` (`opacity: 0` trap on tall sections) and slicing Home's `#opportunities-catalog-container` to 9 cards + `View All Internships` CTA.
  - Fixed `submitCommandSearch()` in `index.html` so pressing Enter always opens `pages/courses.html?q=<query>` (all matching results) instead of auto-opening a single `details.html` page.
  - Added strict internship-only title filtering, per-company cap (max 2), and image/title deduplication in `reverse-api-ingestion.js` alongside verified Egyptian national & student programs (**DEPI**, **ITI**, **Mahara-Tech**, **Creativa/ITIDA**, **Fawry**, **Vodafone Egypt**, **Orange Egypt**) — **41** unique verified internships (`7` Egypt).

## Status
- **Checkpoint 11 Pending Review** on `feature/sprint8-home-internships-search-egypt`. All Playwright, backend, and `gitleaks` checks passed.
