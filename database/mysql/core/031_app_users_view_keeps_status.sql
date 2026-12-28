-- 031_app_users_view_keeps_status.sql
-- The app_users view lost the `status` column, and every reader that asks it for one fails.
--
--   025_account_status.sql  ALTERs accounts to add status, then re-creates app_users to carry it.
--   030_provider_accounts.sql  re-creates the same view to add provider_slug, and leaves status
--                              out of the projection.
--
-- Nothing drops the column, so on a database built from these files in order the view simply stops
-- having it, and a query that selects u.status through app_users answers
--
--   ER_BAD_FIELD_ERROR (1054): Unknown column 'u.status' in 'field list'
--
-- That is the failure the Data Path job hit on GET /api/v1/threads. It is not the thread query's
-- own defect: the admin console's user management and the "is any administrator still active"
-- guard (backend/routes/admin.api.routes.js) read status through the same view and would fail the
-- same way on any database that has run 030. The readers added for removed accounts were re-cut to
-- join `accounts`, which is where 025 puts the column and which no later file redefines; this file
-- repairs the view so the older readers keep working too.
--
-- It has to be a new file rather than an edit to 030: the runner applies every file once, in
-- filename order, and records it in schema_migrations, so an edited 030 never runs again. 030 runs
-- before this one, so provider_slug exists here by the time this executes.

CREATE OR REPLACE VIEW app_users AS
SELECT id, uuid, username, email, password_hash, full_name, role, faculty, department,
       avatar_url, bio, country, provider_slug, email_verified, status, created_at, updated_at, last_login_at
  FROM accounts;
