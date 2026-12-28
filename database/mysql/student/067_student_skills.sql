-- 067_student_skills.sql
-- A skill a finished step earned, kept on the account.
--
-- Item 4 of the roadmap brief: a finished step becomes skills and capabilities, stored on the
-- account and shown on the profile. Until this table the only notion of a skill a student holds
-- was a verified completion (completion_verifications, read by GET /completions/skills); that
-- stays exactly as it is, and these rows are a second, separately labelled source. A profile can
-- then say "verified" and "from your roadmap" without either borrowing the other's meaning.
--
-- The row records where it came from - the project and the plan's own step id - so un-marking a
-- step removes exactly the skills that step wrote, and no other step's. One row per skill per
-- step: marking a step done twice cannot duplicate a skill, and un-done then done again keeps the
-- first award date rather than rewriting it.
--
-- skill_key is the comparison spelling - lowercased, whitespace collapsed - the same rule
-- frontend/js/course-skills.js applies in the browser, so "Data  Analysis" and "data analysis"
-- are one skill on the profile and one row here.
--
-- audience is written from the first row and defaults to 'everyone', because the profile shows
-- these as soon as they exist. Item 7's show/hide switch narrows the value; having the column
-- here means that slice changes values rather than the table's shape.
-- ============================================================================

CREATE TABLE IF NOT EXISTS student_skills (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  account_id BIGINT UNSIGNED NOT NULL,
  skill VARCHAR(120) NOT NULL,
  skill_key VARCHAR(120) NOT NULL,
  source_project_id VARCHAR(64) NULL,
  source_step VARCHAR(120) NOT NULL,
  source_course_id VARCHAR(160) NULL,
  awarded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  audience VARCHAR(16) NOT NULL DEFAULT 'everyone',
  UNIQUE KEY uq_student_skills_once (account_id, skill_key, source_step),
  INDEX idx_student_skills_account (account_id, awarded_at),
  INDEX idx_student_skills_skill (skill_key),
  CONSTRAINT fk_student_skills_account FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
