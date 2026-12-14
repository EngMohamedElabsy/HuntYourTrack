-- An employer can stop a posting and put it back.
--
-- Stopping is not deleting. The row stays, the admin's decision stays, and the posting leaves the
-- student board while stopped_at is set; restoring clears it and the posting returns with the
-- approval it already had. That is why this is its own column and not a value in `status`: the
-- status column carries the admin's decision, and a stop that overwrote it would make "put it back"
-- mean "ask the admin again".
--
-- Deleting is still the other thing: DELETE /opportunities/:id removes the row for good.
ALTER TABLE employer_postings
  ADD COLUMN stopped_at DATETIME NULL DEFAULT NULL AFTER decided_at,
  ADD KEY ix_postings_stopped (stopped_at);
