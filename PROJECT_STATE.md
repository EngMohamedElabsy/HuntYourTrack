# HuntYourTrack — Project Execution State

**Current Phase:** Sprint 5 — Checkpoint 8 Pending Review
**Last Updated:** 2026-12-03 08:35 UTC+2
**Git Branch:** `feature/sprint5-ux-unification-global-automation` (Issue `#163`)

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

- [x] **Sprint 5 (PR Pending Checkpoint 8, Issue #163):**
  - Fixed static/online login persistence in `frontend/js/api.js` (hashed local registration, `localStorage` + `sessionStorage` sync, simulated-token preservation) and fixed `frontend/pages/details.html` async hydration so exact course/internship IDs load reliably.
  - Created dedicated `frontend/pages/courses.html` and `frontend/pages/internships.html` views with Discipline, Sub-Track, Region/Country (Egypt, MENA, USA, Europe, Global), and Course Language filters + updated top navbar links and multi-result Command Search.
  - Unified Course & Internship card layout (`window.HYT_CARDS.renderUnifiedCard`) with clean top thumbnail (no logo overlay), Logo Box + Institution/Company directly below, Start/End dates, live `1s` countdown timer, and enrolled/applicant counts; banned `cc-logo.webp` as generic fallback.
  - Expanded `scripts/ingestion/reverse-api-ingestion.js` with Soft-404 detection, automated missing official logo downloader (`12` new logos saved to `frontend/assets/logos/`), global disciplines & Egypt focus — hydrated **1,978** verified real courses and **9** live-verified internships (`HTTP 200` + `og:image`).

## Status
- **Checkpoint 8 Pending Review** on `feature/sprint5-ux-unification-global-automation`. All Playwright, backend, and `gitleaks` checks passed.
