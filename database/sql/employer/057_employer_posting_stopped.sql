-- An employer can stop a posting and put it back.
--
-- Stopping is not deleting. The row stays, the admin's decision stays, and the posting leaves the
-- student board while stopped_at is set; restoring clears it and the posting returns with the
-- approval it already had. That is why this is its own column and not a value in `status`: the
-- status column carries the admin's decision, and a stop that overwrote it would make "put it back"
-- mean "ask the admin again".
--
-- Deleting is still the other thing: DELETE /opportunities/:id removes the row for good.
--
-- GUARDED. A database that already holds the column or the index - one whose ledger never recorded
-- this file, which is what a ledger keyed on the file name can do - must not die on "Duplicate
-- column name" or "Duplicate key name". MySQL 8 has no ADD COLUMN IF NOT EXISTS, so both are looked
-- up first and the ALTER is prepared only when the thing is missing. A second run is a no-op.
SET @has_stopped := (SELECT COUNT(*) FROM information_schema.COLUMNS
                      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_postings'
                        AND COLUMN_NAME = 'stopped_at');
SET @sql := IF(@has_stopped = 0,
  'ALTER TABLE employer_postings ADD COLUMN stopped_at DATETIME NULL DEFAULT NULL AFTER decided_at',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_stopped_ix := (SELECT COUNT(*) FROM information_schema.STATISTICS
                         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_postings'
                           AND INDEX_NAME = 'ix_postings_stopped');
SET @sql := IF(@has_stopped_ix = 0,
  'ALTER TABLE employer_postings ADD KEY ix_postings_stopped (stopped_at)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
