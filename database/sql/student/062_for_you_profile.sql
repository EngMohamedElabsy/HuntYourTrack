-- 062_for_you_profile.sql
-- The For you profile, on the account instead of only in the browser.
--
-- WHY. frontend/js/for-you.js keeps the profile - target role, skills, country, city and the
-- remote preference - under hyt.profile.<account id> in localStorage, and nothing copies it to the
-- account. The matcher therefore runs on state the server cannot see: no recommendation can be
-- reproduced or audited, the same student gets different picks on a second device, and the CV
-- check's own skills (student_profiles.detected_skills_json) can disagree with the browser's list
-- with nothing in the product saying why.
--
-- WHAT THIS IS. Six nullable columns beside the profile the table already carries
-- (career_track, career_track_source, detected_skills_json, from 002 and 059). Nullable on purpose:
-- a database that already holds rows gets NULLs, which mean "this account has not saved a server
-- profile yet", and the page keeps reading its browser copy for exactly those accounts. Nothing
-- that exists is dropped, renamed or retyped, so the migration is safe on live rows and there is no
-- server-side profile data to move.
--
-- The vocabulary is the one the matcher already uses (for_you_target_role is the free text the
-- student typed, for_you_skills_json the same list of strings readProfile() returns, and
-- for_you_remote_ok the remoteOk flag), so the record can be replayed through the same code that
-- produced the recommendation. level and languages stay in the browser: they are view filters on a
-- match, not the profile this issue is about.

-- Guarded per column the way 041_follow_label.sql does it: a database that already holds one of
-- these runs the whole file as a no-op instead of failing on a duplicate column.
SET @has_for_you_target_role := (SELECT COUNT(*) FROM information_schema.COLUMNS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_profiles'
                         AND COLUMN_NAME = 'for_you_target_role');
SET @sql := IF(@has_for_you_target_role = 0,
  'ALTER TABLE student_profiles ADD COLUMN for_you_target_role VARCHAR(120) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_for_you_skills_json := (SELECT COUNT(*) FROM information_schema.COLUMNS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_profiles'
                         AND COLUMN_NAME = 'for_you_skills_json');
SET @sql := IF(@has_for_you_skills_json = 0,
  'ALTER TABLE student_profiles ADD COLUMN for_you_skills_json JSON NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_for_you_country := (SELECT COUNT(*) FROM information_schema.COLUMNS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_profiles'
                         AND COLUMN_NAME = 'for_you_country');
SET @sql := IF(@has_for_you_country = 0,
  'ALTER TABLE student_profiles ADD COLUMN for_you_country VARCHAR(80) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_for_you_city := (SELECT COUNT(*) FROM information_schema.COLUMNS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_profiles'
                         AND COLUMN_NAME = 'for_you_city');
SET @sql := IF(@has_for_you_city = 0,
  'ALTER TABLE student_profiles ADD COLUMN for_you_city VARCHAR(80) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_for_you_remote_ok := (SELECT COUNT(*) FROM information_schema.COLUMNS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_profiles'
                         AND COLUMN_NAME = 'for_you_remote_ok');
SET @sql := IF(@has_for_you_remote_ok = 0,
  'ALTER TABLE student_profiles ADD COLUMN for_you_remote_ok TINYINT(1) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_for_you_updated_at := (SELECT COUNT(*) FROM information_schema.COLUMNS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_profiles'
                         AND COLUMN_NAME = 'for_you_updated_at');
SET @sql := IF(@has_for_you_updated_at = 0,
  'ALTER TABLE student_profiles ADD COLUMN for_you_updated_at DATETIME NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

