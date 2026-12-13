-- 032_admin_hierarchy.sql
-- An administrator can head other administrators, and the console has to know who heads whom.
--
-- Until this file every administrator was a peer: admin_scopes recorded WHICH permissions an
-- account held and granted_by recorded who granted them, and nothing recorded that one
-- administrator answers to another. A platform run by one head admin and four sub-admins could not
-- be described to the product at all, so "delete this account" had no way to ask whether the
-- account was the only person who could still administer the platform.
--
--   admin_head_id NULL      the account heads nobody: a root administrator
--   admin_head_id = <id>    the account is a sub-admin under that administrator
--
-- One level is all the console creates, but the column is a plain parent pointer and the guards in
-- backend/lib/admin-hierarchy.js walk it as a tree, so a sub-admin that provisions another admin
-- is described correctly too.
--
-- ON DELETE SET NULL, deliberately, and it is the second half of the safety story. The API refuses
-- to delete an administrator that still heads somebody, so this only fires on a delete that went
-- around the API - a hand-written statement, a restore, a migration. When it does, the sub-admin
-- becomes a root instead of being deleted along with its head: the platform keeps an administrator
-- rather than losing one, which is the failure this whole file exists to prevent. CASCADE here
-- would delete people because their manager's row was removed.
--
-- The view is re-created carrying EVERY column, not only the new one. 030_provider_accounts.sql
-- re-created app_users without the status column 025 had added, and every reader that asked the
-- view for a status failed with ER_BAD_FIELD_ERROR (1054) - the lesson 031 exists to record. Any
-- later file that redefines this view has to carry the whole projection, this column included.

ALTER TABLE accounts
  ADD COLUMN admin_head_id BIGINT UNSIGNED NULL AFTER provider_slug,
  ADD KEY ix_accounts_admin_head (admin_head_id),
  ADD CONSTRAINT fk_accounts_admin_head FOREIGN KEY (admin_head_id) REFERENCES accounts (id) ON DELETE SET NULL;

CREATE OR REPLACE VIEW app_users AS
SELECT id, uuid, username, email, password_hash, full_name, role, faculty, department,
       avatar_url, bio, country, provider_slug, admin_head_id, email_verified, status,
       created_at, updated_at, last_login_at
  FROM accounts;

-- The console lists the team by head, and the guard counts a head's sub-admins before every
-- delete, so the column is read on every account list. The index above covers both.
