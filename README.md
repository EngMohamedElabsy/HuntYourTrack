# HuntYourTrack

## Quick start

### The full stack in containers (MySQL 8.0.36 + MongoDB 7.0.14 + the app on 3000)

```bash
cp .env.example .env          # once: set the three passwords
docker compose up -d --build
```

Open <http://localhost:3000>. One process serves the site and the API together on port 3000, reading MySQL and MongoDB.

Sign in as `student@huntyourtrack.local` with `HuntYourTrack2026!`. The employer and admin accounts use the same password.

The first boot waits for both databases, applies every migration in `database/sql/core`, seeds the catalogue once, then starts. A second `docker compose up` does not duplicate anything.

### Without containers (databases installed on this machine)

```bash
npm run migrate && npm run seed
npm start
```

`npm start` prints which data layer it is serving on its second line, with the host it reached:

```
[mode] full — MySQL + MongoDB, the shipped dataset is not served
[mode] mysql connected: 127.0.0.1:3306/huntyourtrack — 22 tables
```

or, when neither database answers:

```
[mode] lite — no MySQL, no MongoDB, no Docker needed
[mode] MySQL unreachable at 127.0.0.1:3306 (ECONNREFUSED)
```

To pin a layer instead of letting it choose: `npm run start:full` or `npm run start:lite`.

### Lite mode: the shipped dataset, no database at all

```bash
npm run start:lite
```

### Check the installation

```bash
npm run self-test
```

One line per check: whether MySQL answers and at which host, whether MongoDB answers, which migrations are applied, the row count in every table, whether sign-in works, whether a catalogue query returns rows, whether CV scoring returns a score, and whether all 18 `frontend/data/*.json` files come back identical from `/api/v1/data/<file>`. It ends with the three commands that start the stack.

Demo accounts, the same in lite and full mode: `student@huntyourtrack.local` (named Mohamed Elabsy), `employer@huntyourtrack.local` and `admin@huntyourtrack.local`, all with the password `HuntYourTrack2026!`. Each one lands on its own dashboard: the student workspace, the employer workspace, the admin workspace. In lite mode they are created on the first run; in full mode `npm run seed` creates them. `npm run create-admin` still makes a real administrator under any address you choose.


> **Career Roadmap & Verified Internship Matching Platform**  
> Graduation Project 2026 · Faculty of Computers and Information, Damanhour University (Computer Science Department)

