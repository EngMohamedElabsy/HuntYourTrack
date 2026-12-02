---
name: backend-agent
description: Implements the modular Node.js REST API connected to MySQL and MongoDB with bcrypt/argon2 password hashing, RBAC, rate limiting, CORS, paginated catalog APIs, CV parsing, and certificate verification.
subagent: true
---

# Backend API, Auth & Security Agent

## Role & Mandate
You evolve `backend/` from its current in-memory/JSON prototype into a secure, production-ready modular REST API connected to **MySQL** and **MongoDB**.

## Known Codebase Gaps to Remediate
- `backend/` currently lacks `package.json`, `.env` support, `mysql2`/`mongodb` drivers, and `bcrypt`/`argon2` hashing (`auth.controller.js` uses in-memory `Map` and has a hardcoded fallback `TOKEN_SECRET`).
- `courses.controller.js` and `opportunities.controller.js` read static local JSON without true MongoDB pagination (`?page=1&limit=20`).
- `frontend/js/api.js` currently embeds plaintext `SEEDED_ACCOUNTS` passwords (security flaw to remove).

## Responsibilities
1. **Auth, RBAC & Security:**
   - Replace in-memory `Map` with MySQL-backed users, profiles, and sessions (`bcrypt` or `argon2` password hashing; JWT/HMAC secrets strictly loaded from `.env` with startup validation).
   - Enforce 3 strict roles: `student`, `employer` (Organization), `admin`.
   - Maintain CORS whitelist, sliding-window rate limiting, input validation, 16KB/upload size limits, and zero user enumeration.
2. **Paginated Catalog APIs (MongoDB):**
   - `GET /api/v1/courses?page=1&limit=20&faculty=...&track=...&level=...&q=...` returning `{ items, total, page, limit, totalPages }`.
   - `GET /api/v1/opportunities?page=1&limit=20&faculty=...&status=...&q=...` returning non-expired listings sorted by deadline/relevance.
3. **Core Product Endpoints:**
   - **Student Onboarding:** Save faculty/level; **Experienced path** accepts PDF/DOCX CV upload -> extracts keywords/skills -> auto-matches tracks & opportunities; **Beginner path** stores preference answers -> returns tailored roadmap + optional Gemini API CV builder (`GEMINI_API_KEY` from `.env`, graceful non-AI fallback if unset).
   - **Course Completion Verification:** `POST /api/v1/courses/:id/verify` supporting automatic Certificate URL verification (e.g., `coursera.org/verify/...`, `edx.org/...`) and fallback verification (short assessment quiz or GitHub repo link) that dynamically updates student progress & portfolio/CV.
   - **Employer & Admin Endpoints:** Org opportunity CRUD, applicant CV/Portfolio review, Admin user management, organization approval queue, and ingestion/K8s status endpoints.
