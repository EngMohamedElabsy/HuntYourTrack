-- The three labels every employer board publishes about a posting.
--
-- industry, department and experience_level arrive with each job from the ATS feed (see
-- scripts/ingestion/ats-jobs-ingestion.js) and are written into jobs-live.json: 143 postings
-- carry an industry, 505 a department, 130 an experience level on the file the site ships today.
-- Nothing in the schema could hold them, so the seed dropped them on the way in and the export
-- could not rebuild the file - the same shape of gap as description_shard, found the same way.
--
-- Three nullable VARCHARs rather than a json blob or a side table: each is one value per posting,
-- they are board-published strings rather than codes, and they will be filtered on, which a blob
-- would hide from SQL and a 1:1 join would only make slower. The lengths come from the file
-- itself: the longest industry is 39 characters, the longest experience level 16, and the longest
-- department 93 ("OD Air Dominance & Strike Div Supply Chain : AD&S Supply Chain : Product
-- Sourcing Engineering"), so department gets 160 for the boards that write longer.

ALTER TABLE jobs
  ADD COLUMN department       VARCHAR(160) NULL AFTER description_shard,
  ADD COLUMN industry         VARCHAR(120) NULL AFTER department,
  ADD COLUMN experience_level VARCHAR(60)  NULL AFTER industry;
