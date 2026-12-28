-- 061_achievement_repo_and_linkedin.sql
-- Where a project lives, and where the student talked about it.
--
-- An achievement that was a project has a repository, and a student who wrote about it has a post.
-- Both are addresses the reader can open, and both are optional: most achievements have neither,
-- and a row without them reads exactly as it did before this file.
--
-- Nothing here is fetched or checked. This table holds the address the student gave, in the same
-- spirit as the verification link: what it proves is decided by the reader, not stored as a verdict.
-- ============================================================================


-- the GitHub repository a project achievement lives in
SET @has_repo_url := (SELECT COUNT(*) FROM information_schema.COLUMNS
                     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_achievements'
                       AND COLUMN_NAME = 'repo_url');
SET @sql := IF(@has_repo_url = 0,
  'ALTER TABLE student_achievements ADD COLUMN repo_url VARCHAR(300) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- the LinkedIn post the student wrote about it
SET @has_linkedin_url := (SELECT COUNT(*) FROM information_schema.COLUMNS
                     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_achievements'
                       AND COLUMN_NAME = 'linkedin_url');
SET @sql := IF(@has_linkedin_url = 0,
  'ALTER TABLE student_achievements ADD COLUMN linkedin_url VARCHAR(300) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
