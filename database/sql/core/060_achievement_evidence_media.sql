-- 060_achievement_evidence_media.sql
-- The picture of a certificate lives in account_media, and this row keeps its id.
--
-- WHY. An achievement's evidence was kept as a base64 data URL in
-- student_achievements.file_data (MEDIUMTEXT, capped at 420,000 characters - about 315 KB of
-- bytes). A photograph of a certificate is two to five megabytes, so the common case was refused
-- with a 413 and the whole achievement went with it: the title, the dates and the issuer link too.
-- account_media (058) is this repository's store for an image - bytes once, a URL on the row, a
-- public 22-character id - the same trade the account photo already makes.
--
-- WHAT STAYS THE SAME. account_media holds images only, so a file that is not an image (a PDF, a
-- text file) has no home there and stays in file_data under its old cap. A row written before
-- this column keeps NULL and reads exactly as it did: file_data is still there, and the page
-- still draws it.
-- ============================================================================

SET @has_evidence_media_id := (SELECT COUNT(*) FROM information_schema.COLUMNS
                      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_achievements'
                        AND COLUMN_NAME = 'evidence_media_id');
SET @sql := IF(@has_evidence_media_id = 0,
  'ALTER TABLE student_achievements ADD COLUMN evidence_media_id CHAR(22) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
