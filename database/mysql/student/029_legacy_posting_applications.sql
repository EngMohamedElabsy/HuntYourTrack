-- A posting application that the legacy endpoint filed is moved into `applications`.
--
-- POST /api/v1/opportunities/apply writes opportunity_applications, whose opportunity_id is a free
-- VARCHAR with no foreign key: a posting id fits there and no read in this project shows it. From
-- now on that endpoint refuses a posting id (410, backend/controllers/opportunities.controller.js)
-- and POST /applications is the one write path for a posting. This moves the rows that already
-- exist, so a read over `applications` is the whole list rather than a partial one.
--
-- The two tables key a person differently: opportunity_applications.user_id is the legacy VARCHAR
-- id (what the `users` view exposes, i.e. accounts.legacy_id), while applications.user_id is
-- accounts.id. account_id is used when the 016_accounts backfill set it, the legacy id otherwise.
-- A row whose account cannot be resolved is left where it is: there is nobody to show it to, and
-- deleting it would destroy the only record of it.
--
-- The status vocabulary is the six values applications accepts; the legacy column is free text and
-- its own default is 'submitted', which is where anything else lands.
--
-- The two tables come from different schema generations, so their text columns carry different
-- collations (opportunity_applications is utf8mb4_unicode_ci, employer_postings and accounts are
-- utf8mb4_0900_ai_ci). Every comparison across them names the collation explicitly; without it
-- MySQL answers "Illegal mix of collations" and the migration stops.
--
-- Check what this migration did, or did not, move:
--   SELECT oa.id, oa.opportunity_id, oa.user_id, oa.account_id
--     FROM opportunity_applications oa JOIN employer_postings p ON p.posting_id = oa.opportunity_id COLLATE utf8mb4_0900_ai_ci
--    WHERE COALESCE(oa.account_id, (SELECT a.id FROM accounts a WHERE a.legacy_id = oa.user_id COLLATE utf8mb4_0900_ai_ci)) IS NULL;

INSERT INTO applications (user_id, target_type, posting_id, status, cover_note, submitted_at)
SELECT COALESCE(oa.account_id, acc.id), 'posting', oa.opportunity_id,
       CASE oa.status
         WHEN 'accepted'    THEN 'accepted'
         WHEN 'rejected'    THEN 'rejected'
         WHEN 'in_review'   THEN 'in_review'
         WHEN 'reviewed'    THEN 'in_review'
         WHEN 'shortlisted' THEN 'in_review'
         WHEN 'withdrawn'   THEN 'withdrawn'
         WHEN 'draft'       THEN 'draft'
         ELSE 'submitted'
       END,
       oa.notes,
       COALESCE(oa.applied_at, CURRENT_TIMESTAMP)
  FROM opportunity_applications oa
  JOIN employer_postings p ON p.posting_id = oa.opportunity_id COLLATE utf8mb4_0900_ai_ci
  LEFT JOIN accounts acc ON acc.legacy_id = oa.user_id COLLATE utf8mb4_0900_ai_ci
 WHERE COALESCE(oa.account_id, acc.id) IS NOT NULL
   AND NOT EXISTS (
     SELECT 1 FROM applications a
      WHERE a.user_id = COALESCE(oa.account_id, acc.id)
        AND a.target_key = CONCAT('posting:', oa.opportunity_id) COLLATE utf8mb4_0900_ai_ci
   );

DELETE oa FROM opportunity_applications oa
  JOIN employer_postings p ON p.posting_id = oa.opportunity_id COLLATE utf8mb4_0900_ai_ci
  LEFT JOIN accounts acc ON acc.legacy_id = oa.user_id COLLATE utf8mb4_0900_ai_ci
 WHERE COALESCE(oa.account_id, acc.id) IS NOT NULL;
