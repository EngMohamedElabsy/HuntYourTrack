-- 035_report_thread.sql
-- A report gets a conversation, in the thread store that already exists.
--
-- MUST RUN AFTER 033 (thread pair key) AND 034 (the platform key backfill). 033 adds pair_key and
-- a unique index over it; 034 fills the platform threads. This file adds the two columns a report
-- thread is identified by, and nothing else.
--
-- WHY A THIRD KEY SHAPE. 033 gave an account pair the key '<lower id>:<higher id>' and 034 gave a
-- thread with no second account 'platform:<participant_a>'. Neither can name a report: two reports
-- by the same student on two courses are two conversations between the same pair, and under the
-- pair form the second insert would collide with the first. A report thread is identified by the
-- report, so the route writes pair_key = 'report:<report_id>' and the unique index over pair_key
-- keeps holding the rule it was built for. A report thread always has participant_b set (the
-- student), so 034's backfill - which only touches participant_b IS NULL - never rewrites one.
--
-- NO UNIQUE INDEX OVER report_id. A duplicate report thread is a bug the route's find-or-create
-- prevents and a test can catch; a unique index here would turn a duplicate into a migration that
-- fails on somebody's database in the morning.
--
-- course_external is the course's public id, the same value reports.entity_id carries, so the
-- thread can say what it is about without a join through the report.

ALTER TABLE message_threads
  ADD COLUMN report_id       BIGINT UNSIGNED NULL AFTER pair_key,
  ADD COLUMN course_external VARCHAR(191)    NULL AFTER report_id,
  ADD KEY ix_thread_report (report_id);