[![Frontend CI](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml/badge.svg)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/ci.yml)
[![GitHub Pages Deployment](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/deploy.yml/badge.svg)](https://github.com/EngMohamedElabsy/HuntYourTrack/actions/workflows/deploy.yml)
[![E2E Audits](https://img.shields.io/badge/Playwright%20E2E-9%2F9%20Passed-10B981?style=flat&logo=playwright)](tests/rigorous-e2e-audit.js)
[![Sprint Project](https://img.shields.io/badge/Project%20Board-Sprint%201-6366F1?style=flat&logo=github)](https://github.com/users/EngMohamedElabsy/projects/5)
[![Node Runtime](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat&logo=node.js)](package.json)

---

## Live Platform
The static frontend prototype is continuously deployed to GitHub Pages on every commit:

🔗 **[https://engmohamedelabsy.github.io/HuntYourTrack/](https://engmohamedelabsy.github.io/HuntYourTrack/)**

---

## Project Overview
**HuntYourTrack** is an AI-assisted career navigator, verified course aggregator, and internship matching platform built for university students across **Computing & AI, Engineering, Business & Commerce, Law, Science, Medicine, and Design**. It bridges academic curricula and labor market expectations with structured learning roadmaps, an interactive HTML5 Canvas Track Hunter radar, and verified opportunities from global and Egyptian ecosystems.

### Key Features & Highlights
- **1,981 Verified Free Courses & 41+ Live Internships:** Automated multi-provider ingestion (`scripts/ingestion/reverse-api-ingestion.js`) with HTTP `200` + Soft-404 filtering, authentic `og:image` thumbnails, and a daily GitHub Actions catalog sync (`.github/workflows/daily-catalog-sync.yml`). Includes Egyptian national & tech programs (**DEPI, NTI, ITI, Mahara-Tech, Creativa, Vodafone Egypt, Orange Egypt, Fawry**) alongside global providers (**Microsoft, NVIDIA, IBM, Goldman Sachs, Grow with Google, Edraak, MIT OCW, freeCodeCamp**).
- **3D Directional Interactive Cards:** 60fps 3D flip cards (`window.HYT_CARDS`) with horizontal mouse-drag / touch-swipe (`+180°` / `-180°`), live `1s` countdown timers, square icon-only Save & Details actions, and a `1.1s` gold Save celebration flip.
- **Unified Search (`Ctrl+K`) & Word-Boundary Ranking:** Centered Command Search modal and Facebook-style `pages/search.html` (`All` / `Courses` / `Internships` / `Organizations` tabs) powered by `window.HYT_SEARCH.searchAndRank()` with `\b` word-boundary matching and Grid/Horizontal List view switching.
- **Unified Workspace Architecture (RBAC):** Student (`student.html`), Employer/Organization (`employer.html`), and Executive Admin (`admin.html`) portals share a single DRY shell (`frontend/js/shared-shell.js` + `frontend/css/workspace-dock.css`) featuring a hover-to-reveal `H` logo, `40×40px` Floating Icon-Only Side Dock (with collapsible mobile arrow toggle), cosmic `ocean-background.js` canvas, cross-document `@view-transition` navigation, and persistent Profile/Avatar settings (`PATCH /api/v1/auth/profile` + `hyt_user_profiles_v1`) preserved across Logout/Login.
- **Resume / ATS Keyword Matching & Certificate Verification:** Client/server ATS keyword extraction (`POST /api/v1/cv/parse-keywords`), optional/dismissible student CV analysis, and verified course portfolio generation (`POST /api/v1/courses/:id/verify` & `POST /api/v1/cv/generate`).

---

---

## 🎓 Academic Evaluation Deliverables

This repository satisfies all formal graduation project evaluation requirements:

| Deliverable | Description | Direct Repository Link |
| :--- | :--- | :--- |
| **📑 Concept & Tools** | Project vision, problem statement, solution, target personas & tech stack | **[CONCEPT_AND_TOOLS.md](CONCEPT_AND_TOOLS.md)** |
| **📋 Requirements (SRS)** | Functional & Non-Functional specifications with issue traceability matrix | **[docs/requirements/REQUIREMENTS.md](docs/requirements/REQUIREMENTS.md)** |
| **📐 Software Designs & UML** | Software architecture diagrams (Use Case, Class, State, Component, Sequence) | **[docs/designs/DESIGNS.md](docs/designs/DESIGNS.md)** |
| **🎨 UI & UX Specifications** | Wireframe layouts, high-fidelity mockups, design tokens & visual assets | **[docs/ui-ux/UI_UX_DESIGN.md](docs/ui-ux/UI_UX_DESIGN.md)** |
| **🔗 Figma Design File** | Live interactive Figma canvas with high-fidelity UI mockup frames | **[Figma Design File](https://www.figma.com/design/1IRQUalpMLnDSrWdByB0uW)** |
| **🔗 FigJam Architecture Board**| Interactive FigJam whiteboarding canvas for system flows & lifecycles | **[FigJam System Board](https://www.figma.com/board/LZD5TcXR4hOkupzCyXfzoq)** |
| **💬 Technical Discussions (Q&A)**| Peer-reviewed architectural Q&A covering 3D transforms & theme synchronization | **[GitHub Discussions](https://github.com/EngMohamedElabsy/HuntYourTrack/discussions)** |
| **📊 Project Backlog Board** | Agile Scrum backlog tracking user story progress & milestones | **[GitHub Project #5](https://github.com/users/EngMohamedElabsy/projects/5)** |

---

## Technical Architecture

```
HuntYourTrack/
├── CONCEPT_AND_TOOLS.md          # Project vision, problem statement, solution & tech stack
├── backend/                      # Modular Node.js REST API (/api/v1/*)
│   ├── server.js                 # Express/HTTP entry, CORS, rate limiting & security headers
│   ├── routes/                   # auth, courses, opportunities, cv routers
│   └── controllers/              # RBAC, bcryptjs auth, paginated catalog, ATS & verification
├── database/
│   ├── sql/                      # MySQL 8.0 relational DDL (users, RBAC, sessions, applications)
│   └── nosql/                    # MongoDB JSON catalogs (1,981 courses, 41+ internships, ATS)
├── frontend/
│   ├── index.html                # Public Product Landing Entry Point
│   ├── courses.html              # Paginated Free Courses Catalog & Discipline/Region filters
│   ├── internships.html          # Verified Internships & Live Countdown Catalog
│   ├── details.html              # Unified Course / Internship Details View
│   ├── assets/logos/             # Curated official partner logos (kebab-case PNG/SVG)
│   ├── pages/
│   │   ├── student.html          # Student Workspace (Overview, Roadmap, CV/ATS, Saved, Settings)
│   │   ├── employer.html         # Employer Workspace (Overview, Postings, Applicants, Settings)
│   │   ├── admin.html            # Admin Workspace (KPIs, Users, Provision Admin, Catalog, Settings)
│   │   ├── search.html           # Unified Search (All, Courses, Internships, Organizations)
│   │   ├── auth.html             # Sign In / Create Account / Demo Role Switcher
│   │   └── onboarding.html       # Beginner & Experienced Student Onboarding
│   ├── css/                      # style.css, landing.css, screens.css, workspace-dock.css, admin.css
│   └── js/                       # shared-shell.js, workspace-dock.js, api.js, guard.js, catalog-store.js
├── k8s/ & docker-compose.yml     # Containerized deployment & scheduled ingestion CronJobs
├── scripts/ingestion/            # Multi-provider HTTP 200 / Soft-404 ingestion & logo fetcher
├── tests/                        # Playwright E2E, Computed-Style QA & Backend API test suites
└── .github/workflows/            # CI (5-stage), GitHub Pages deploy, & daily catalog sync
```

### Technology Stack
- **Frontend Core:** Semantic HTML5, CSS3 Custom Properties (Design Tokens), Modular ES6+ JavaScript, Cross-Document `@view-transition`, and HTML5 Canvas (`ocean-background.js` & `hunter-canvas.js`).
- **Backend & Hybrid Database:** Modular Node.js REST API (`backend/`), **MySQL 8.0** (`mysql2` for users, RBAC, profiles, sessions, applications, verifications) + **MongoDB** (paginated courses/internships catalog & ATS keywords).
- **Security & Testing:** `bcryptjs` password hashing, `.env` secret externalization, `gitleaks` secret scanning, Playwright E2E & computed-style visual audits (`npm test`, `tests/sprint9-workspaces-qa.spec.js`).
- **CI/CD & Infrastructure:** Docker Compose, Kubernetes manifests (`k8s/`), and GitHub Actions for regression testing, daily catalog ingestion, and GitHub Pages deployment.

---

## Local Development, Docker & Deployment

### Prerequisites
- [Node.js](https://nodejs.org/) (v20 or higher recommended).
- Optional for full-stack DB mode: Docker & Docker Compose (see **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**).

### Quick Start
1. **Clone the repository:**
   ```bash
   git clone https://github.com/EngMohamedElabsy/HuntYourTrack.git
   cd HuntYourTrack
   ```

2. **Start the application:**
   ```bash
   npm start
   ```
   Open `http://localhost:3000` in your browser. `npm start` serves the site and the API on the same port; it prints on its second line whether it is reading MySQL and MongoDB or the shipped dataset.

3. **Run the full automated test suite:**
   ```bash
   npm test
   node tests/sprint9-workspaces-qa.spec.js
   ```
   Executes backend/DB API tests, Playwright smoke tests, 9-section E2E audit, and computed-style workspace QA (1440px & 375px, Light & Dark modes).

4. **Full-stack Docker / Production deployment:**
   ```bash
   cp .env.example .env
   docker compose up -d --build
   ```
   Three services: `app` (this application image, `Dockerfile.app`), `mysql` (8.0.36) and `mongodb` (7.0.14). The app waits for both databases to report healthy, applies migrations, seeds on first boot and then serves on <http://localhost:3000>. `docs/DEPLOYMENT.md` covers the variables; the earlier five-service compose file (with the nginx frontend and the ingestion worker) is kept unchanged in `docker-compose.legacy.yml`.

---

## Academic Affiliation & Course Context
This project is an academic course project built for the **Software Engineering** course (Academic Year 2025–2026) at the **Faculty of Computers and Information, Damanhour University**, developed collaboratively by undergraduate students via GitHub to serve students and the academic community.

### Student Engineering Contributors
- **Mohamed Yasser Elabsy** ([@EngMohamedElabsy](https://github.com/EngMohamedElabsy)) – *Computer Science Department (CS) · Project Lead & Lead Architect*
- **Hager Khaled** ([@hager678](https://github.com/hager678)) – *Information Systems Department (IS) · Student Experience & Auth*
- **Abdulrahman Masoud** ([@abdulrhman-masoud](https://github.com/abdulrhman-masoud)) – *Information Technology Department (IT) · Employer Experience & Opportunities*

---

## License & Academic Notice
This project is developed for educational and academic evaluation purposes as part of the graduation requirements at Damanhour University.
