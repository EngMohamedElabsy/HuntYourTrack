-- A password reset is a single-use token with an expiry, held apart from the account.
--
-- The token itself is never stored: the row keeps a SHA-256 of it, the same way app_sessions
-- keeps a hash of the bearer token. A reset that has been used keeps its used_at so a second
-- attempt with the same link is refused rather than silently working again.
CREATE TABLE IF NOT EXISTS app_password_resets (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  token_hash CHAR(64) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  ip VARCHAR(64) NULL,
  UNIQUE KEY uniq_reset_token (token_hash),
  KEY idx_reset_user (user_id, used_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
