-- 002: catalogue visibility, so moderation actions change what learners see.
ALTER TABLE courses
  ADD COLUMN visibility ENUM('visible','hidden','removed') NOT NULL DEFAULT 'visible' AFTER verified_at,
  ADD KEY ix_courses_visibility (visibility);
