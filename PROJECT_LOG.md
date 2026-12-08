# HuntYourTrack — project log

HuntYourTrack is a course, internship and job discovery platform. The catalogue is built from
provider data, the cards are the product surface, and everything on a card is either a real field
from the record or something the interface does not print at all.

This log records what changed in the working tree, newest last, so the history reads the way the
project was actually built.

## Version log

One row per unit of work, oldest first. The branch is the one it landed from, and the time is
when the merge landed, in Cairo time. The last rows are the units built in the working tree and
shipped in one commit: no branch and no merge time exist for those, so those cells are empty
rather than guessed. What each one changed is written out under Build log below.

| US | What changed | Branch | Merged (Africa/Cairo) |
| --- | --- | --- | --- |
| US04, US05 | Admin Control Panel & Employer Verification Workflow | `feature/us04-us05-admin-panel` | 2026-10-28 19:46 |
| US13 | Unified Single Deployment & Product-First Landing Entry Point | `feature/us13-product-landing-entry-point` | 2026-10-31 15:18 |
| US14 | Secure Authentication Architecture & Role-Based Flow Refactoring | `feature/us14-auth-security-refactor` | 2026-10-31 15:36 |
| US15 | Comprehensive Responsive Layout & Multi-Device Breakpoint Optimization | `feature/us15-responsive-design` | 2026-10-31 15:49 |
| US16 | UI/UX Interaction Polish, Button Semantics & Action Clarity | `feature/us16-ui-ux-button-polish` | 2026-10-31 16:04 |
| US17 | Unified Single-Portal Experience, Dynamic Multi-Role Journeys & Custom Hunter Visual Identity | `feature/us17-unified-portal-architectural-overhaul` | 2026-10-31 16:47 |
| US10 | Employer Dashboard Main UI | `feature/us10-employer-dashboard-main-ui` | 2026-11-01 18:34 |
| US12 | Applicant Review Interface | `feature/us12-applicant-review-interface` | 2026-11-01 18:59 |
| — | Organize employer portal into frontend and clean root directory | `feature/employer-architecture-polish` | 2026-11-01 20:39 |
| — | Organize HTML pages into pages/ directory and eliminate duplicate logo | `feature/reorganize-html-pages-and-assets` | 2026-11-01 20:54 |
| — | Complete academic evaluation deliverables (Concept & Tools, Requirements SRS, Designs UML, UI/UX with Figma) | `feature/academic-evaluation-deliverables` | 2026-11-02 13:48 |
| — | DreamWorks Cloud Fisherman, anti-gravity interactive background, and multi-hook discipline roadmap | `feature/us18-dreamworks-cloud-hunter` | 2026-11-02 16:26 |
| — | 3D Ocean Visibility, Employer Hub Script Fix, Zero Arabic Leaks | `feature/fix-ocean-visibility-and-employer-hub` | 2026-11-02 16:57 |
| US18 | UI/UX Clarity, Interactive Track Hunter Engine, Command Palette & Navbar Themes | `feature/us18-ui-ux-clarity-and-hunter-engine` | 2026-11-02 17:29 |
| — | sanitize personal identity, align academic departments, and expand multi-theme palette | `feature/us19-us20-team-handover-and-privacy-sanitization` | 2026-11-02 21:21 |
| — | Unified Theme Dropdown, Signout Persistence & roadmap.sh Visual Trees | `feature/us21-roadmap-tree-and-unified-theme-system` | 2026-11-02 22:09 |
| — | 3D Interactive Card Flip, Celestial Starlight Canvas & Validated Track Search | `feature/us22-3d-card-flip-and-theme-polish` | 2026-11-02 22:38 |
| US23 | Track Hunter multi-theme canvas blending, top navbar polish, and release v2.0.0 | `feature/us23-hunter-theme-adaptation-and-navbar-polish` | 2026-11-02 23:04 |
| — | add technical architecture discussions to deliverables matrix | `feature/academic-discussions-and-docs` | 2026-11-03 00:26 |
| — | formalize student engineering team roster and discussions index | `feature/academic-team-srs` | 2026-11-03 00:39 |
| — | correct section teaching assistant to Eng. Hoda across all deliverables | `fix/academic-supervisor-hoda` | 2026-11-03 00:47 |
| — | add agent constitution directives, codex tooling config, and team metrics | `feature/chore-agent-directives-and-team-scorecard` | 2026-11-06 00:22 |
| — | Feature/UI redesign | `feature/ui-redesign` | 2026-11-06 17:49 |
| US28, US29 | Lovable UI/UX Design Fusion with Vanilla Architecture Restoration | `feature/us28-us29-lovable-ui-fusion` | 2026-11-06 22:15 |
| — | restore .opp-card and .opp-countdown-badge selectors | `fix/opp-card-selectors` | 2026-11-06 22:23 |
| US28, US29 | monochrome dark/light themes, academic README restore & Lovable hero fusion (US28 & US29) | `fix/ui-redesign-monochrome-academic` | 2026-11-06 22:52 |
| US30, US32 | zero-emoji enterprise architecture, bespoke brand mark & cosmic galaxy stellar radar (US30-US32) | `feat/cosmic-galaxy-brand-redesign` | 2026-11-06 23:52 |
| US18 | Visual Identity Redesign & Architecture Refactor | `feature/us18-visual-identity-redesign` | 2026-11-07 02:23 |
| US18 | Pure B&W Theme System, Realistic Galaxy & Professional Track Hunter Radar | `feature/us18-theme-overhaul` | 2026-11-07 06:01 |
| — | resolve dark contrast, uncouple canvas stars, add dismiss chips, bookmark ribbon & universal signout | `feature/admin-galaxy-signout-polish` | 2026-11-21 23:06 |
| US33 | Remove Arabic Language & Unify 100% English UI | `feature/us33-remove-arabic-unify-english` | 2026-11-22 04:04 |
| — | delete redundant skills symlink in favor of .global_skills | `chore/remove-redundant-skills-symlink` | 2026-11-22 04:28 |
| US34 | Class Central & Roadmap Course Aggregator with Visual Syllabi | `feature/us34-course-aggregator` | 2026-11-23 04:29 |
| — | Us39 comprehensive playwright e2 e security & visual motion audit | `US39-Comprehensive-Playwright-E2E-Security-&-Visual-Motion-Audit` | 2026-11-23 17:03 |
| US38 | Modular Backend Architecture & Hybrid Database Integration | `feature/us38-modular-backend-architecture` | 2026-11-23 20:15 |
| US35 | Feature/us35 secure auth flow | `feature/us35-secure-auth-flow` | 2026-11-24 01:54 |
| US36 | motionsites.ai Minimalist Navigation & Icon-Driven System | `feature/us36-minimalist-navigation` | 2026-11-24 03:57 |
| US37 | motionsites.ai Interactive Landing, 3D Tilt Micro-Motions & Dashboards Overhaul | `feature/us37-motionsites-interactive-landing` | 2026-11-24 06:20 |
| US40 | Class Central + Internships Unified Data Catalog & State Engine | `feature/us40-class-central-catalog` | 2026-11-27 20:12 |
| US41 | GradientDeck & MotionSites Design System + Splash & Onboarding Screens | `feature/us41-design-splash-onboarding` | 2026-11-27 20:17 |
| US42 | Class Central Explore, Faceted Search/Filter & Unified Details Screens | `feature/us42-explore-details-screens` | 2026-11-27 20:28 |
| US43 | Connected 9-Screen User Journey (Home, Auth, Dashboard, Profile/Favorites, Prototype) | `feature/us43-connected-9-screens` | 2026-11-27 20:37 |
| US44 | 9-Screen Desktop & Mobile Playwright E2E Verification & Docs Sync | `feature/us44-9-screens-e2e` | 2026-11-27 20:44 |
| US45 | 3-Color Contrast System, Concise Navbar, AI Search Enter-Key & Auth-Gated Persistence | `feature/us45-ux-contrast-roles-search` | 2026-11-27 22:49 |
| US46 | Exact H+Arrow Logo, Realistic Bow Storytelling, Guest Favorites Cache & Backend Sync | `feature/us46-arch-bow-logo-polish` | 2026-11-28 12:41 |
| US47 | Realistic Desk/Bow Storytelling, Strict Password Verification & Student Sidebar | `feature/us47-bow-auth-student-sidebar` | 2026-11-28 14:31 |
| US48 | Realistic Desk-Sitting, Two-Handed Bow & Target-Stuck Arrow Animation | `feature/us48-desk-sitting-bow-stuck-arrows` | 2026-11-28 15:49 |
| US49 | Student Compact Icon Sidebar, Topbar Avatar & Real CV File Upload | `feature/us49-student-sidebar-avatar-cv-upload` | 2026-11-28 16:11 |
| US50 | Course Cards (i) Info & Bookmark Icons with Seamless Guest Favorites | `feature/us50-card-icons-guest-favorites` | 2026-11-28 16:31 |
| US51 | Fix Avatar Color/Sizing, Auto-Prune Expired Deadlines & 250+ Unified Catalog | `feature/us51-logos-deadline-pruning-250-catalog` | 2026-11-28 17:47 |
| US53 | Explore Pagination, Branded Arrow Preloader, CI Fix & Story Realism | `feature/us53-explore-pagination-preloader-story-realism` | 2026-11-28 20:05 |
| US54 | UI Polish, Favorites Full-Card, Layout Switcher & K8s Architecture Setup | `feature/us54-ui-favorites-k8s-architecture` | 2026-11-28 23:11 |
| — | Sprint 1: UI/UX Cleanup, Kebab-Case Logos, Tooltip Fix & Legacy Page Removal | `feature/sprint1-ui-cleanup-logos-polish` | 2026-12-02 22:35 |
| — | Sprint 2: Hybrid MySQL 8.0 & MongoDB Integration, Secret Externalization & Paginated Auth APIs | `feature/sprint2-hybrid-db-secure-api` | 2026-12-02 23:02 |
| — | Sprint 3: Unlimited Multi-Provider Real Ingestion, og:image Verification & Expiration Automation | `feature/sprint3-real-ingestion-automation` | 2026-12-02 23:14 |
| — | Sprint 4: Student Onboarding Flows, Certificate Verification, Role Polish & Production Deployment | `feature/sprint4-integration-flows-launch` | 2026-12-02 23:43 |
| — | Sprint 5: UX Unification, Login/Details/Search Fixes & Global Ingestion | `feature/sprint5-ux-unification-global-automation` | 2026-12-03 08:43 |
| — | Sprint 6: 3D Interactive Unified Cards + Full-Platform QA Testing | `feature/sprint6-3d-cards-full-qa` | 2026-12-03 09:00 |
| — | Fix: CI Backend Dependencies & Deep Algorithm/Logic Audit | `fix/ci-and-deep-audit` | 2026-12-03 09:12 |
| — | Sprint 7: UX/UI Polish, Directional 3D Cards, Accurate Search & Real Internship Expansion | `feature/sprint7-ux-polish-3d-direction-internships` | 2026-12-03 09:41 |
| — | Sprint 8: Fix Blank Home Internships, Full-Results Search, Strict Dedup & Egypt Ecosystem | `feature/sprint8-home-internships-search-egypt` | 2026-12-03 10:26 |
| — | Fix: Auth Flow, Demo Role Switcher & Remove Generic Blue-Dot Logos | `fix/auth-accounts-and-logos` | 2026-12-03 13:56 |
| — | Sprint 9: Unified HCI Workspaces, Floating Icon Dock, Profile Persistence & Catalog Expansion | `feature/sprint9-hci-workspaces-dock-persistence` | 2026-12-03 14:37 |
| — | Hotfix: Workspace CSS, Admin Dark-Mode Contrast, Unified Brand & Cosmic Canvas | `fix/workspace-ui-css-overhaul` | 2026-12-03 15:16 |
| — | Sprint 10: Single-Source-of-Truth Shared Shell (DRY), Hover-Reveal Logo & Admin/Student Overhaul | `fix/dry-shared-shell-student-admin` | 2026-12-03 15:34 |
| — | Micro-Polish: Flush-Left H Logo, Uniform 40px Dock, Collapsible Mobile Toggle, Fluid Admin Table & View Transitions | `fix/seamless-shell-and-dock-sizing` | 2026-12-03 15:58 |
| US69 | Sprint 11 — Global Auth Sync, Unified Topbar Search, Light-Mode Logo, Clean Favorites & Hash Routing | `fix/us69-sync-search-logo-hash-routing` | 2026-12-07 15:59 |
| US70 | Hotfix — Topbar Search Styling & Results Bug, Auth Sync & Light-Mode Logo | `fix/us70-search-auth-logo-hotfix` | 2026-12-07 16:13 |
| — | Quick Polish: No-Cache Local Server & Compact Icon-Only Sign Out | `fix/quick-polish-nocache-icon-signout` | 2026-12-07 16:25 |
| US71 | Sprint 12 — Smart Fuzzy Search, Master Registry, Obsidian Neural Track Galaxy, Admin Providers & Course Reports/Chat | `feat/us70-neural-galaxy-providers-reports-search` | 2026-12-07 16:56 |
| US72 | Sprint 13 — True Obsidian Galaxy, Unified Catalog+Providers & K8s Health, Executive Dashboard, Follow System & Notifications | `feat/us71-galaxy-dashboard-notifications` | 2026-12-07 17:34 |
| US73 | Sprint 14 — Clean Galaxy Drill-Down, Executive Admin/Users UI, Liquid Glass Dock Settings, Pagination/Sorting & Card Polish | `feat/us73-galaxy-admin-ux-pagination-cards` | 2026-12-07 18:29 |
| HYT-0920 | card anatomy |  |  |
| HYT-0930 | records with no logo |  |  |
| HYT-0940 | three cards per row |  |  |
| HYT-0950 | wordmark logos |  |  |
| HYT-0960 | jobs cards |  |  |
| HYT-0970 | responsive pass |  |  |
| HYT-0980 | covers, and rows that stay level |  |  |
| HYT-0990 | English only |  |  |
| HYT-1010 | words that mean something |  |  |
| HYT-1020 | a logo that is missing |  |  |
| HYT-1030 | initials under a mark |  |  |
| HYT-1050 | the student's own page |  |  |

