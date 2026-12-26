-- 059_cv_record.sql
-- The CV record an account keeps: the file itself, and the track the CV points at.
--
-- WHY. student_profiles has held the CV's text, score, filename and skills since the check
-- shipped (002_student_profiles.sql), and that was enough to redraw a score after a reload. It was
-- not enough to answer the three questions a reader asks about their own CV: where is the file I
-- gave you, which skills did you find, and which track did it point at.
--
--   - the file: only its NAME was stored. The bytes were read in the request that checked it and
--     dropped when the response was sent, so there was nothing to open on the next visit and no way
--     to re-read the CV without asking for it again. cv_files holds them once per account;
--   - the skills: stored, and read back by every surface that draws them. They stay in
--     detected_skills_json, which is the column the profile and the dashboard already read;
--   - the track: computed for the wizard's CV door and thrown away for the check. Nothing wrote
--     the track a check pointed at, so the roadmap opened the account's default instead. It is
--     stored here with the skills that produced it, so the page can say why.
--
-- career_track_source records who last chose the account's track: 'default' (nobody), 'onboarding'
-- (the wizard), 'enrol' (the track card on the home page) or 'cv' (a CV check). A CV check sets
-- career_track only while nobody has chosen, so a student who picked Cybersecurity is not moved to
-- Data Science by checking a CV.
--
-- The file is served back through GET /api/v1/auth/cv/file, which needs the owner's session: a CV
-- carries an address, a phone number and an employment history, so it is not a public URL.

CREATE TABLE IF NOT EXISTS cv_files (
  account_id  BIGINT UNSIGNED NOT NULL,
  filename    VARCHAR(160)    NOT NULL,
  mime        VARCHAR(120)    NOT NULL,
  byte_size   INT UNSIGNED    NOT NULL,
  bytes       MEDIUMBLOB      NOT NULL,
  uploaded_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id),
  CONSTRAINT fk_cv_files_account FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- GUARDED. A database whose student_profiles already carries these columns - one whose ledger never
-- recorded this file, which is what a ledger keyed on the file name can do - must not die on
-- "Duplicate column name". MySQL 8 has no ADD COLUMN IF NOT EXISTS, so each column is looked up
-- first and the ALTER is prepared only when it is missing (the shape 041_follow_label.sql uses).
-- A second run is a no-op.
SET @has_cv_track := (SELECT COUNT(*) FROM information_schema.COLUMNS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_profiles'
                         AND COLUMN_NAME = 'cv_track');
SET @sql := IF(@has_cv_track = 0,
  'ALTER TABLE student_profiles ADD COLUMN cv_track VARCHAR(120) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_cv_track_name := (SELECT COUNT(*) FROM information_schema.COLUMNS
                            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_profiles'
                              AND COLUMN_NAME = 'cv_track_name');
SET @sql := IF(@has_cv_track_name = 0,
  'ALTER TABLE student_profiles ADD COLUMN cv_track_name VARCHAR(160) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_cv_track_basis := (SELECT COUNT(*) FROM information_schema.COLUMNS
                             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_profiles'
                               AND COLUMN_NAME = 'cv_track_basis_json');
SET @sql := IF(@has_cv_track_basis = 0,
  'ALTER TABLE student_profiles ADD COLUMN cv_track_basis_json JSON NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_track_source := (SELECT COUNT(*) FROM information_schema.COLUMNS
                           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_profiles'
                             AND COLUMN_NAME = 'career_track_source');
SET @sql := IF(@has_track_source = 0,
  'ALTER TABLE student_profiles ADD COLUMN career_track_source VARCHAR(20) NOT NULL DEFAULT ''default''',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
