-- 058_account_media.sql
-- An image an account uploads is stored once, as bytes, and the row keeps a URL.
--
-- WHY. `accounts.avatar_url` holds a base64 data URL, so every response that carries a user row
-- carries the whole picture: /auth/me, every /people result, every row of the admin list. Measured
-- on this build, one 140 KB photo took GET /auth/me from 591 bytes to 191,759 bytes (144,519
-- gzipped, because a photograph does not compress). The account photo is drawn by an <img> tag,
-- which cannot send an Authorization header, so the bytes are served from a public URL with an
-- unguessable id - the same shape the profile share links already use.
--
-- WHAT STAYS THE SAME. The write path keeps its cap (backend/routes/auth.api.routes.js,
-- checkAvatar): a data URL over 200,000 characters is refused with a sentence, and the request body
-- itself is bounded at 1 MB by express.json. This table only changes where the bytes live, not how
-- large they may be.
--
-- ROWS THAT ALREADY HOLD A DATA URL keep working untouched: a data URL is a valid src, and the
-- account is converted the next time it saves a photo.

CREATE TABLE IF NOT EXISTS account_media (
  id         CHAR(22)     NOT NULL,
  account_id BIGINT UNSIGNED NULL,
  kind       VARCHAR(20)  NOT NULL,
  mime       VARCHAR(100) NOT NULL,
  byte_size  INT UNSIGNED NOT NULL,
  bytes      MEDIUMBLOB   NOT NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_account_media_owner (account_id, kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