## How it is served

    cd frontend && python3 -m http.server 3000
    open http://localhost:3000/pages/courses.html

Data lives in `frontend/data` as static JSON. The backend under `backend/` and the schema under
`database/` are the server-side path; the front end works without them.

## Build log

### HYT-0920 — card anatomy
One card, one reading order: provider mark, provider name, kind chip, follow control, the time
left, and a Details flip. A card states what it is before it says anything else.

### HYT-0930 — records with no logo
A provider without a logo gets a two-letter monogram on that organisation's own hue, in both
themes, instead of an empty box.

### HYT-0940 — three cards per row
The grid was 4px short of three columns at the common laptop width. Fixed at the source.

### HYT-0950 — wordmark logos
A wordmark already carries the company name, so it gets a wide slot and the printed name steps
aside. Square marks keep the printed name. The flipped face gained a facts grid and a skills block.

### HYT-0960 — jobs cards
Job postings got the same card as courses: cover, provider, kind chip, and a flip. Jobs are no
longer a list of thin rows.

### HYT-0970 — responsive pass
390, 768, 1024 and 1440 tested in both themes. The flip control stays visible at every width.
The back of a card states one outcome sentence instead of repeating the skills list.

### HYT-0980 — covers, and rows that stay level
Course images went from 2,114 to 6,473 of 8,805 records, provider logos to 2,887, internship
images from 22 to 134 of 309. Arabic records gained covers: 1,454 of 1,757. A designed cover now
holds the same 16:9 slot as a photograph, so a row that mixes both stays level, and a record
without an image keeps the initials rather than a hole.

