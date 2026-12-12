-- ============================================================================
-- HuntYourTrack Modular SQL Schema: 006_profile_publications.sql
-- Module: a published profile - the row a company can read with no account.
--
-- One row per account that chose to publish. The row is the snapshot the share link carries,
-- normalised by the same codec the page uses (frontend/js/profile-share.js), so a published
-- profile cannot contain more than the student approved: it is the object they copied and sent.
-- A student who never published has no row here, and deleting the row is what unpublishing means.
-- ============================================================================

CREATE TABLE IF NOT EXISTS profile_publications (
  user_id VARCHAR(64) NOT NULL PRIMARY KEY,
  snapshot_json JSON NOT NULL,
  published_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_publications_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
