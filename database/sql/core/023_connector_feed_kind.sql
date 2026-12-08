-- A connector row says which kind of jobs source it is, not only whether it has one.
--
-- A board is an employer's own ATS board: it carries a board_ref, and a check compares that
-- reference with the id the posting's own apply URL carries. A search feed ships postings with no
-- employer board behind them - Amazon.jobs is the one that exists today - so its URLs carry a job
-- id and no board at all. Before this migration the only way to record that Amazon ships 25
-- postings was to call its row a board it does not have, or to leave it 'unknown', which reads as
-- "no source at all" and made the connector test disagree with the seed.
--
-- feed_kind is NULL for a provider nothing ships postings from, so the three states are explicit:
-- no jobs source, a board, a search feed. feed_ref holds the search feed's own identity, because
-- there is no per-employer board id to put there.
--
-- The unique key on provider_id is the "one row per provider" rule moved into the schema. The
-- upsert's other key is (ats_name, employer_name), and a provider row whose ats_name goes from NULL
-- to 'amazon' matches neither that key nor itself, so without this key the seed would add a second
-- row for a provider that already has one. MySQL allows many NULLs in a unique key, so the employer
-- rows, which have no provider, are unaffected.
ALTER TABLE provider_connectors
  ADD COLUMN feed_kind ENUM('board','search_feed') NULL AFTER ats_name,
  ADD COLUMN feed_ref  VARCHAR(160) NULL AFTER board_ref,
  ADD UNIQUE KEY uq_provider_connectors_provider (provider_id);
