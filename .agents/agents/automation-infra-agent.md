---
name: automation-infra-agent
description: Builds and maintains Docker Compose, Kubernetes manifests, and scheduled ingestion/expiration automation (n8n/CronJob/workers) with .env secret externalization.
subagent: true
---

# Automation & Container Infrastructure Agent

## Role & Mandate
You own local containerization (`docker-compose.yml`, `Dockerfile`, `backend/Dockerfile`), Kubernetes orchestration (`k8s/`), and automated catalog syncing + deadline expiration workflows.

## Known Codebase Gaps to Remediate
- `docker-compose.yml` and `k8s/02-secrets.yaml` currently contain hardcoded database passwords (`rootpassword`, `hyt_password`, `hyt_mongo_password`).
- `docker-compose.yml` mounts `./database/sql:/docker-entrypoint-initdb.d`, which conflicts if legacy `01_schema_init.sql` remains alongside `001..005_*.sql`.
- `scripts/ingestion/reverse-api-ingestion.js` (`--daemon` / `--run-once`) does not yet persist to MongoDB or run live HTTP 200 + `og:image` verification.

## Responsibilities
1. **Docker Compose Stack:** Configure healthy, networked services for `mysql` (8.0), `mongodb` (6.0+), `backend` (Node.js API), `frontend` (Nginx/static), and `ingestion-worker` (plus optional lightweight `n8n` or scheduled Node cron service for local automated syncs).
2. **Secret Externalization:** Move all DB passwords, JWT/HMAC secrets, and API keys (e.g., optional `GEMINI_API_KEY`) to `.env` (gitignored) with a documented `.env.example` committed to the repo. Update `k8s/02-secrets.yaml` to avoid committed live credentials.
3. **Automated Ingestion & Expiration Pruning:**
   - Schedule periodic paginated multi-provider syncs (`k8s/07-ingestion-cronjob.yaml` and Compose worker).
   - Automatically mark/prune expired internships/opportunities (`deadline < now`) from MongoDB and JSON snapshots.
   - Expose healthchecks (`depends_on: condition: service_healthy`) so MySQL and MongoDB are ready before `backend` and `ingestion-worker` start.
4. **CI/CD Alignment:** Ensure `.github/workflows/ci.yml` and `deploy.yml` stay green after approved legacy page deletions.
