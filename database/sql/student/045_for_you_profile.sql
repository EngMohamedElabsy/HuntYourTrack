-- 045_for_you_profile.sql
-- The For you profile belongs to the account, not to one browser.
--
-- WHY. It lived in localStorage under hyt.profile.<id>, so a student who set a target role and a
-- few skills on one machine opened For you on another and found the section with all its controls
-- and no cards, which reads as a card being taken away. The browser copy stays as the cache for
-- the signed-out demo, where nothing is uploaded; the account's row is the record, and the panel
-- says which one answered.
--
-- WHAT IS STORED. The profile fields and the skills the CV check found. The CV's text and its file
-- name never are: the page promises in words that a CV is read in the browser and nothing of it is
-- uploaded, and the route does not read those keys, so a caller cannot store them by sending them.

-- GUARDED. A database whose student_profiles already carries the column - one whose ledger never
-- recorded this file - must not die on "Duplicate column name". MySQL 8 has no ADD COLUMN IF NOT
-- EXISTS, so the column is looked up first and the ALTER is prepared only when it is missing.
SET @has_for_you := (SELECT COUNT(*) FROM information_schema.COLUMNS
                      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_profiles'
                        AND COLUMN_NAME = 'for_you_json');
SET @sql := IF(@has_for_you = 0,
  'ALTER TABLE student_profiles ADD COLUMN for_you_json JSON NULL AFTER cv_data_json',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
