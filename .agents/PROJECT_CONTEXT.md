# HuntYourTrack — Architectural Project Context

> **Canonical Reference for All AI Assistants (Antigravity, Claude Code, OpenCode)**
> Synchronized with `AGENTS.md`, `CLAUDE.md`, and `PROJECT_STATE.md`.

---

## 1. System Architecture Overview

HuntYourTrack is transitioning from a pure client-side prototype (`US01–US54`) to a containerized, hybrid-database full-stack platform:

- **Frontend (`frontend/`):** Static HTML5 + CSS3 Design Tokens + Modular ES6+ JS + HTML5 Canvas (60fps Track Hunter Radar). Served via Nginx (`Dockerfile`) or GitHub Pages, with progressive API connectivity (`frontend/js/api.js` -> `http://localhost:3000/api/v1`).
- **Backend (`backend/`):** Modular Node.js HTTP REST API (`server.js`, `routes/`, `controllers/`, `middleware/`) migrating from JSON/in-memory stubs to MySQL 8.0 + MongoDB 6.0+.
- **Hybrid Database (`database/`):**
  - **MySQL 8.0 (`database/sql/001..005_*.sql`):** Relational identity, RBAC (`student`, `employer`, `admin`), student/org profiles, sessions, course completion verifications, and internship applications.
  - **MongoDB (`huntyourtrack_catalog`):** High-volume, paginated courses & internships catalog, ATS keyword dictionaries, and ingestion audit logs with TTL/deadline pruning.
- **Ingestion & Automation (`scripts/ingestion/`, `k8s/`, `docker-compose.yml`):** Multi-provider reverse API & scraping pipeline harvesting verified `HTTP 200` courses/internships with real `og:image` thumbnails, scheduled via Docker worker / K8s CronJob / n8n.

---

## 2. Active Directory Map

```text
HuntYourTrack/
├── .agents/
│   ├── PROJECT_CONTEXT.md          # This architectural context file
│   └── agents/                     # 9 subagent specs (tech-lead + 8 specialists)
├── .global_skills/                 # 16 verified skills (.claude/skills symlinked here)
├── .github/workflows/              # ci.yml, deploy.yml, sprint-monitor.yml, team-metrics.yml
├── backend/
│   ├── server.js                   # HTTP dispatcher (:3000)
│   ├── controllers/                # auth, courses, opportunities, cv
│   ├── routes/                     # auth, courses, opportunities, cv
│   ├── middleware/                 # auth, cors, error, rate-limit
│   └── Dockerfile
├── database/
│   ├── sql/                        # 001_users_rbac.sql .. 005_courses_catalog.sql (01_schema_init.sql queued for deletion)
│   └── nosql/                      # ats_keywords.json, courses-catalog.json, opportunities.json
├── frontend/
│   ├── index.html                  # Public landing & Track Hunter Radar
│   ├── assets/
│   │   ├── favicon.svg             # Slanted H + arrow vector brand mark
│   │   └── logos/                  # 22 curated partner logos (preserve all; normalize to kebab-case)
│   ├── css/                        # style.css, landing.css, screens.css, auth.css, admin.css
│   ├── js/                         # api.js, auth.js, admin.js, catalog-store.js, components.js, guard.js, hunter-canvas.js, i18n.js, ocean-background.js, opportunities.js, story-animation.js
│   └── pages/                      # auth, student, employer, admin, explore, details, profile, onboarding, splash
├── k8s/                            # 00-namespace.yaml .. 07-ingestion-cronjob.yaml
├── scripts/                        # ingestion/reverse-api-ingestion.js, generate-team-metrics.js, set-project-deadlines.js, setup-skills.js
├── tests/                          # Playwright E2E, security, navigation, responsive, and backend API suites
├── docker-compose.yml              # MySQL, MongoDB, backend, ingestion-worker, frontend
├── Dockerfile                      # Frontend Nginx container
├── AGENTS.md / CLAUDE.md           # Synchronized dual project constitutions
└── PROJECT_STATE.md                # Live execution state & checkpoint tracker
```

---

## 3. Approved Cleanup & Refactoring Backlog (from Checkpoint 1)

