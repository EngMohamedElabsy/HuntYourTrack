-- 033_thread_pair.sql
-- One conversation per pair of accounts.
--
-- Two people who press "start a conversation with each other" at the same moment used to get two
-- conversations: POST /threads always inserted a new thread and never asked whether one already
-- existed between those two accounts. Measured on a running server, five bursts of two simultaneous
-- requests produced five pairs of threads - ids 53/55, 59/61, 65/67, 71/73, 77/79 - so this was the
-- absence of a rule rather than a timing accident, and no amount of retrying would have hidden it.
--
-- The rule needs BOTH halves:
--
--   1. a lookup, so the ordinary second press finds the conversation that exists and appends to it;
--   2. a unique key, so two requests that both look before either inserts cannot both win. A lookup
--      alone still races - that is the whole failure - and the key is what turns the loser's insert
--      into an error the route can recognise and turn into an append.
--
-- pair_key is '<lower id>:<higher id>' for a conversation between two accounts, and NULL for a
-- thread with no participant (a support thread the platform answers). MySQL allows any number of
-- NULLs in a unique index, so support threads are unaffected.
--
-- It is a stored column maintained by the route rather than a generated column over
-- participant_a/participant_b: those two columns carry foreign keys (fk_thread_pa, fk_thread_pb),
-- and 028_application_target_unique.sql records what happens when a generated column is defined
-- over a column with a foreign key on MySQL 8.0.44 - ERROR 1215, the key cannot be added at all.
--
-- Duplicates that already exist: the NEWEST thread of each pair keeps the key and the older ones
-- keep NULL, because a unique index cannot be created over rows that already collide. The older
-- conversations stay readable - they are somebody's history - they simply do not claim the pair.

ALTER TABLE message_threads
  ADD COLUMN pair_key VARCHAR(64) NULL AFTER participant_b;

UPDATE message_threads t
  JOIN (
    SELECT LEAST(participant_a, participant_b) AS lo,
           GREATEST(participant_a, participant_b) AS hi,
           MAX(id) AS keep_id
      FROM message_threads
     WHERE participant_a IS NOT NULL AND participant_b IS NOT NULL
     GROUP BY lo, hi
  ) AS pairs ON pairs.keep_id = t.id
   SET t.pair_key = CONCAT(pairs.lo, ':', pairs.hi);

ALTER TABLE message_threads
  ADD UNIQUE KEY uq_thread_pair (pair_key);
