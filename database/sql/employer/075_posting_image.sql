-- 075_posting_image.sql
-- The picture an employer picked on the publish form, kept with the posting.
--
-- WHY. The form has offered an image since it was built: it checks the type and the 2 MB limit,
-- shows a preview, and then the publish payload never included it - so a picture was accepted,
-- previewed and thrown away without a word, and every posting card drew the initials plate instead.
-- The column is where that picture belongs; the bytes live in account_media (058) and the row keeps
-- the URL, the same trade every other picture in this project makes.
--
-- A URL rather than bytes: the card draws it with an <img src>, and a posting's row is read on every
-- list. Deleting the posting deletes the picture with it (backend/routes/postings.api.routes.js),
-- so a removed posting does not leave its image behind.
--
-- GUARDED. MySQL 8 has no ADD COLUMN IF NOT EXISTS, so the column is looked up first and the ALTER
-- is prepared only when it is missing. A second run is a no-op.
SET @has_posting_image := (SELECT COUNT(*) FROM information_schema.COLUMNS
                            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_postings'
                              AND COLUMN_NAME = 'image_url');
SET @sql := IF(@has_posting_image = 0,
  'ALTER TABLE employer_postings ADD COLUMN image_url VARCHAR(1024) NULL AFTER description',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
