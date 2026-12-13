-- A private profile item is either an achievement or a certificate. NULL keeps the
-- existing dashboard rows distinct and leaves their behaviour unchanged.
SET @has_kind := (SELECT COUNT(*) FROM information_schema.COLUMNS
                   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_achievements'
                     AND COLUMN_NAME = 'profile_kind');
SET @sql := IF(@has_kind = 0,
  'ALTER TABLE student_achievements ADD COLUMN profile_kind ENUM(''achievement'', ''certificate'') NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
