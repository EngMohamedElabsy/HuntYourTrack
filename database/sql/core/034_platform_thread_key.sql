-- 034_platform_thread_key.sql
-- One conversation per person with the platform, and it MUST run after 033.
--
-- 033 gave a conversation between two accounts a key ('<lower id>:<higher id>') and a unique index
-- over it. A conversation with the platform has no second account: participant_b is NULL, and MySQL
-- allows any number of NULLs in a unique index, so 033's index constrains none of them. That is the
-- hole a student fell into by pressing Send, thinking of one more thing, and pressing Send again -
-- two conversations with Platform Admin, both titled "Message to the HuntYourTrack team", one
-- second apart. The route now writes 'platform:<participant_a>' for those threads, so new traffic is
-- covered by the same index and the same lookup as an account pair; this file closes the rows that
-- already existed.
--
-- THE ORDER IS NOT NEGOTIABLE:
--
--   1. Any duplicate threads in the database must be merged FIRST. Two platform threads for the
--      same participant_a both want the key 'platform:<id>', so this UPDATE will hit
--      uq_thread_pair and fail the migration. That failure is correct - it is the index refusing to
--      let two conversations claim one person - but it must be EXPECTED rather than discovered, and
--      it must not be "fixed" by deleting a row without reading what is in it. A merge moves
--      messages; a delete loses them.
--   2. Then this statement.
--   3. Then the index is trusted to hold the rule.
--
-- It only touches rows with no key of their own, so it is safe to run on a database where the route
-- has already written some keys: those keep what they have.
--
-- No schema change, so the ERD is unchanged by this file; it is data, not structure.

UPDATE message_threads
   SET pair_key = CONCAT('platform:', participant_a)
 WHERE participant_b IS NULL
   AND pair_key IS NULL
   AND participant_a IS NOT NULL;
