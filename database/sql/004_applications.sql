-- ============================================================================
-- HuntYourTrack Modular SQL Schema: 004_applications.sql
-- Module: Internship & Training Applications Lifecycle
-- Dialect: MySQL 8.0+ (utf8mb4)
-- ============================================================================

CREATE TABLE IF NOT EXISTS opportunity_applications (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  opportunity_id VARCHAR(64) NOT NULL,
  opportunity_title VARCHAR(255) NOT NULL,
  company_name VARCHAR(150) NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'submitted',
  resume_url VARCHAR(255) NULL,
  match_rate DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  notes TEXT NULL,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_apps_user_id (user_id),
  INDEX idx_apps_opp_id (opportunity_id),
  INDEX idx_apps_status (status),
  CONSTRAINT fk_apps_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT uq_user_opportunity UNIQUE (user_id, opportunity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