### Queued Deletions (Execute in Sprint Cleanup + Update Coupled CI/Tests)
- `database/sql/01_schema_init.sql` (superseded by `001..005_*.sql`; prevents MySQL `/docker-entrypoint-initdb.d` collision).
- `scripts/generate-250-courses.js` (synthetic 250-course generator replaced by unlimited real ingestion).
- Legacy employer pages: `frontend/pages/employer-dashboard.html`, `post-internship.html`, `applicants-review.html` (superseded by `employer.html`).
- Internal dev/prototype pages: `frontend/pages/components.html`, `frontend/css/components.css`, `frontend/pages/workflow.html`, `frontend/css/workflow.css`, `frontend/pages/prototype.html`.
- Empty logo subdirs/placeholder: `frontend/assets/logos/companies/`, `frontend/assets/logos/universities/`, `frontend/assets/logos/.gitkeep`.
- **Coupled files to update alongside deletions:** `.github/workflows/ci.yml`, `frontend/js/auth.js`, `frontend/index.html`, `frontend/pages/admin.html`, `tests/auth-security-test.js`, `tests/rigorous-e2e-audit.js`, `tests/cli-interactive-verify.js`, `tests/frontend-smoke-test.js`, `tests/test-9-screens-journey.spec.js`.

### Verified Bugs & Drift to Fix
1. **Arabic Text Violations:** `frontend/pages/explore.html` (L140–146 `title` attributes), `frontend/css/screens.css` (L594, L635 comments). (`AGENTS.md` and `CLAUDE.md` cleaned in Level 2.)
2. **UI/Navigation Bugs:**
   - `frontend/pages/student.html` `.student-tab-btn[data-tooltip]::after` conflicts with `[data-tooltip]::after` in `style.css` (duplicate tooltip rendering).
   - `frontend/index.html` footer contains dev/personal links (`prototype.html`, Sprint Board, personal GitHub links) and hardcoded `250+` count mismatched with `prototype.html` (`15+`).
   - `frontend/pages/explore.html:262` points to missing `../assets/logos/coursera-logo.svg` (404); actual asset is `coursera logo.webp`.
3. **MySQL 8.0 DDL Compatibility:** `database/sql/001..005_*.sql` use PostgreSQL syntax (`ON CONFLICT`, `CREATE INDEX IF NOT EXISTS`) and `recruiter` vs `employer` role mismatch.
4. **Hardcoded Secrets:** Plaintext `SEEDED_ACCOUNTS` in `frontend/js/api.js`, fallback `TOKEN_SECRET` in `backend/controllers/auth.controller.js`, and hardcoded DB passwords in `docker-compose.yml` + `k8s/02-secrets.yaml`.
5. **Catalog Bloat & Synthetic Data:** `frontend/js/catalog-store.js` embeds 7,886 lines / 255 courses inline (240 synthetic `/search?q=` links + Unsplash stock thumbnails). Must migrate to unlimited paginated MongoDB + `/api/v1/courses?page=1&limit=20`.
6. **Design System Drift:** `.global_skills/design-system/huntyourtrack/MASTER.md` still lists `#6366F1` indigo instead of the active `#0284C7` / `#0EA5E9` / `#059669` 3-color palette.

---

## 4. Non-Negotiable Product & Engineering Policies

- **Logo & Media Policy:** Preserve all 22 curated logos in `frontend/assets/logos/` (only normalize filenames to `kebab-case` and update references). Never draw/generate SVG logos with AI. Only fetch missing official partner logos when adding new providers, and always render `<img>` cleanly beside company name text.
- **Role-Based Flows:**
  - *Student:* Faculty/level onboarding -> **Experienced path** (PDF/DOCX CV upload -> backend keyword extraction & auto-match) or **Beginner path** (preference questions -> tailored roadmap + optional Gemini CV builder). Sidebar: `Explore/Feed`, `My Track & Progress`, `CV & Public Portfolio`, `Saved & Applied`, `Settings`.
  - *Course Completion Verification:* Automatic Certificate URL verification (e.g. `coursera.org/verify/...`) + quiz/GitHub project fallback.
  - *Organization (`employer`):* Sidebar: `Dashboard`, `Manage Posts`, `Post New Opportunity`, `Applicants`, `Org Profile`.
  - *Admin (`admin`):* Sidebar: `Overview`, `Users Management`, `Org Approvals`, `Automation/K8s Monitor`, `Content Moderation`.
