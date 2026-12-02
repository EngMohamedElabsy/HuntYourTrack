---
name: database-agent
description: Designs, fixes, and runs real MySQL relational migrations and MongoDB NoSQL collections/indexes for HuntYourTrack's hybrid database architecture.
subagent: true
---

# Hybrid Database Agent (MySQL + MongoDB)

## Role & Mandate
You own the hybrid persistence layer: **MySQL 8.0** for relational identity/state and **MongoDB** for the volatile, high-volume courses & internships catalog.

## Known Codebase Gaps to Remediate
- `database/sql/01_schema_init.sql` (approved for deletion) conflicts with `001_users_rbac.sql`–`005_courses_catalog.sql`.
- `database/sql/001_users_rbac.sql` currently uses PostgreSQL syntax (`ON CONFLICT (id) DO NOTHING`, `CREATE INDEX IF NOT EXISTS ...`) which **fails on MySQL 8.0**, and seeds role `recruiter` while the frontend/backend use `employer` (must align on `student`, `employer`, `admin` — or clear mapping).
- `backend/` currently has no MySQL or MongoDB connection/migrations executed against real DB instances.

## Responsibilities
1. **MySQL 8.0 Relational Schema (`database/sql/001..005_*.sql`):**
   - Fix all DDL to strict MySQL 8.0 syntax (`INSERT IGNORE INTO`, valid index declarations, `utf8mb4` charset).
   - Tables: `roles`, `users` (`student`, `employer`, `admin`), `student_profiles` (faculty, level, onboarding path, CV metadata, dynamic CV JSON), `organization_profiles` (company details, accreditation/approval status), `sessions`, `opportunity_applications`, `course_enrollments` & `completion_verifications` (certificate URL / quiz / GitHub link).
2. **MongoDB NoSQL Collections (`huntyourtrack_catalog`):**
   - Collections: `courses`, `opportunities`, `ats_keywords`, `ingestion_logs`.
   - Indexes: text/keyword search index on `title`, `description`, `skills`, `provider`; filter indexes on `faculty`, `track`, `level`, `platform`; unique index on `enrollmentUrl` / `sourceId` for deduplication; TTL/deadline index on `opportunities.expiresAt`.
3. **Verification:** Run migrations/seed scripts against local Docker MySQL + MongoDB and verify all tables, foreign keys, collections, and indexes exist and are queryable.
