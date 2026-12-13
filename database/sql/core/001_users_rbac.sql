-- ============================================================================
-- HuntYourTrack Modular SQL Schema: 001_users_rbac.sql
-- Module: Identity, Authentication & Role-Based Access Control (RBAC)
-- Dialect: MySQL 8.0+ (utf8mb4)
-- ============================================================================

CREATE TABLE IF NOT EXISTS roles (
  id INT NOT NULL PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed Canonical Platform Roles
INSERT IGNORE INTO roles (id, code, description) VALUES
  (1, 'student', 'Undergraduate and graduate university learners'),
  (2, 'employer', 'Verified corporate employers and opportunity posters'),
  (3, 'admin', 'Executive platform administrators and verifiers');

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  email VARCHAR(191) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(150) NOT NULL DEFAULT '',
  role_id INT NOT NULL DEFAULT 1,
  faculty VARCHAR(100) NOT NULL DEFAULT 'computers-ai',
  department VARCHAR(100) NULL,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_email (email),
  INDEX idx_users_role_id (role_id),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