### HYT-0990 — English only
The interface and the catalogue are English. The Arabic set stays loaded and intact behind
`SHOW_ARABIC_CATALOGUE` in `js/catalog-store.js` and returns with the language switch. Cairo is
self-hosted in `assets/fonts` with proper right alignment, ready for that switch.

### HYT-1010 — words that mean something
A language is not a track: a record whose only field is "Arabic" or "English" no longer prints it
as a subject. The "Global" region chip was a value we invented; region is blank unless the record
has one, and language and region chips only render with a real value.

### HYT-1020 — a logo that is missing
When a logo image is missing or removed, the printed provider name comes back. Previously the
wordmark layout stayed on and left only the initials in a wide slot.

### HYT-1030 — initials under a mark
A mark that is actually there never shows its initials underneath it, in any slot. The initials
remain the fallback for the records that have no mark at all.

### HYT-1050 — the student's own page
The student surface is three tabs, My Courses, My Internships and My Jobs, each built from the
signed-in profile instead of the whole catalogue. A record shows a fit chip read from its own
skills, and where it does not fit, a gap reason that names the course which would close it. The
catalogue adds a Recommended for me row for the same account, and the Recommended ribbon now
repaints instead of keeping its previous colour. `plainText()` cleans 157 opportunity records that
stored escaped HTML in `desc`, so a stored title prints as a title.

## Data notes

- 8,805 courses, 6,473 with a cover image; 2,887 provider logos; 309 internships, 134 with an image.
- 516 job postings, no image field on those records.
- 1,757 Arabic records, 1,454 with a cover, held behind the language switch.
- Covers are hotlinked to the provider's own published URL, with `data/covers-manifest.json`
  mapping id to source URL to local file. Copyright of those images is the owner's decision.

## Open work

- Live job ingestion: Jooble Egypt (free, 100 requests a day) plus keyless ATS boards
  (Greenhouse, Lever, Ashby, Workable, RemoteOK), no paid provider.
- The language switch, and the 303 Arabic records that have no image on their own page.
