-- 071_roadmap_folders.sql
-- A folder is a label on a roadmap, not a table of its own.
--
-- He asked for folders inside the roadmap that hold several roadmaps, with the files that stand
-- alone outside them (voice notes of 16 Dec and 2:07). The cheapest thing that answers that is one
-- column: a folder exists by receiving a roadmap, renaming it is one UPDATE across its rows, and
-- deleting it is "set folder = '' for these rows", so there is no orphan row and no cascade to get
-- wrong. Ordered folders and empty folders are more than he described, and they would need a table;
-- that is the change to make if he ever asks for a folder he can see before it holds anything.
--
-- GUARDED, the way 065_projects.sql is. A database whose ledger never recorded this file can
-- already hold the column, and MySQL 8 has no ADD COLUMN IF NOT EXISTS, so the change is looked up
-- in information_schema first and prepared only when it is missing. A second run is a no-op.
-- ============================================================================

SET @has_folder := (SELECT COUNT(*) FROM information_schema.COLUMNS
                     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_roadmaps'
                       AND COLUMN_NAME = 'folder');
SET @sql := IF(@has_folder = 0,
  'ALTER TABLE user_roadmaps ADD COLUMN folder VARCHAR(80) NOT NULL DEFAULT '''' AFTER name',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
