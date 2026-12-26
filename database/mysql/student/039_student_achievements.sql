-- 039_student_achievements.sql
-- Achievements and certificates, on the account.
--
-- Until this table existed a certificate lived in one browser's localStorage under a key
-- nothing else could read: the CV check, the shared profile and the roadmap could not see it,
-- and deleting the account could not delete it. The row carries the evidence the student
-- submitted (a kept file or a link) and never a verdict: whether a line is proven is decided
-- from what is here, not stored as an opinion.
--
-- Why this is a core migration and not a numbered file: backend/db/migrate.js applies every
-- database/mysql/*.sql before database/mysql/core/*, and 016_accounts.sql renames app_users to
-- accounts, moves the legacy users rows in, then renames users to users_legacy and drops it.
-- A numbered table that references `users` therefore keeps a foreign key on the table 016
-- drops, and that key is what stops the drop: a from-scratch migrate cannot finish. 016
-- carries the conversion for every numbered table that hangs off an account, dropping the old
-- key and pointing a new account_id at `accounts`; a table created after 016 does not need
-- converting, because it can reference `accounts` from the start. That is what 032 and 038 do
-- and what this does. Running after 016 also means the file is safe on an install that
-- migrated long ago, where `users` is a view and no key can point at it.
-- ============================================================================

CREATE TABLE IF NOT EXISTS student_achievements (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  account_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(120) NOT NULL,
  issuer VARCHAR(80) NULL,
  finished CHAR(7) NULL,
  evidence_type VARCHAR(10) NOT NULL DEFAULT 'none',
  evidence_url VARCHAR(512) NULL,
  file_name VARCHAR(140) NULL,
  file_type VARCHAR(80) NULL,
  file_size INT NULL,
  file_data MEDIUMTEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ach_account (account_id),
  INDEX idx_ach_account_created (account_id, created_at),
  CONSTRAINT fk_ach_account FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
