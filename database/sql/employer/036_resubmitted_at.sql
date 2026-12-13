-- 036_resubmitted_at.sql
-- An edit that sends a posting back for review, and the admin's approval it erased.
--
-- An employer editing its own posting puts it back in front of an admin, because what was approved
-- is the old text. The route did that by writing status = 'pending', decided_by = NULL,
-- decided_at = NULL - so the row that comes back to the queue is indistinguishable from a posting
-- nobody has ever looked at, and the fact that an admin had approved it is destroyed at the moment
-- it becomes relevant. The admin then re-reads something it has already read, with no way to know
-- that what it is reading has changed since.
--
-- resubmitted_at records the moment an employer's edit returned the posting to review. It is
-- cleared when an admin decides, so it means exactly one thing: this row is waiting again because
-- its employer changed it. A row waiting for the first time keeps NULL.
--
-- NULL means "not waiting again": either it has never been edited since it was approved, or it has
-- been decided. The queue reads it together with status to say "Resubmitted after edit" instead of
-- "Pending".

ALTER TABLE employer_postings
  ADD COLUMN resubmitted_at DATETIME NULL AFTER decided_at;

-- The admin queue asks for status = 'pending' ordered by age; the resubmitted rows are the same
-- rows, so no separate index is needed for this column.
