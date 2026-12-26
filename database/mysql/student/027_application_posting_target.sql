-- An application can point at an employer posting.
--
-- Until now `applications.target_type` was ENUM('course','internship','job') and each branch had
-- its own foreign key, so an application could only ever name a catalogue row. An employer's
-- posting lives in employer_postings, which meant POST /applications answered 404 "Internship not
-- found." for a posting id and no student could apply to one in this layer. The employer read
-- could therefore only answer zero, which claims nobody applied when the layer cannot know.
--
-- Three things move together, because widening one without the others leaves the old constraint
-- rejecting every posting row:
--   1. the enum gains 'posting'
--   2. the row gains the column the target sits in
--   3. ck_app_target is rebuilt to allow exactly one target, the posting branch included
--
-- No foreign key on posting_id, deliberately. A posting can be deleted and an application to it is
-- a record of something that happened, not a child row that should disappear with the parent. The
-- reads join by posting_id and show the title when they find one, the way the lite layer already
-- tolerates a posting that was taken down.

ALTER TABLE applications
  MODIFY target_type ENUM('course','internship','job','posting') NOT NULL;

ALTER TABLE applications
  ADD COLUMN posting_id VARCHAR(64) NULL AFTER job_id,
  ADD KEY ix_applications_posting (posting_id);

ALTER TABLE applications DROP CHECK ck_app_target;

ALTER TABLE applications
  ADD CONSTRAINT ck_app_target CHECK (
    (target_type = 'course'     AND course_id     IS NOT NULL AND internship_id IS NULL AND job_id IS NULL AND posting_id IS NULL) OR
    (target_type = 'internship' AND internship_id IS NOT NULL AND course_id     IS NULL AND job_id IS NULL AND posting_id IS NULL) OR
    (target_type = 'job'        AND job_id        IS NOT NULL AND course_id     IS NULL AND internship_id IS NULL AND posting_id IS NULL) OR
    (target_type = 'posting'    AND posting_id    IS NOT NULL AND course_id     IS NULL AND internship_id IS NULL AND job_id IS NULL)
  );
