-- 025_account_status.sql
-- An account can be suspended or removed, and the access panel in the admin console needs the
-- server to hold that decision. The panel used to paint a SUSPENDED badge from browser storage
-- while the account went on signing in and answering 200 with a token.
--
-- app_users is a view over accounts (016_accounts.sql), so the column goes on the table and the
-- view is redefined to carry it. Both steps are additive: every existing row becomes 'active',
-- which is what it already was, and an insert that does not name the column gets the default.

ALTER TABLE accounts
  ADD COLUMN status ENUM('active','suspended','deleted') NOT NULL DEFAULT 'active' AFTER email_verified;

CREATE OR REPLACE VIEW app_users AS
SELECT id, uuid, username, email, password_hash, full_name, role, faculty, department,
       avatar_url, bio, country, email_verified, status, created_at, updated_at, last_login_at
  FROM accounts;

-- Sign-in reads this column, and so does the "is any administrator still active" check that
-- stops the console being locked out of itself.
ALTER TABLE accounts
  ADD KEY ix_accounts_status (status);
