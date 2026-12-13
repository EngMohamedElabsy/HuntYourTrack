-- A connector row is one employer's board, so its identity is the employer, not the address.
--
-- uq_connector_board (ats_name, board_ref) keys the row on the board's address, and an address
-- changes. The registry held display names where slugs belong, and re-seeding with the slug fix
-- created a second row for the same board instead of updating the first: one database went from
-- 56 ats rows to 72, with 16 employers holding both a name-keyed and a slug-keyed row. The older
-- row keeps its null last_status and is never checked again, so it would count a phantom 404
-- against the inventory forever.
--
-- The fix keys the row on the employer's board, (ats_name, employer_name), and lets board_ref be a
-- column that can change. The other option - deleting the rows a run no longer produces - is wrong
-- here: provider_connector_runs cascades from this table, so a delete throws away the board's check
-- history, and the seed does not own every row in the table (a hand-added connector is not in its
-- inventory, and nothing says a seed may delete it).
--
-- The delete below removes the duplicates the old key left behind, keeping the row that carries
-- health data. It never deletes a row that has runs recorded against it: if two duplicates both
-- have history the ALTER fails and a person decides, which is better than silently losing checks.
DELETE stale
  FROM provider_connectors stale
  JOIN provider_connectors keep
    ON keep.ats_name = stale.ats_name
   AND keep.employer_name <=> stale.employer_name
   AND keep.id <> stale.id
 WHERE stale.ats_name IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM provider_connector_runs r WHERE r.connector_id = stale.id)
   AND (
        (keep.last_checked_at IS NOT NULL AND stale.last_checked_at IS NULL)
     OR (keep.id < stale.id AND (keep.last_checked_at IS NOT NULL) = (stale.last_checked_at IS NOT NULL))
   );

ALTER TABLE provider_connectors
  ADD UNIQUE KEY uq_connector_board_employer (ats_name, employer_name);
