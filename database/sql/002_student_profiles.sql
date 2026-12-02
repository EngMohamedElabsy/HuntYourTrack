-- ============================================================================
-- HuntYourTrack Modular SQL Schema: 002_student_profiles.sql
-- Module: Student Academic Profiles, Onboarding Path & CV/Portfolio Metadata
-- Dialect: MySQL 8.0+ (utf8mb4)
-- ============================================================================

CREATE TABLE IF NOT EXISTS student_profiles (
  user_id VARCHAR(64) NOT NULL PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  university VARCHAR(150) NOT NULL DEFAULT 'University',
  faculty VARCHAR(100) NOT NULL DEFAULT 'computers-ai',
  department VARCHAR(100) NULL,
  academic_level VARCHAR(50) NULL,
  graduation_year INT NOT NULL DEFAULT 2026,
  onboarding_path VARCHAR(30) NOT NULL DEFAULT 'beginner',
  career_track VARCHAR(100) NOT NULL DEFAULT 'ai-deeplearning',
  ats_score DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  cv_filename VARCHAR(255) NULL,
  detected_skills_json JSON NULL,
  cv_data_json JSON NULL,
  bio TEXT NULL,
  linkedin_url VARCHAR(255) NULL,
  github_url VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_student_profiles_faculty (faculty),
  INDEX idx_student_profiles_track (career_track),
  CONSTRAINT fk_profiles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
