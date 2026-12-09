-- A jobs row records when it was last seen alive, and how it was seen.
--
-- There are two kinds of sighting, and a rule that drops a row after a grace period has to tell
-- them apart: a board's feed returned the posting (the board still lists it), or a page load found
-- it (the posting's own page still answers). The ingest writes last_seen {date, how} on every row
-- it writes; this is where that field becomes a column, because the export rebuilds each row from
-- an explicit column list (backend/lib/dataset-shapes.js, datasetJob and JOB_ORDER) and a field
-- with no column behind it is dropped on the way out without a word.
--
-- Both columns are NULL on the rows whose verdict sentence names no sighting: a page load with no
-- date in it, a stale mark (that date is the mark, not a sighting) and a landing that went off the
-- posting. NULL means "never recorded", which a drop rule must read as a gap and not as a row that
-- was seen - the same distinction the verification text has always carried.
ALTER TABLE jobs
  ADD COLUMN last_seen_date DATE NULL AFTER verification,
  ADD COLUMN last_seen_how  ENUM('feed','page') NULL AFTER last_seen_date;
