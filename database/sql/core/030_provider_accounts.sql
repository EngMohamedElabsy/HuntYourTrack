-- 030 · provider accounts
--
-- A provider is a university or a company that owns courses in the catalog, and the product has
-- had no way for one to sign in: `role` is an ENUM of three, and nothing on an account says which
-- provider it belongs to. This migration is the schema half of that. It is written to be read and
-- run in one piece, and it has NOT been run against any database: no MySQL was reachable when it
-- was written, and a migration nobody executed is not evidence that it works. Run it, then
-- re-read `app_users` and `users` before trusting either view.
--
-- What it does:
--   1. the fourth role, on the accounts table and on the messages that carry a sender role
--   2. the link from an account to the provider it speaks for
--   3. both compatibility views, which select their columns by name and would otherwise hide the
--      new column, and the legacy `users` view, which maps every role it does not know to
--      role_id 1 - a provider reading as a student is the one failure this must not allow
--   4. the roles row the legacy view points at
--
-- What it does not do: create any account. A provider account is provisioned (seed or admin), never
-- self-registered, so the seed lives in backend/seed/seed.js where a password can be hashed.

-- 1. the fourth role
ALTER TABLE accounts
  MODIFY COLUMN role ENUM('student','employer','admin','provider') NOT NULL DEFAULT 'student';

-- 2. the link to the registry. providers.slug is UNIQUE (001_schema.sql:77), so the FK holds an
--    account to a provider that exists, and deleting a provider leaves the account in place with
--    no page rather than deleting a person's login.
ALTER TABLE accounts
  ADD COLUMN provider_slug VARCHAR(160) NULL AFTER role,
  ADD KEY ix_accounts_provider_slug (provider_slug),
  ADD CONSTRAINT fk_accounts_provider FOREIGN KEY (provider_slug)
      REFERENCES providers (slug) ON UPDATE CASCADE ON DELETE SET NULL;

--    Only a provider seat carries one. Enforced by the database rather than by every caller: an
--    employer or student row with a provider_slug is a bug that would let it read a provider page.
ALTER TABLE accounts
  ADD CONSTRAINT ck_accounts_provider_slug
      CHECK ((role = 'provider' AND provider_slug IS NOT NULL) OR (role <> 'provider' AND provider_slug IS NULL));

-- 3. a provider can send messages like any other account
ALTER TABLE messages
  MODIFY COLUMN sender_role ENUM('student','employer','admin','system','provider') NOT NULL DEFAULT 'student';

-- 4. the roles row the legacy view points at
INSERT IGNORE INTO roles (id, code, description)
VALUES (4, 'provider', 'A university or company that owns courses in the catalog');

-- 5. the API's compatibility view: same rows, same ids, plus the new column. Without this the API's
--    `SELECT * FROM app_users` cannot see provider_slug and every provider account reads as one
--    with no page.
CREATE OR REPLACE VIEW app_users AS
SELECT id, uuid, username, email, password_hash, full_name, role, provider_slug, faculty,
       department, avatar_url, bio, country, email_verified, created_at, updated_at, last_login_at
  FROM accounts;

-- 6. the legacy view: provider maps to 4, not to the ELSE 1 a student gets
CREATE OR REPLACE VIEW users AS
SELECT legacy_id AS id,
       email,
       password_hash,
       full_name,
       CASE role WHEN 'admin' THEN 3 WHEN 'employer' THEN 2 WHEN 'provider' THEN 4 ELSE 1 END AS role_id,
       faculty,
       department,
       email_verified AS is_verified,
       created_at,
       updated_at
  FROM accounts
 WHERE legacy_id IS NOT NULL;
