-- One application per student per target.
--
-- `applications` had no key on (user, target), so POST /applications could be called twice and the
-- employer read showed the same candidate twice under one posting. The legacy
-- opportunity_applications table has uq_user_opportunity for the same rule; this is that rule for
-- the table the API writes.
--
-- A unique key on (user_id, course_id, internship_id, job_id, posting_id) would not enforce it:
-- MySQL treats every NULL as distinct, so a course application (internship_id NULL, job_id NULL,
-- posting_id NULL) could be inserted any number of times. `target_key` is the one column that names
-- the target in a single value, '<type>:<id>', built from whichever id column the row carries, so
-- the key is enforced by the server rather than by whichever code path inserts.
--
-- VIRTUAL, not STORED. On MySQL 8.0.44 adding a STORED generated column whose
-- expression reads course_id, internship_id or job_id fails with ERROR 1215 "Cannot add foreign key
-- constraint": those three columns carry the foreign keys. InnoDB enforces a unique key on a
-- VIRTUAL generated column the same way, so the rule holds without the rebuild.
--
-- Rows that already violate the rule, before the key goes on: the later duplicates are removed and
-- the earliest row (lowest id) is kept. An 'accepted' decision anywhere in the group is carried
-- onto the kept row first, so a decision already made is not deleted with a duplicate.

ALTER TABLE applications
  ADD COLUMN target_key VARCHAR(80)
    AS (CONCAT(target_type, ':', COALESCE(CAST(course_id AS CHAR), CAST(internship_id AS CHAR), CAST(job_id AS CHAR), posting_id))) VIRTUAL;

UPDATE applications a
  JOIN (
    SELECT user_id, target_key, MIN(id) AS keep_id, MAX(status = 'accepted') AS any_accepted
      FROM applications
     GROUP BY user_id, target_key
    HAVING COUNT(*) > 1
  ) d ON d.user_id = a.user_id AND d.target_key = a.target_key AND d.any_accepted = 1 AND a.id = d.keep_id
   SET a.status = 'accepted';

DELETE a FROM applications a
  JOIN (
    SELECT user_id, target_key, MIN(id) AS keep_id
      FROM applications
     GROUP BY user_id, target_key
    HAVING COUNT(*) > 1
  ) d ON d.user_id = a.user_id AND d.target_key = a.target_key
 WHERE a.id <> d.keep_id;

ALTER TABLE applications
  ADD UNIQUE KEY uq_applications_user_target (user_id, target_key);
