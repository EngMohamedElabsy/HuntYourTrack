# HuntYourTrack — Production Deployment Guide

## 1. Architecture Overview
HuntYourTrack uses a decoupled full-stack hybrid architecture:
- **Frontend (`frontend/`):** Static HTML5, CSS3, and modular ES6+ JS (compatible with GitHub Pages, Vercel, Netlify, or Docker Nginx).
- **Backend API (`backend/`):** Modular Node.js HTTP REST API (`server.js`) with `bcryptjs` auth, RBAC (`student`, `employer`, `admin`), CORS, rate limiting, and paginated catalog endpoints.
- **Relational Database (MySQL 8.0):** Stores `roles`, `users`, `student_profiles`, `sessions`, `opportunity_applications`, `student_course_enrollments`, and `completion_verifications` (`database/sql/001..005_*.sql`).
- **NoSQL Catalog (MongoDB):** Stores high-volume verified courses, active internships, ATS keywords, and ingestion logs.
- **Ingestion Worker (`scripts/ingestion/reverse-api-ingestion.js`):** Periodically syncs real courses and prunes expired opportunities.

---

## 2. Required Environment Variables (`.env`)
Copy `.env.example` to `.env` (never commit `.env` to Git):

| Variable | Purpose |
| :--- | :--- |
| `PORT` | Backend HTTP port (default `3000`) |
| `NODE_ENV` | `production` in live environments |
| `ALLOWED_ORIGINS` | Comma-separated frontend origins (e.g. `https://engmohamedelabsy.github.io`) |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DB`, `MYSQL_USER`, `MYSQL_PASSWORD` | Managed MySQL 8.0 connection (Aiven / TiDB Cloud / Docker) |
| `MONGO_URI`, `MONGO_DB_NAME` | Managed MongoDB Atlas connection string |
| `TOKEN_SECRET` | Random >=32-byte HMAC-SHA256 signing secret (required in production) |
| `GEMINI_API_KEY` | Optional server-side Gemini API key for dynamic CV summary generation |

---

## 3. Deployment Steps

### A. Frontend (GitHub Pages or Vercel)
- **GitHub Pages:** Automated via `.github/workflows/deploy.yml` serving `frontend/` on push to `main`.
- **Vercel:** Set root/output directory to `frontend/` and configure `window.HYT_API_BASE` to point to your live backend URL (`/api/v1`).

### B. Managed Hybrid Databases
1. **MySQL 8.0 (Aiven / TiDB Cloud / Railway):**
   Execute `database/sql/001_users_rbac.sql` through `005_courses_catalog.sql` in order.
2. **MongoDB Atlas:**
   Create a cluster and set `MONGO_URI` in your backend host environment; `backend/config/db.js` automatically creates indexes and seeds from `database/nosql/*.json` if empty.

### C. Backend & Ingestion Worker (Render / Railway / Docker Compose / Kubernetes)
- **Docker Compose (Local / VPS):**
  ```bash
  cp .env.example .env   # populate real secrets
  docker compose up -d --build
  ```
- **Render / Railway (Backend Service):**
  - Build command: `npm install --prefix backend --omit=dev`
  - Start command: `node backend/server.js`
  - Health check path: `/api/v1/health`
- **Scheduled Ingestion (CronJob / Render Cron / Kubernetes `k8s/07-ingestion-cronjob.yaml`):**
  - Command: `node scripts/ingestion/reverse-api-ingestion.js --max-pages=10`
  - Schedule: every 6–12 hours (`0 */6 * * *`).
