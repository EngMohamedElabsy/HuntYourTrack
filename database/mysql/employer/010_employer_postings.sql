-- Employer postings, and the admin decision that makes one visible to students.
--
-- A posting is written by an employer account and starts 'pending': it is not part
-- of the student catalogue until an admin approves it. The decision vocabulary is
-- the one the employer and admin pages already use:
--   approved_permanent  approved for good
--   approved_once       approved for this posting only
--   revoked             taken back, not visible
-- The two approved states are the only ones the student list reads.
CREATE TABLE IF NOT EXISTS employer_postings (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  posting_id        VARCHAR(64)     NOT NULL,
  employer_user_id  BIGINT UNSIGNED NOT NULL,
  employer_name     VARCHAR(160)    NULL,
  title             VARCHAR(255)    NOT NULL,
  org               VARCHAR(160)    NULL,
  kind              VARCHAR(40)     NULL,
  faculty           VARCHAR(120)    NULL,
  location          VARCHAR(160)    NULL,
  deadline          DATE            NULL,
  apply_url         VARCHAR(1024)   NULL,
  description       TEXT            NULL,
  seat              VARCHAR(120)    NULL,
  status            ENUM('pending','approved_permanent','approved_once','revoked') NOT NULL DEFAULT 'pending',
  decided_by        BIGINT UNSIGNED NULL,
  decided_at        DATETIME        NULL,
  created_at        DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_postings_public (posting_id),
  KEY ix_postings_status (status),
  KEY ix_postings_employer (employer_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
