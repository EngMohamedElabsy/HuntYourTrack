-- 068: the posting's own picture.
--
-- The harvest reads the employer's mark off the posting's own page and stamps it onto the row: what
-- kind of picture it is, its pixels, the page it was read from, and the url. Those facts belong to
-- the database, because frontend/data is the database's output and a file written past the database
-- is a second source of truth - the data path check caught exactly that on 21 December, when the
-- shipped jobs document carried image and thumbnail on every row and the table could not.
--
-- Additive and nullable, no backfill: a posting whose page publishes no picture keeps NULL in both
-- columns, and no existing row is rewritten.
--
-- GUARDED, the way 055_accounts_full_name_ar.sql does it: MySQL 8 has no ADD COLUMN IF NOT EXISTS,
-- so each column is looked up in information_schema and its ALTER is prepared only when it is
-- missing. A second run is a no-op rather than a "Duplicate column name" that would stop the seed.
--
-- The picture is stored as text, not as MySQL's JSON type, because that type does not keep the key
-- order it is given: it normalises an object's keys, and the export then writes a row whose keys are
-- in a different order from the one the file had - which the data path check reads as drift on every
-- row. Text keeps the bytes as written, and the export parses them back exactly.

SET @has_jobs_image := (SELECT COUNT(*) FROM information_schema.COLUMNS
                         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs'
                           AND COLUMN_NAME = 'image');
SET @sql := IF(@has_jobs_image = 0, 'ALTER TABLE jobs ADD COLUMN image TEXT NULL', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_jobs_thumbnail := (SELECT COUNT(*) FROM information_schema.COLUMNS
                             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jobs'
                               AND COLUMN_NAME = 'thumbnail');
SET @sql := IF(@has_jobs_thumbnail = 0, 'ALTER TABLE jobs ADD COLUMN thumbnail TEXT NULL', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
