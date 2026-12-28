-- 073_achievement_course.sql
-- The catalogue course an achievement is for, on the row that proves it.
--
-- WHY. A proven completion draws a box beside the plan (js/achievements.js roadmapItems()) but never
-- touches the plan itself: it is not in state.ids and it is excluded from done and total. So a
-- student who finished a course that is on their own path sees two boxes for one completion - a
-- ticked achievement box beside the path and an open plan box on it. His words are the requirement:
-- a proven completion should appear as a box marked done, not just a line in a report.
--
-- WHAT THIS IS. The identity the add form already resolves and used to throw away: the course the
-- reader picked in the title combobox. With it, a proven record can mark the plan's own box for the
-- same course done - done[<box id>] = { at, proof: 'ach:<row id>' }, which
-- backend/lib/roadmap-progress.js already counts with no change - and the achievement box stays
-- beside the path as the evidence. A course finished but never planned still needs its own box, so
-- the end state is both.
--
-- Nullable on purpose: every row that existed before this carries NULL, which means "this record
-- is not tied to a catalogue course", and it simply never matches a plan box.
-- ============================================================================

SET @has_course_id := (SELECT COUNT(*) FROM information_schema.COLUMNS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_achievements'
                         AND COLUMN_NAME = 'course_id');
SET @sql := IF(@has_course_id = 0,
  'ALTER TABLE student_achievements ADD COLUMN course_id VARCHAR(160) NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_course_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
                        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'student_achievements'
                          AND INDEX_NAME = 'idx_student_achievements_course');
SET @sql := IF(@has_course_idx = 0,
  'ALTER TABLE student_achievements ADD INDEX idx_student_achievements_course (account_id, course_id)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
