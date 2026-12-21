-- 069: the internship's own picture.
--
-- The harvest stamps the employer's mark onto the internship rows too, and the document then carried
-- an `image` object the internships table could not hold - the same seam 068 closed for jobs, one
-- table over. Additive and nullable, no backfill: a page that publishes no picture keeps NULL.
--
-- GUARDED for the same reason as 068: a database whose ledger never recorded this file must not die
-- on "Duplicate column name", so the column is looked up before its ALTER is prepared.

SET @has_internships_image := (SELECT COUNT(*) FROM information_schema.COLUMNS
                                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'internships'
                                  AND COLUMN_NAME = 'image');
SET @sql := IF(@has_internships_image = 0, 'ALTER TABLE internships ADD COLUMN image TEXT NULL', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
