-- Where a posting's full text lives.
--
-- The jobs series moved the full text of every posting out of jobs-live.json and into
-- frontend/data/job-descriptions/<shard>.json, so the file every visitor loads carries an
-- excerpt and a pointer. The pointer was only ever written by the ingestion run, which meant
-- the database could not rebuild jobs-live.json: the export produced the same 512 rows with
-- the pointer missing from 509 of them, and data:check saw it as drift.
--
-- The column stores the pointer the row was published with, so the export has a source for it.
-- It is nullable because a posting whose text is short enough to fit in the excerpt has no
-- shard, and that is a real state, not a missing value.

ALTER TABLE jobs
  ADD COLUMN description_shard VARCHAR(160) NULL AFTER verification;
