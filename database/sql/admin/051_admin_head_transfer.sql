-- One primary administrator, enforced by the schema rather than by the application.
--
-- admin_head_id NULL is what makes an account the head: it answers to nobody. Until now nothing
-- in SQL stopped two rows from carrying NULL, so a manual UPDATE or a stray INSERT could leave the
-- platform with two primaries, and every screen that says "heads the admin team" would print it
-- twice. The rule lived only in backend/lib/admin-hierarchy.js and in the one transaction that
-- hands the headship over.
--
-- The index below is over an expression rather than a stored generated column: MySQL refuses a
-- stored generated column on this table because admin_head_id carries a foreign key with
-- ON DELETE SET NULL, and the expression is the same rule without that restriction. It evaluates
-- to 1 for an administrator with no head and NULL for every other row, and a UNIQUE index permits
-- any number of NULLs and only one 1 - so at most one primary can exist, whatever writes the row.
--
-- admin_head_transfers is the record of the handover itself: who held it, who holds it now, who
-- did it, when, and how many sub-admins moved with it. It deliberately carries no foreign keys.
-- This is an audit log: it must survive the deletion of either account, and a cascade would erase
-- the history of a transfer at exactly the moment somebody would want to read it.

ALTER TABLE accounts
  ADD UNIQUE KEY uq_accounts_single_root
    ((CASE WHEN admin_head_id IS NULL AND role = 'admin' THEN 1 ELSE NULL END));

CREATE TABLE IF NOT EXISTS admin_head_transfers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  from_admin_id BIGINT UNSIGNED NULL,
  to_admin_id BIGINT UNSIGNED NOT NULL,
  actor_id BIGINT UNSIGNED NOT NULL,
  moved_sub_admins INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_head_transfers_to (to_admin_id),
  KEY ix_head_transfers_from (from_admin_id),
  KEY ix_head_transfers_actor (actor_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
