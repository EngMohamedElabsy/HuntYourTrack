-- The account that registered a company is that company's first owner seat.
--
-- 056_employer_memberships.sql backfilled a seat for every employer account that existed when it
-- ran. An employer account created after that - the seed, or a registration with role employer -
-- got no row at all. Nothing broke visibly, because backend/lib/employer-membership.js falls back
-- to "its own company, owner" for an employer with no row; what broke quietly is the team screen,
-- which read its list from employer_members and showed an empty team, with counts.members at 0,
-- to the person who owns the account.
--
-- The fallback stays: it covers the moment between an insert and the read that follows it, and an
-- account whose seat row is missing for any other reason still works. This migration is what puts
-- the row there for the accounts that already exist.
--
-- Idempotent, and deliberately conservative: an account that holds a seat of ANY status is left
-- alone, so a seat somebody removed is not resurrected by a second run. The seed and the
-- registration route write the row from now on (ensureOwnerSeat in
-- backend/lib/employer-membership.js), which is what covers accounts created after this file ran.
INSERT INTO employer_members (employer_user_id, member_user_id, role, status, joined_at)
SELECT a.id, a.id, 'owner', 'active', a.created_at
  FROM accounts a
 WHERE a.role = 'employer'
   AND a.status <> 'deleted'
   AND NOT EXISTS (SELECT 1 FROM employer_members m WHERE m.member_user_id = a.id);

-- 'closed' joins the application vocabulary: the state of an application whose posting was taken
-- down by the company's own account being deleted. It is not 'rejected' - nobody read it - and not
-- 'withdrawn' - the student did not withdraw. The admin console's delete closes the applications it
-- would otherwise leave waiting for ever (backend/routes/admin.api.routes.js), and the student's
-- list already prints the word "Closed" for it (frontend/js/labels.js).
--
-- MODIFY is idempotent: running this again with the same definition changes nothing.
ALTER TABLE applications
  MODIFY status ENUM('draft','submitted','in_review','accepted','rejected','withdrawn','closed')
    NOT NULL DEFAULT 'submitted';
