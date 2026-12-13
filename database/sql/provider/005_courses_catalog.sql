-- ============================================================================
-- HuntYourTrack Modular SQL Schema: 005_courses_catalog.sql
-- Module: Course Enrollments & Completion Verifications
-- Dialect: MySQL 8.0+ (utf8mb4)
-- ============================================================================

CREATE TABLE IF NOT EXISTS courses_catalog (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  institution VARCHAR(150) NOT NULL,
  platform VARCHAR(100) NOT NULL,
  level VARCHAR(50) NOT NULL,
  discipline VARCHAR(100) NOT NULL,
  duration_weeks INT NOT NULL DEFAULT 8,
  estimated_hours INT NOT NULL DEFAULT 40,
  rating DECIMAL(3, 2) NOT NULL DEFAULT 4.80,
  enrollments_count INT NOT NULL DEFAULT 0,
  syllabus_url VARCHAR(255) NULL,
  external_url VARCHAR(255) NOT NULL,
  is_verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_courses_discipline (discipline),
  INDEX idx_courses_level (level)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS student_course_enrollments (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  course_id VARCHAR(64) NOT NULL,
  progress_percent INT NOT NULL DEFAULT 0,
  completed_topics INT NOT NULL DEFAULT 0,
  total_topics INT NOT NULL DEFAULT 10,
  status VARCHAR(50) NOT NULL DEFAULT 'in_progress',
  enrolled_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_activity_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_enroll_user_id (user_id),
  CONSTRAINT fk_enroll_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT uq_user_course UNIQUE (user_id, course_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS completion_verifications (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  course_id VARCHAR(64) NOT NULL,
  verification_type VARCHAR(30) NOT NULL, -- certificate_url, quiz, github_project
  evidence_url VARCHAR(512) NULL,
  score INT NULL,
  verified_status VARCHAR(30) NOT NULL DEFAULT 'pending', -- pending, verified, rejected
  verified_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_verif_user (user_id),
  INDEX idx_verif_course (course_id),
  CONSTRAINT fk_verif_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT uq_user_course_verif UNIQUE (user_id, course_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
