-- 043_profile_publications_replaced_by.sql
-- A link that was replaced, told apart from a link that was switched off - without giving up the
-- database's own guarantee that an account has one live link.
--
-- Publishing used to overwrite the account's row in place (ON DUPLICATE KEY on
-- uq_publication_account), so a student who published twice destroyed the id a company was already
-- holding: the old link answered 404 and the page told its holder the student had switched it off.
-- The retired row now survives, pointing at the link that replaced it.
--
-- Three things this file gets right that the first draft did not:
--
--   1. uq_publication_account is the only index standing under fk_publications_account, so dropping
--      it first is refused with ERROR 1553 and the migrate dies on its first statement. The
--      composite index on (account_id, revoked_at) is added before the key is dropped, so the
--      foreign key always has an index to stand on.
--   2. "One live link per account" stays a rule the database enforces. live_account_id is a stored
--      generated column holding account_id while the row is live and NULL once it is retired, and
--      the unique key on it is what refuses a second live row. A unique index allows any number of
--      NULLs, so retired rows never collide.
--   3. Every statement is guarded against information_schema, so a run that fails partway can be
--      run again: the retry skips what already landed instead of dying on "Duplicate column name"
--      and leaving a database only a person with a shell can fix.
-- ============================================================================

-- IF THIS DATABASE ALREADY HOLDS TWO LIVE ROWS FOR ONE ACCOUNT
-- The unique key below cannot be added while that is true: it fails with "Duplicate entry ... for
-- key 'uq_publication_live'" and the run stops before it is recorded. That state is only reachable
-- if uq_publication_account was dropped by hand, because while it exists a second row for an
-- account is refused even when the first one is revoked. Check before running this file:
--
--   SELECT account_id, COUNT(*) AS live_rows FROM profile_publications
--    WHERE revoked_at IS NULL GROUP BY account_id HAVING live_rows > 1;
--
-- If that returns rows, run this first. It deletes nothing: the newest live row survives (ties
-- broken by the larger id, so the choice is deterministic) and the rest are retired pointing at
-- the survivor, which is the "this link was replaced" answer this file exists to give. Proved on a
-- database holding two accounts with two live rows each: after it, one live row per account, no
-- row lost.
--
--   UPDATE profile_publications p
--   JOIN (
--     SELECT account_id, id FROM (
--       SELECT account_id, id,
--              ROW_NUMBER() OVER (PARTITION BY account_id ORDER BY published_at DESC, id DESC) AS rn
--         FROM profile_publications WHERE revoked_at IS NULL
--     ) r WHERE r.rn = 1
--   ) k ON k.account_id = p.account_id
--   SET p.revoked_at = CURRENT_TIMESTAMP, p.replaced_by = k.id
--   WHERE p.revoked_at IS NULL AND p.id <> k.id;

-- 1. an index for the foreign key, before the unique key under it goes
SET @has_ix := (SELECT COUNT(*) FROM information_schema.STATISTICS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_publications'
                   AND INDEX_NAME = 'ix_publication_account');
SET @sql := IF(@has_ix = 0,
  'ALTER TABLE profile_publications ADD KEY ix_publication_account (account_id, revoked_at)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. the id of the link that replaced this one
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_publications'
                    AND COLUMN_NAME = 'replaced_by');
SET @sql := IF(@has_col = 0,
  'ALTER TABLE profile_publications ADD COLUMN replaced_by CHAR(22) NULL AFTER revoked_at',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. one live row per account, enforced here rather than by the publish being lucky
SET @has_live := (SELECT COUNT(*) FROM information_schema.COLUMNS
                   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_publications'
                     AND COLUMN_NAME = 'live_account_id');
SET @sql := IF(@has_live = 0,
  'ALTER TABLE profile_publications ADD COLUMN live_account_id BIGINT UNSIGNED GENERATED ALWAYS AS (IF(revoked_at IS NULL, account_id, NULL)) VIRTUAL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_live_ix := (SELECT COUNT(*) FROM information_schema.STATISTICS
                      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_publications'
                        AND INDEX_NAME = 'uq_publication_live');
SET @sql := IF(@has_live_ix = 0,
  'ALTER TABLE profile_publications ADD UNIQUE KEY uq_publication_live (live_account_id)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. last, the key that used to mean the same thing for every row, live or retired
SET @has_uq := (SELECT COUNT(*) FROM information_schema.STATISTICS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_publications'
                   AND INDEX_NAME = 'uq_publication_account');
SET @sql := IF(@has_uq > 0,
  'ALTER TABLE profile_publications DROP INDEX uq_publication_account',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
