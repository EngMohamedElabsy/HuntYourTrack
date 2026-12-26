-- 041_opportunity_visibility.sql
-- The same visibility state courses already have, for the other two catalogue tables.
--
-- WHY. A course can be taken out of the catalogue from the console
-- (PATCH /admin/courses/:id/visibility) and put back, and every public list filters on the column.
-- A job and an internship could not be retired at all: those two tables offered Open only. This
-- gives them the same column, the same values and the same default, so one rule - a row is shown
-- unless it is hidden - covers all three tables.
--
-- A STATE, NOT A DELETE. The row keeps its id, its saves and its applications: an application that
-- already points at a hidden posting still resolves, and only the lists stop showing it. Showing it
-- again is the same press in the other direction.

-- GUARDED. A database whose table already carries the column - one whose ledger never recorded this
-- file, which is what a ledger keyed on the file name can do - must not die on "Duplicate column
-- name 'visibility'". MySQL 8 has no ADD COLUMN IF NOT EXISTS, so the column is looked up first and
-- the ALTER is prepared only when it is missing. A second run is a no-op.
SET @has_jobs_visibility := (SELECT COUNT(*) FROM information_schema.COLUMNS
                              WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs'
                                AND COLUMN_NAME = 'visibility');
SET @sql := IF(@has_jobs_visibility = 0,
  "ALTER TABLE jobs ADD COLUMN visibility ENUM('visible','hidden','removed') NOT NULL DEFAULT 'visible' AFTER stale, ADD KEY ix_jobs_visibility (visibility)",
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_internships_visibility := (SELECT COUNT(*) FROM information_schema.COLUMNS
                                     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'internships'
                                       AND COLUMN_NAME = 'visibility');
SET @sql := IF(@has_internships_visibility = 0,
  "ALTER TABLE internships ADD COLUMN visibility ENUM('visible','hidden','removed') NOT NULL DEFAULT 'visible' AFTER stale, ADD KEY ix_internships_visibility (visibility)",
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
