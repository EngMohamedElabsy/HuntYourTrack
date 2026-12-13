-- Achievements and certificates, on the account.
--
-- Until this table existed a certificate lived in one browser's localStorage under a key
-- nothing else could read: the CV check, the shared profile and the roadmap could not see it,
-- and deleting the account could not delete it. The row carries the evidence the student
-- submitted (a kept file or a link) and never a verdict: whether a line is proven is decided
-- from what is here, not stored as an opinion.
CREATE TABLE IF NOT EXISTS student_achievements (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  title VARCHAR(120) NOT NULL,
  issuer VARCHAR(80) NULL,
  finished CHAR(7) NULL,
  evidence_type VARCHAR(10) NOT NULL DEFAULT 'none',
  evidence_url VARCHAR(512) NULL,
  file_name VARCHAR(140) NULL,
  file_type VARCHAR(80) NULL,
  file_size INT NULL,
  file_data MEDIUMTEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ach_user (user_id),
  INDEX idx_ach_created (user_id, created_at),
  CONSTRAINT fk_ach_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
