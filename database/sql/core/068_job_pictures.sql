-- 067: the posting's own picture.
--
-- The harvest reads the employer's mark off the posting's own page and stamps it onto the row: what
-- kind of picture it is, its pixels, the page it was read from, and the url. Those facts belong to
-- the database, because frontend/data is the database's output and a file written past the database
-- is a second source of truth - the data path check caught exactly that on 21 December, when the
-- shipped jobs document carried image and thumbnail on every row and the table could not.
--
-- Additive and nullable, no backfill: a posting whose page publishes no picture keeps NULL in both
-- columns, and no existing row is rewritten. The seed writes them from the ingest's own registry and
-- the export reads them back, so the file stops being written by anything but the exporter.
-- The picture is stored as text, not as MySQL's JSON type, because that type does not keep the key
-- order it is given: it normalises an object's keys, and the export then writes a row whose keys are
-- in a different order from the one the file had - which the data path check reads as drift on every
-- row. Text keeps the bytes as written, and the export parses them back exactly.
ALTER TABLE jobs
  ADD COLUMN image TEXT NULL,
  ADD COLUMN thumbnail TEXT NULL;
