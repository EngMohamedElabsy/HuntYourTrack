-- 068_for_you_renders.sql
-- The profile that produced a rendered For you list, kept with the list.
--
-- WHY. 062_for_you_profile.sql put the profile on the account, which made it readable; it did not
-- make a recommendation reproducible. The list a student sees is ranked in the browser
-- (frontend/js/for-you.js, scoreList), and nothing wrote down which profile produced which list, so
-- a list could not be replayed and a changed profile could not be told apart from a changed
-- catalogue.
--
-- WHAT THIS IS. One row per rendered list: the tab it was drawn for, the profile as it was at that
-- moment (profile_json), a fingerprint of that profile (profile_fingerprint), and the items in the
-- order they were drawn (items_json). Replaying a row means reading the profile back and running
-- the same matcher over it; the fingerprint is what makes "same profile in, same list out" a
-- property that can be checked rather than asserted, and what makes a list rendered under a
-- different profile detectably different instead of silently re-ranked.
--
-- profile_json is stored rather than referenced: the account's profile changes, and a render has to
-- keep the profile it was made under or it stops being a record of anything.
--
-- Nothing existing is altered, so this is safe on a live database.
-- ============================================================================

CREATE TABLE IF NOT EXISTS for_you_renders (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  account_id BIGINT UNSIGNED NOT NULL,
  tab VARCHAR(24) NOT NULL,
  profile_json JSON NOT NULL,
  profile_fingerprint CHAR(64) NOT NULL,
  items_json JSON NOT NULL,
  item_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_for_you_renders_account (account_id, created_at),
  INDEX idx_for_you_renders_fingerprint (account_id, profile_fingerprint),
  CONSTRAINT fk_for_you_renders_account FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
