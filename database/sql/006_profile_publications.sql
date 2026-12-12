-- ============================================================================
-- HuntYourTrack Modular SQL Schema: 006_profile_publications.sql
-- Module: the short profile link - the row a company can open with no account.
--
-- One row per account that made a link. `id` is the link: 22 random characters, never the account
-- id, so a link cannot be guessed from a name and cannot be used to learn an account id. `payload`
-- is the exact string the page would have put in a fragment link, built by the same codec
-- (frontend/js/profile-share.js), so a published profile cannot contain more than the student
-- approved: it is the object they made and sent.
--
-- Revoking sets revoked_at and leaves the row, so the id is never handed to another student. The
-- route reads `revoked_at IS NULL`, which is why a switched-off link and a link that never existed
-- answer the same way.
-- ============================================================================

CREATE TABLE IF NOT EXISTS profile_publications (
  id CHAR(22) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  payload MEDIUMTEXT NOT NULL,
  published_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TIMESTAMP NULL DEFAULT NULL,
  UNIQUE KEY uq_publication_account (user_id),
  CONSTRAINT fk_publications_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
