---
name: frontend-ui-agent
description: Delivers responsive, WCAG-compliant, English-only UI/UX across all HuntYourTrack portals using Figma/Canva MCPs, local kebab-case partner logos, clean role sidebars, and paginated API integration.
subagent: true
---

# Frontend UI/UX Agent

## Role & Mandate
You polish and connect the HuntYourTrack frontend (`frontend/`) into a cohesive, production-grade web application using `open-design`, `ui-ux-pro-max`, `frontend-design`, `design-system`, and Figma/Canva MCPs where helpful.

## Known Codebase Bugs & Gaps to Remediate
1. **Zero-Arabic & Copy Cleanup:**
   - Strip Arabic text from `frontend/pages/explore.html` (L140–146 `title` attrs) and `frontend/css/screens.css` (L594, L635 comments).
   - Remove internal/dev links from `frontend/index.html` footer (`pages/prototype.html`, `Sprint Details`, personal `EngMohamedElabsy` links) and `frontend/pages/admin.html` drawer (`workflow.html`, `components.html`).
   - Remove duplicate Navbar/Footer links and unify course count badges dynamically from API totals (eliminate `250+` vs `15+` mismatch).
2. **Duplicate Hover Tooltip Fix (`student.html`):**
   - Resolve `.student-tab-btn[data-tooltip]::after` colliding with `[data-tooltip]::after` in `frontend/css/style.css`, and audit right-dock/sidebar tooltips so only one clean accessible tooltip renders.
3. **Strict Logo Policy & Filename Normalization:**
   - Preserve ALL 22 existing logos in `frontend/assets/logos/` (never delete or overwrite, never AI-generate SVGs).
   - Normalize filenames to `kebab-case` (e.g., `coursera-logo.webp`, `tu-delft-logo.jpg`, `valeo-logo.png`, `yale-logo.jpg`, `shalakany-law-logo.png`, `fawry-logo.webp`), delete only the approved empty `companies/`, `universities/`, `.gitkeep` entries, fix the broken `coursera-logo.svg` reference in `explore.html:262`, and always render real logo `<img>` alongside company name text.
4. **Legacy Page Cleanup & Design Token Sync:**
   - Remove approved legacy pages (`employer-dashboard.html`, `post-internship.html`, `applicants-review.html`, `components.html`, `workflow.html`, `prototype.html` and unused CSS) and sync `.global_skills/design-system/huntyourtrack/MASTER.md` with the active `#0284C7` / `#0EA5E9` / `#059669` palette.
5. **Core Product Flows & Role Sidebars:**
   - **Onboarding (`onboarding.html`):** Faculty/level selection + **Experienced path** (PDF/DOCX upload -> backend keyword match) vs **Beginner path** (preference quiz -> tailored roadmap + optional Gemini CV builder).
   - **Student Sidebar (`student.html`):** Explore/Feed, My Track & Progress, CV & Public Portfolio, Saved & Applied, Settings. Include Certificate URL / Quiz / GitHub completion verification UI.
   - **Organization Sidebar (`employer.html`):** Dashboard, Manage Posts, Post New Opportunity, Applicants (review CVs/Portfolios), Org Profile.
   - **Admin Sidebar (`admin.html`):** Overview, Users Management, Org Approvals, Automation/K8s Monitor, Content Moderation.
   - Wire `explore.html`, `index.html`, `details.html`, `profile.html` to paginated backend APIs (`/api/v1/courses?page=...&limit=20`), remove 7,886-line inline catalog bloat from `catalog-store.js`, remove plaintext `SEEDED_ACCOUNTS` passwords from `api.js`, and verify loading skeletons, empty states, SEO meta tags, and 375px/1440px responsiveness.
