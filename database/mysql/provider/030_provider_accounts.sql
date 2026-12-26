-- 030_provider_accounts.sql
-- A fourth role: the account a provider signs in with.
--
-- APPLIED BY THE RUNNER. This header used to read "WRITTEN, NOT RUN. No database has executed
-- this file", and the migration runner executed it anyway: it applies every file in
-- database/mysql/core once, in name order, and has no skip list. The claim was false, and a false
-- header on a file that runs is how 031 came to be needed - 030 re-created app_users without the
-- status column 025 had put on it.
--
-- What it changes and why:
--
--   1. accounts.role gains 'provider'. Without it a provider seat cannot exist at all: the
--      column is an ENUM and MySQL refuses an unknown value.
--
--   2. accounts.provider_slug binds the account to one provider in the directory. It is the
--      slug frontend/data/providers.json carries ('coursera'), not a display name, because the
--      page address, the course mapping and the guard all speak in slugs. The index is not
--      unique on purpose: two people at one provider may each hold a seat, and both then read
--      the same provider's rows.
--
--   3. The `app_users` view has to carry the new column, or every session reads a provider
--      account with no provider and the guard refuses the account its own page.
--
--   4. The legacy `users` view maps role with CASE admin 3, employer 2, ELSE 1, so a provider
--      would silently read as a STUDENT through it - an account with a provider's seat and a
--      student's permissions in every endpoint that still uses the legacy view. Those endpoints
--      have no provider role to give it, so the row is left out of the view instead of being
--      handed a role it does not have.
--
--   5. messages.sender_role is an ENUM without 'provider'. A provider cannot write today (the
--      account is read-only), so this is the one change nothing currently needs - it is here so
--      the day a provider posts, the insert fails on a permission rule rather than on a column.

ALTER TABLE accounts
  MODIFY COLUMN role ENUM('student','employer','admin','provider') NOT NULL DEFAULT 'student',
  ADD COLUMN provider_slug VARCHAR(150) NULL AFTER country,
  ADD KEY ix_accounts_provider (provider_slug);

CREATE OR REPLACE VIEW app_users AS
SELECT id, uuid, username, email, password_hash, full_name, role, faculty, department,
       avatar_url, bio, country, provider_slug, email_verified, created_at, updated_at, last_login_at
  FROM accounts;

CREATE OR REPLACE VIEW users AS
SELECT legacy_id AS id,
       email,
       password_hash,
       full_name,
       CASE role WHEN 'admin' THEN 3 WHEN 'employer' THEN 2 ELSE 1 END AS role_id,
       faculty,
       department,
       email_verified AS is_verified,
       created_at,
       updated_at
  FROM accounts
 WHERE legacy_id IS NOT NULL
   AND role <> 'provider';

ALTER TABLE messages
  MODIFY COLUMN sender_role ENUM('student','employer','admin','provider','system') NOT NULL DEFAULT 'student';
