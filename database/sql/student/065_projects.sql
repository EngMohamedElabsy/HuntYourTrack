-- 065_projects.sql
-- A saved plan is a project, and a project has a name.
--
-- Until this migration a plan was one row per account per track, so a student who started a second
-- plan on the same track wrote over the first: there was one key, and the key was the track. The
-- student asked for folders of projects inside My Roadmap (16 Dec voice note), which needs more
-- than one row per track and a name on each row.
--
-- The row id becomes the project's identity and travels to the page as `projectId`. The unique key
-- on (user_id, track) has to go for that to be possible; the index on (user_id, updated_at) is the
-- one the reads actually need - "the newest project for this track" and "every project I have".
--
-- The backfill names the rows that already exist from the name inside their payload (the
-- `folderName` the canvas has been writing since the chip row shipped), and falls back to the
-- track, which is what the chip row was already showing for a plan nobody had named. Nothing is
-- dropped and no payload is rewritten: the name is a column beside it, not a second copy of it.
-- ============================================================================

ALTER TABLE user_roadmaps
  ADD COLUMN name VARCHAR(80) NOT NULL DEFAULT '' AFTER track,
  ADD COLUMN saved_at DATETIME NULL DEFAULT NULL AFTER name;

UPDATE user_roadmaps
   SET name = LEFT(COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(payload, '$.folderName')), ''), track), 80),
       saved_at = created_at
 WHERE name = '';

ALTER TABLE user_roadmaps
  DROP INDEX uq_user_roadmaps_user_track,
  ADD KEY idx_user_roadmaps_user_updated (user_id, updated_at);
