-- 045_achievement_dates_and_hours.sql
-- When the training ran, and how long it took.
--
-- `finished` has always been a month (CHAR(7)), because the certificate a student holds prints a
-- month. What a student actually knows is a date, and often a start and an end as well: a course
-- that ran over ten weeks has three dates and an amount of time spent. None of that had anywhere
-- to go, so the form asked for a month and threw the rest away.
--
-- Four nullable columns, no defaults. A row that predates this keeps NULL in all four and reads
-- exactly as it did: a month and nothing more. Nothing here is derived from the catalogue's own
-- duration sentence, which is prose ("About 7.5 hours (about 2 weeks at 4 hours a week)") and is
-- not a number this table should hold on the student's behalf.
--
-- `completed_on` is the day the training finished. `finished` stays as it is, so the month the
-- certificate prints is still there for every surface that reads it.
-- ============================================================================


-- the day the training finished
SET @has_completed_on := (SELECT COUNT(*) FROM information_schema.COLUMNS
                      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_achievements'
                        AND COLUMN_NAME = 'completed_on');
SET @sql := IF(@has_completed_on = 0,
  'ALTER TABLE student_achievements ADD COLUMN completed_on DATE NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- the day it started
SET @has_started_on := (SELECT COUNT(*) FROM information_schema.COLUMNS
                      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_achievements'
                        AND COLUMN_NAME = 'started_on');
SET @sql := IF(@has_started_on = 0,
  'ALTER TABLE student_achievements ADD COLUMN started_on DATE NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- the day it ended
SET @has_ended_on := (SELECT COUNT(*) FROM information_schema.COLUMNS
                      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_achievements'
                        AND COLUMN_NAME = 'ended_on');
SET @sql := IF(@has_ended_on = 0,
  'ALTER TABLE student_achievements ADD COLUMN ended_on DATE NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- how long it took
SET @has_hours := (SELECT COUNT(*) FROM information_schema.COLUMNS
                      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_achievements'
                        AND COLUMN_NAME = 'hours');
SET @sql := IF(@has_hours = 0,
  'ALTER TABLE student_achievements ADD COLUMN hours DECIMAL(6,1) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
