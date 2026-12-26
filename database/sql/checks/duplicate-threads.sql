-- checks/duplicate-threads.sql
-- Run this before migration 034. It answers one question and nothing else: on this database, is the
-- doubling a conversation that was created twice, or one conversation holding the same words twice?
--
-- The two answers have different fixes and only one of them is a migration:
--
--   A. two or more threads for one person with the same subject, their pair_key NULL and one
--      'platform:<id>' key among them  -> the pair key was never backfilled for threads with no
--      second account, so POST /threads could not find the conversation that already existed and
--      created a new one. Migration 034 is the fix.
--
--   B. one thread holding two identical messages  -> the composer sent twice. No migration; the
--      fault is in the press handler, and the fix belongs there.
--
-- Read-only. It writes nothing and can be run while the site is up.

-- 1. Threads with no second account, grouped the way the route keys them.
SELECT
  t.created_by,
  u.email                                   AS created_by_email,
  t.subject,
  COUNT(*)                                  AS threads,
  GROUP_CONCAT(t.id ORDER BY t.id)          AS thread_ids,
  GROUP_CONCAT(IFNULL(t.pair_key, 'NULL') ORDER BY t.id) AS pair_keys,
  SUM(t.message_count)                      AS messages_across_them
FROM message_threads t
LEFT JOIN app_users u ON u.id = t.created_by
WHERE t.participant_b IS NULL
GROUP BY t.created_by, u.email, t.subject
HAVING COUNT(*) > 1
ORDER BY threads DESC, t.created_by;

-- 2. The same words twice inside one thread: a thread whose messages contain two rows with the same
--    sender and the same body within the same minute. This is answer B.
SELECT
  m.thread_id,
  m.sender_id,
  LEFT(m.body, 60)                          AS body_start,
  COUNT(*)                                  AS copies,
  MIN(m.created_at)                         AS first_at,
  MAX(m.created_at)                         AS last_at
FROM messages m
GROUP BY m.thread_id, m.sender_id, LEFT(m.body, 60), DATE_FORMAT(m.created_at, '%Y-%m-%d %H:%i')
HAVING COUNT(*) > 1
ORDER BY copies DESC, m.thread_id;

-- 3. The shape of the whole table, so the answer is not read out of context: how many threads have
--    a key, how many do not, and which of the ones without a key are support threads (participant_b
--    NULL) rather than the older half of a pair that 033 deliberately left unkeyed.
SELECT
  CASE
    WHEN pair_key IS NOT NULL THEN 'keyed'
    WHEN participant_b IS NULL THEN 'support, no key'
    ELSE 'pair, older half left unkeyed by 033'
  END                                        AS kind,
  COUNT(*)                                   AS threads
FROM message_threads
GROUP BY kind;
