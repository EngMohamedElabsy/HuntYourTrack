-- 041_follow_label.sql
-- A follow keeps the name the reader has to compare against.
--
-- WHY. A company follow (an employer on the Hiring Hub) has no provider row, so the writer kept
-- only the slug it derived - 'note-org' for the employer the page calls "Note Org" - and the reader
-- joined providers, found nothing, and answered track_slug. The page then compared "Note Org" with
-- "note-org", decided the account was not following, and left the button reading "+ Follow" over a
-- row that existed. The slug is right for the unique key and wrong for the button, so the row keeps
-- both: the slug stays in track_slug (target_key is built from it) and the label carries the name
-- the page showed when the follow was made.
--
-- NULL for a provider follow, which reads its name from the providers join, and for every row
-- written before this migration: those fall back to track_slug, which is what they answered before.

ALTER TABLE follows
  ADD COLUMN label VARCHAR(160) NULL AFTER track_slug;
