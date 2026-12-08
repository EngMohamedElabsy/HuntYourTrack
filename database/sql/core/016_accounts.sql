-- 016_accounts.sql
-- One table for every account, instead of the two the project grew.
--
-- Before this migration an account could live in `users` (the original modular
-- schema: VARCHAR id, full_name, role_id -> roles) or in `app_users` (the API:
-- BIGINT id, uuid, role enum). Both were live: /api/v1/auth/register wrote
-- `users` and /api/v1/auth/login read it, while /auth/register and /auth/login
-- used `app_users`. An account created on one endpoint could not sign in on the
-- other, and nothing carried a username.
--
-- After it there is one table, `accounts`, keyed by username and email and
-- carrying the person's name. Everything that hung off either identity table
-- points at it, and `users` / `app_users` are read views over it so the code
-- that reads them keeps working unchanged.
--
-- What happens to a row with no username: nothing is dropped. The email's local
-- part, lowercased and stripped to [a-z0-9._-], becomes the username; if that is
-- empty the username is 'user'. If the result is already taken the row keeps its
-- own id appended ('mohamed-42'), and a row migrated out of the old `users` table
-- keeps its email's local part plus six characters of the id it had there,
-- because that table never held a username to carry over. Accounts created after
-- this migration get their username from lib/accounts.js at the insert, and the
-- column is NOT NULL, so a path that forgets it fails at the insert instead of
-- writing an account nobody can name.

RENAME TABLE app_users TO accounts;

ALTER TABLE accounts
  ADD COLUMN username  VARCHAR(64) NULL AFTER uuid,
  ADD COLUMN legacy_id VARCHAR(64) NULL AFTER last_login_at,
  ADD COLUMN origin    ENUM('api','legacy') NOT NULL DEFAULT 'api';

-- Existing API accounts: the email's local part, with the row id appended only
-- where two accounts would otherwise share a username.
UPDATE accounts a
  JOIN (
    SELECT id, base, ROW_NUMBER() OVER (PARTITION BY base ORDER BY id) AS rn
      FROM (
        SELECT id,
               COALESCE(NULLIF(LOWER(REGEXP_REPLACE(SUBSTRING_INDEX(email, '@', 1), '[^a-z0-9._-]', '')), ''), 'user') AS base
          FROM accounts
      ) AS parts
  ) AS named ON named.id = a.id
   SET a.username = IF(named.rn = 1, named.base, CONCAT(named.base, '-', a.id));

-- Accounts that only ever existed in the legacy `users` table. Their old id
-- becomes legacy_id so the legacy endpoints keep resolving them.
INSERT INTO accounts
  (uuid, username, email, password_hash, full_name, role, faculty, department,
   email_verified, created_at, updated_at, legacy_id, origin)
SELECT COALESCE(NULLIF(TRIM(u.id), ''), UUID()),
       CONCAT(
         COALESCE(NULLIF(LOWER(REGEXP_REPLACE(SUBSTRING_INDEX(u.email, '@', 1), '[^a-z0-9._-]', '')), ''), 'user'),
         '-', LEFT(REPLACE(u.id, '-', ''), 6)
       ),
       u.email, u.password_hash, u.full_name,
       CASE r.code WHEN 'admin' THEN 'admin' WHEN 'employer' THEN 'employer' ELSE 'student' END,
       u.faculty, u.department, u.is_verified, u.created_at, u.updated_at, u.id, 'legacy'
  FROM users u
  LEFT JOIN roles r ON r.id = u.role_id
 WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.email = u.email COLLATE utf8mb4_unicode_ci);

ALTER TABLE accounts
  MODIFY username VARCHAR(64) NOT NULL,
  ADD UNIQUE KEY uq_accounts_username (username),
  ADD UNIQUE KEY uq_accounts_legacy (legacy_id);

-- The API keeps reading and writing app_users exactly as before; it is the same
-- rows, same ids, under the old name.
CREATE VIEW app_users AS
SELECT id, uuid, username, email, password_hash, full_name, role, faculty, department,
       avatar_url, bio, country, email_verified, created_at, updated_at, last_login_at
  FROM accounts;

-- The legacy stack keeps reading `users` the same way: its old VARCHAR id comes
-- back as id, and role_id is derived from the role the account holds.
RENAME TABLE users TO users_legacy;

ALTER TABLE student_profiles
  DROP FOREIGN KEY fk_profiles_user,
  ADD COLUMN account_id BIGINT UNSIGNED NULL AFTER user_id,
  ADD KEY ix_student_profiles_account (account_id),
  ADD CONSTRAINT fk_profiles_account FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE;

ALTER TABLE opportunity_applications
  DROP FOREIGN KEY fk_apps_user,
  ADD COLUMN account_id BIGINT UNSIGNED NULL AFTER user_id,
  ADD KEY ix_apps_account (account_id),
  ADD CONSTRAINT fk_apps_account FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE;

ALTER TABLE sessions
  DROP FOREIGN KEY fk_sessions_user,
  ADD COLUMN account_id BIGINT UNSIGNED NULL AFTER user_id,
  ADD KEY ix_sessions_account (account_id),
  ADD CONSTRAINT fk_sessions_account FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE;

ALTER TABLE student_course_enrollments
  DROP FOREIGN KEY fk_enroll_user,
  ADD COLUMN account_id BIGINT UNSIGNED NULL AFTER user_id,
  ADD KEY ix_enroll_account (account_id),
  ADD CONSTRAINT fk_enroll_account FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE;

ALTER TABLE completion_verifications
  DROP FOREIGN KEY fk_verif_user,
  ADD COLUMN account_id BIGINT UNSIGNED NULL AFTER user_id,
  ADD KEY ix_verif_account (account_id),
  ADD CONSTRAINT fk_verif_account FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE;

-- Existing rows: the legacy id they carry is the old `users` id.
UPDATE student_profiles t JOIN accounts a ON a.legacy_id = t.user_id COLLATE utf8mb4_unicode_ci SET t.account_id = a.id;
UPDATE opportunity_applications t JOIN accounts a ON a.legacy_id = t.user_id COLLATE utf8mb4_unicode_ci SET t.account_id = a.id;
UPDATE sessions t JOIN accounts a ON a.legacy_id = t.user_id COLLATE utf8mb4_unicode_ci SET t.account_id = a.id;
UPDATE student_course_enrollments t JOIN accounts a ON a.legacy_id = t.user_id COLLATE utf8mb4_unicode_ci SET t.account_id = a.id;
UPDATE completion_verifications t JOIN accounts a ON a.legacy_id = t.user_id COLLATE utf8mb4_unicode_ci SET t.account_id = a.id;

DROP TABLE users_legacy;

CREATE VIEW users AS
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
 WHERE legacy_id IS NOT NULL;
