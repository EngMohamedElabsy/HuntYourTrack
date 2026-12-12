-- 038_profile_publications.sql
-- The short profile link: the row a company can open with no account.
--
-- One row per account that made a link. `id` is the link - 22 random characters, never the account
-- id - so a link cannot be guessed from a name and cannot be used to learn an account id. `payload`
-- is the exact string the page would have put in a fragment link, built by the same codec
-- (frontend/js/profile-share.js), so a published profile cannot contain more than the student
-- approved: it is the object they made and sent.
--
-- Why this is a core migration and not a numbered file: numbered files run before core, so a
-- numbered table that referenced `users` kept a foreign key on a table 016 renames to
-- users_legacy and then drops - and that key is what stops the drop. 016 already carries that
-- conversion for every numbered table that hangs off an account: it drops the old key and points a
-- new account_id at `accounts`. A table created after 016 can simply reference `accounts` from the
-- start, which is what 032 does and what this does. Running after 016 also means the file is safe
-- on an install that migrated long ago, where `users` is a view and no key can point at it.
--
-- Revoking sets revoked_at and leaves the row, so a switched-off id is never handed to another
-- student. The route reads `revoked_at IS NULL`, which is why a switched-off link and a link that
-- never existed answer with the same 404 and the same sentence.
-- ============================================================================

CREATE TABLE IF NOT EXISTS profile_publications (
  id CHAR(22) NOT NULL PRIMARY KEY,
  account_id BIGINT UNSIGNED NOT NULL,
  payload MEDIUMTEXT NOT NULL,
  published_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TIMESTAMP NULL DEFAULT NULL,
  UNIQUE KEY uq_publication_account (account_id),
  CONSTRAINT fk_publications_account FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
