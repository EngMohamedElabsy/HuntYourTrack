-- 065_projects.sql
-- A saved plan is a project, and a project has a name.
--
-- Until this migration a plan was one row per account per track, so a student who started a second
-- plan on the same track wrote over the first: there was one key, and the key was the track. The
-- student asked for folders of projects inside My Roadmap (16 Dec voice note), which needs more
-- than one row per track and a name on each row.
--
-- The row id becomes the project's identity and travels to the page as `projectId`. The unique key
-- on (user_id, track) has to go for that to be possible; the index on (user_id, updated_at) is the
-- one the reads actually need - "the newest project for this track" and "every project I have".
--
-- The backfill names the rows that already exist from the name inside their payload (the
-- `folderName` the canvas has been writing since the chip row shipped), and falls back to the
-- track, which is what the chip row was already showing for a plan nobody had named. Nothing is
-- dropped and no payload is rewritten: the name is a column beside it, not a second copy of it.
--
-- GUARDED, the way 041_follow_label.sql is. A database whose ledger never recorded this file can
-- already hold one of these columns or one of these keys - a ledger keyed on the file name can do
-- exactly that - and MySQL 8 has no ADD COLUMN IF NOT EXISTS and no DROP INDEX IF EXISTS. Each
-- change is looked up in information_schema first and prepared only when it is missing, so a
-- second run is a no-op for every statement below rather than "Duplicate column name 'name'" or
-- "Can't DROP 'uq_user_roadmaps_user_track'".
-- ============================================================================

-- the name, and the day the plan was saved on purpose
SET @has_name := (SELECT COUNT(*) FROM information_schema.COLUMNS
                   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_roadmaps'
                     AND COLUMN_NAME = 'name');
SET @sql := IF(@has_name = 0,
  'ALTER TABLE user_roadmaps ADD COLUMN name VARCHAR(80) NOT NULL DEFAULT '''' AFTER track',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_saved_at := (SELECT COUNT(*) FROM information_schema.COLUMNS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_roadmaps'
                         AND COLUMN_NAME = 'saved_at');
SET @sql := IF(@has_saved_at = 0,
  'ALTER TABLE user_roadmaps ADD COLUMN saved_at DATETIME NULL DEFAULT NULL AFTER name',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- every row that already exists gets the name its payload carries, or its track
UPDATE user_roadmaps
   SET name = LEFT(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(payload, '$.folderName')), ''), track), 80),
       saved_at = created_at
 WHERE name = '';

-- The replacement index goes in FIRST, before the key it replaces is dropped.
--
-- fk_user_roadmaps_user (user_id -> accounts.id, declared in 007_user_roadmaps.sql) has no index of
-- its own: it borrows the only one whose leftmost column is user_id, which is
-- uq_user_roadmaps_user_track. MySQL refuses to drop an index a foreign key is standing on -
-- "Cannot drop index 'uq_user_roadmaps_user_track': needed in a foreign key constraint" - so the
-- drop used to fail on a from-scratch migrate, and the file after it was never applied. Adding
-- (user_id, updated_at) first gives the foreign key another index to stand on, and the drop then
-- goes through on a database that has the unique key and on one that does not.
SET @has_user_key := (SELECT COUNT(*) FROM information_schema.STATISTICS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_roadmaps'
                         AND INDEX_NAME = 'idx_user_roadmaps_user_updated');
SET @sql := IF(@has_user_key = 0,
  'ALTER TABLE user_roadmaps ADD KEY idx_user_roadmaps_user_updated (user_id, updated_at)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- one plan per track is no longer a rule: the key that enforced it is dropped, and the read that
-- replaced it is served by the index added above
SET @has_track_key := (SELECT COUNT(*) FROM information_schema.STATISTICS
                        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_roadmaps'
                          AND INDEX_NAME = 'uq_user_roadmaps_user_track');
SET @sql := IF(@has_track_key > 0,
  'ALTER TABLE user_roadmaps DROP INDEX uq_user_roadmaps_user_track',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
