-- HuntYourTrack relational core (MySQL 8.0)
-- Every table below is used by the running API; no decoration tables.
-- Idempotent: safe to run repeatedly (CREATE TABLE IF NOT EXISTS) - UNTIL 016_accounts.sql, which
-- RENAMEs app_users to accounts and puts a VIEW of that name in its place. From there on this file
-- cannot be re-applied: it asks for a table under a name a view now holds. The claim above was true
-- for the sixteen files between this one and 016 and it is not true of the tree. Nothing re-runs it
-- (the ledger holds its name), and this sentence is here so nobody reads the header and believes
-- otherwise.

-- ---------------------------------------------------------------- identity
CREATE TABLE IF NOT EXISTS app_users (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid            CHAR(36)        NOT NULL,
  email           VARCHAR(255)    NOT NULL,
  password_hash   VARCHAR(100)    NOT NULL,
  full_name       VARCHAR(160)    NOT NULL,
  role            ENUM('student','employer','admin') NOT NULL DEFAULT 'student',
  faculty         VARCHAR(80)     NULL,
  department      VARCHAR(80)     NULL,
  avatar_url      VARCHAR(512)    NULL,
  bio             TEXT            NULL,
  country         VARCHAR(80)     NULL,
  email_verified  TINYINT(1)      NOT NULL DEFAULT 0,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  last_login_at   DATETIME        NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_uuid (uuid),
  KEY ix_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- admin scopes: fine-grained permissions behind the admin role
CREATE TABLE IF NOT EXISTS admin_scopes (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id  BIGINT UNSIGNED NOT NULL,
  scope       VARCHAR(64)     NOT NULL,
  granted_by  BIGINT UNSIGNED NULL,
  granted_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_admin_scope (account_id, scope),
  CONSTRAINT fk_admin_scopes_account FOREIGN KEY (account_id) REFERENCES app_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_admin_scopes_grant FOREIGN KEY (granted_by) REFERENCES app_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- opaque server-side app_sessions (token_hash = sha256 of the bearer token)
CREATE TABLE IF NOT EXISTS app_sessions (
  id          CHAR(36)        NOT NULL,
  user_id     BIGINT UNSIGNED NOT NULL,
  token_hash  CHAR(64)        NOT NULL,
  ip          VARCHAR(64)     NULL,
  user_agent  VARCHAR(255)    NULL,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at  DATETIME        NOT NULL,
  revoked_at  DATETIME        NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sessions_token (token_hash),
  KEY ix_sessions_user (user_id, expires_at),
  KEY ix_sessions_expiry (expires_at),
  CONSTRAINT fk_app_sessions_user FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- catalogue
CREATE TABLE IF NOT EXISTS providers (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug           VARCHAR(160)    NOT NULL,
  name           VARCHAR(200)    NOT NULL,
  type           ENUM('university','company','individual_publisher','bootcamp','government','ngo','other') NOT NULL DEFAULT 'other',
  country        VARCHAR(80)     NULL,
  region         VARCHAR(80)     NULL,
  website        VARCHAR(512)    NULL,
  logo_url       VARCHAR(1000)   NULL,
  local_logo     VARCHAR(200)    NULL,
  has_courses    TINYINT(1)      NOT NULL DEFAULT 0,
  course_count   INT UNSIGNED    NOT NULL DEFAULT 0,
  site_reachable TINYINT(1)      NULL,
  status         ENUM('active','paused','blocked') NOT NULL DEFAULT 'active',
  registry_rank  INT UNSIGNED    NULL,
  created_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_providers_slug (slug),
  KEY ix_providers_name (name),
  KEY ix_providers_type_country (type, country),
  KEY ix_providers_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS courses (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  external_id    VARCHAR(140)    NOT NULL,
  title          VARCHAR(400)    NOT NULL,
  provider_id    BIGINT UNSIGNED NULL,
  provider_name  VARCHAR(300)    NOT NULL,
  platform       VARCHAR(120)    NULL,
  track          VARCHAR(80)     NULL,
  faculty        VARCHAR(80)     NULL,
  level          VARCHAR(60)     NULL,
  duration       VARCHAR(120)    NULL,
  is_free        TINYINT(1)      NOT NULL DEFAULT 0,
  certificate    VARCHAR(160)    NULL,
  rating         DECIMAL(3,2)    NULL,
  reviews_count  INT UNSIGNED    NOT NULL DEFAULT 0,
  language       VARCHAR(60)     NULL,
  region         VARCHAR(80)     NULL,
  start_date     DATE            NULL,
  end_date       DATE            NULL,
  enrolled_count INT UNSIGNED    NOT NULL DEFAULT 0,
  thumbnail_url  VARCHAR(1000)   NULL,
  enrollment_url VARCHAR(700)    NULL,
  description    TEXT            NULL,
  verified_at    DATETIME        NULL,
  stale          TINYINT(1)      NOT NULL DEFAULT 0,
  stale_since    DATETIME        NULL,
  created_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_courses_external (external_id),
  KEY ix_courses_track_faculty (track, faculty),
  KEY ix_courses_level (level),
  KEY ix_courses_provider (provider_id),
  KEY ix_courses_rating (rating),
  KEY ix_courses_start (start_date),
  FULLTEXT KEY ft_courses (title, description),
  CONSTRAINT fk_courses_provider FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS course_skills (
  course_id BIGINT UNSIGNED NOT NULL,
  skill     VARCHAR(90)     NOT NULL,
  PRIMARY KEY (course_id, skill),
  KEY ix_course_skills_skill (skill),
  CONSTRAINT fk_course_skills_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS course_completions (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id           BIGINT UNSIGNED NOT NULL,
  course_id         BIGINT UNSIGNED NOT NULL,
  verification_type ENUM('certificate_url','github_project','quiz','manual') NOT NULL,
  evidence_url      VARCHAR(700)    NULL,
  status            ENUM('pending','verified','rejected') NOT NULL DEFAULT 'pending',
  detail_json       JSON            NULL,
  created_at        DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_completion (user_id, course_id, verification_type),
  CONSTRAINT fk_completion_user   FOREIGN KEY (user_id)   REFERENCES app_users(id)   ON DELETE CASCADE,
  CONSTRAINT fk_completion_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- opportunities
CREATE TABLE IF NOT EXISTS internships (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  external_id     VARCHAR(140)    NOT NULL,
  title           VARCHAR(400)    NOT NULL,
  provider_id     BIGINT UNSIGNED NULL,
  org_name        VARCHAR(200)    NOT NULL,
  org_logo_text   VARCHAR(16)     NULL,
  type            VARCHAR(40)     NOT NULL DEFAULT 'internship',
  discipline      VARCHAR(80)     NULL,
  faculty_track   VARCHAR(80)     NULL,
  target_faculty  VARCHAR(160)    NULL,
  description     TEXT            NULL,
  deadline        DATE            NULL,
  apply_url       VARCHAR(700)    NULL,
  stipend         VARCHAR(160)    NULL,
  term            VARCHAR(80)     NULL,
  location        VARCHAR(400)    NULL,
  region          VARCHAR(80)     NULL,
  language        VARCHAR(60)     NULL,
  start_date      DATE            NULL,
  end_date        DATE            NULL,
  applicants_count INT UNSIGNED   NOT NULL DEFAULT 0,
  image_url       VARCHAR(700)    NULL,
  verified        TINYINT(1)      NOT NULL DEFAULT 0,
  verified_at     DATETIME        NULL,
  stale          TINYINT(1)      NOT NULL DEFAULT 0,
  stale_since    DATETIME        NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_internships_external (external_id),
  KEY ix_internships_discipline (discipline),
  KEY ix_internships_deadline (deadline),
  KEY ix_internships_region (region),
  FULLTEXT KEY ft_internships (title, description),
  CONSTRAINT fk_internships_provider FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS internship_skills (
  internship_id BIGINT UNSIGNED NOT NULL,
  skill         VARCHAR(90)     NOT NULL,
  PRIMARY KEY (internship_id, skill),
  CONSTRAINT fk_internship_skills FOREIGN KEY (internship_id) REFERENCES internships(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS jobs (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  external_id    VARCHAR(140)    NOT NULL,
  title          VARCHAR(400)    NOT NULL,
  company        VARCHAR(200)    NOT NULL,
  provider_id    BIGINT UNSIGNED NULL,
  location       VARCHAR(300)    NULL,
  country        VARCHAR(80)     NULL,
  remote         TINYINT(1)      NOT NULL DEFAULT 0,
  employment_type VARCHAR(40)    NULL,
  salary_range   VARCHAR(120)    NULL,
  posted_date    DATE            NULL,
  description    TEXT            NULL,
  apply_url      VARCHAR(700)    NULL,
  source         VARCHAR(160)    NULL,
  landed_url     VARCHAR(700)    NULL,
  verification   VARCHAR(255)    NULL,
  stale          TINYINT(1)      NOT NULL DEFAULT 0,
  stale_since    DATETIME        NULL,
  created_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_jobs_external (external_id),
  KEY ix_jobs_country (country),
  KEY ix_jobs_posted (posted_date),
  KEY ix_jobs_remote (remote),
  KEY ix_jobs_company (company),
  FULLTEXT KEY ft_jobs (title, description),
  CONSTRAINT fk_jobs_provider FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS job_skills (
  job_id BIGINT UNSIGNED NOT NULL,
  skill  VARCHAR(90)     NOT NULL,
  PRIMARY KEY (job_id, skill),
  CONSTRAINT fk_job_skills FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS applications (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       BIGINT UNSIGNED NOT NULL,
  target_type   ENUM('course','internship','job') NOT NULL,
  course_id     BIGINT UNSIGNED NULL,
  internship_id BIGINT UNSIGNED NULL,
  job_id        BIGINT UNSIGNED NULL,
  status        ENUM('draft','submitted','in_review','accepted','rejected','withdrawn') NOT NULL DEFAULT 'submitted',
  cover_note    TEXT            NULL,
  submitted_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_applications_user (user_id, status),
  KEY ix_applications_course (course_id),
  KEY ix_applications_internship (internship_id),
  KEY ix_applications_job (job_id),
  CONSTRAINT fk_app_user       FOREIGN KEY (user_id)       REFERENCES app_users(id)       ON DELETE CASCADE,
  CONSTRAINT fk_app_course     FOREIGN KEY (course_id)     REFERENCES courses(id)     ON DELETE CASCADE,
  CONSTRAINT fk_app_internship FOREIGN KEY (internship_id) REFERENCES internships(id) ON DELETE CASCADE,
  CONSTRAINT fk_app_job        FOREIGN KEY (job_id)        REFERENCES jobs(id)        ON DELETE CASCADE,
  CONSTRAINT ck_app_target CHECK (
    (target_type = 'course'     AND course_id IS NOT NULL) OR
    (target_type = 'internship' AND internship_id IS NOT NULL) OR
    (target_type = 'job'        AND job_id IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- social graph
CREATE TABLE IF NOT EXISTS follows (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     BIGINT UNSIGNED NOT NULL,
  entity_type ENUM('provider','track','company') NOT NULL,
  provider_id BIGINT UNSIGNED NULL,
  track_slug  VARCHAR(80)     NULL,
  -- computed by the API (entity_type:provider_id:track_slug); MySQL cannot index a
  -- generated column that a foreign key also depends on, so it is stored explicitly
  target_key  VARCHAR(160)    NOT NULL,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_follows (user_id, target_key),
  KEY ix_follows_provider (provider_id),
  KEY ix_follows_track (track_slug),
  CONSTRAINT fk_follows_user     FOREIGN KEY (user_id)     REFERENCES app_users(id)     ON DELETE CASCADE,
  CONSTRAINT fk_follows_provider FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS saved_items (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     BIGINT UNSIGNED NOT NULL,
  item_type   ENUM('course','internship','job','provider') NOT NULL,
  course_id     BIGINT UNSIGNED NULL,
  internship_id BIGINT UNSIGNED NULL,
  job_id        BIGINT UNSIGNED NULL,
  provider_id   BIGINT UNSIGNED NULL,
  note        VARCHAR(500)    NULL,
  -- computed by the API (item_type:course:internship:job:provider); see follows.target_key
  target_key  VARCHAR(160)    NOT NULL,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_saved (user_id, target_key),
  KEY ix_saved_user_type (user_id, item_type),
  CONSTRAINT fk_saved_user       FOREIGN KEY (user_id)       REFERENCES app_users(id)       ON DELETE CASCADE,
  CONSTRAINT fk_saved_course     FOREIGN KEY (course_id)     REFERENCES courses(id)     ON DELETE CASCADE,
  CONSTRAINT fk_saved_internship FOREIGN KEY (internship_id) REFERENCES internships(id) ON DELETE CASCADE,
  CONSTRAINT fk_saved_job        FOREIGN KEY (job_id)        REFERENCES jobs(id)        ON DELETE CASCADE,
  CONSTRAINT fk_saved_provider   FOREIGN KEY (provider_id)   REFERENCES providers(id)   ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- messaging
CREATE TABLE IF NOT EXISTS message_threads (
  id           CHAR(36)        NOT NULL,
  subject      VARCHAR(255)    NOT NULL,
  category     ENUM('student_employer','student_admin','employer_admin','provider_admin','support') NOT NULL,
  routed_to    ENUM('admin','peer') NOT NULL DEFAULT 'admin',
  status       ENUM('open','closed') NOT NULL DEFAULT 'open',
  created_by   BIGINT UNSIGNED NULL,
  participant_a BIGINT UNSIGNED NULL,
  participant_b BIGINT UNSIGNED NULL,
  message_count INT UNSIGNED   NOT NULL DEFAULT 0,
  last_message_at DATETIME     NULL,
  created_at   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_threads_participant_a (participant_a, last_message_at),
  KEY ix_threads_participant_b (participant_b, last_message_at),
  KEY ix_threads_routed (routed_to, status),
  CONSTRAINT fk_thread_creator FOREIGN KEY (created_by)    REFERENCES app_users(id) ON DELETE SET NULL,
  CONSTRAINT fk_thread_pa      FOREIGN KEY (participant_a) REFERENCES app_users(id) ON DELETE SET NULL,
  CONSTRAINT fk_thread_pb      FOREIGN KEY (participant_b) REFERENCES app_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS messages (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  thread_id  CHAR(36)        NOT NULL,
  sender_id  BIGINT UNSIGNED NULL,
  sender_role ENUM('student','employer','admin','system') NOT NULL DEFAULT 'student',
  body       TEXT            NOT NULL,
  read_at    DATETIME        NULL,
  created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_messages_thread (thread_id, created_at),
  KEY ix_messages_sender (sender_id),
  CONSTRAINT fk_messages_thread FOREIGN KEY (thread_id) REFERENCES message_threads(id) ON DELETE CASCADE,
  CONSTRAINT fk_messages_sender FOREIGN KEY (sender_id) REFERENCES app_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- trust & safety
CREATE TABLE IF NOT EXISTS reports (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reporter_id BIGINT UNSIGNED NULL,
  entity_type ENUM('course','provider','internship','job','message','user') NOT NULL,
  entity_id   VARCHAR(140)    NOT NULL,
  reason      VARCHAR(120)    NOT NULL,
  details     TEXT            NULL,
  status      ENUM('open','triaged','actioned','dismissed') NOT NULL DEFAULT 'open',
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME        NULL,
  resolved_by BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY ix_reports_status (status, created_at),
  KEY ix_reports_entity (entity_type, entity_id),
  CONSTRAINT fk_reports_reporter FOREIGN KEY (reporter_id) REFERENCES app_users(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_resolver FOREIGN KEY (resolved_by) REFERENCES app_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS moderation_queue (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  report_id   BIGINT UNSIGNED NULL,
  target_type ENUM('course','provider','internship','job','message','user') NOT NULL,
  target_id   VARCHAR(140)    NOT NULL,
  action      ENUM('review','hide','remove','warn','restore') NOT NULL DEFAULT 'review',
  state       ENUM('pending','in_progress','done','rejected') NOT NULL DEFAULT 'pending',
  priority    TINYINT UNSIGNED NOT NULL DEFAULT 2,
  assigned_to BIGINT UNSIGNED NULL,
  notes       TEXT            NULL,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at  DATETIME        NULL,
  PRIMARY KEY (id),
  KEY ix_moderation_state (state, priority, created_at),
  KEY ix_moderation_target (target_type, target_id),
  CONSTRAINT fk_moderation_report   FOREIGN KEY (report_id)   REFERENCES reports(id) ON DELETE SET NULL,
  CONSTRAINT fk_moderation_assignee FOREIGN KEY (assigned_to) REFERENCES app_users(id)   ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notifications (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    BIGINT UNSIGNED NOT NULL,
  kind       VARCHAR(60)     NOT NULL,
  title      VARCHAR(255)    NOT NULL,
  body       VARCHAR(500)    NULL,
  link       VARCHAR(400)    NULL,
  read_at    DATETIME        NULL,
  created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_notifications_user (user_id, read_at, created_at),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- seed bookkeeping
CREATE TABLE IF NOT EXISTS seed_runs (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  source     VARCHAR(120)    NOT NULL,
  rows_json  JSON            NULL,
  created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
