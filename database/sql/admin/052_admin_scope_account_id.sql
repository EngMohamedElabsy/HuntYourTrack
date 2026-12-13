-- One name for one thing: admin_scopes.user_id becomes account_id.
--
-- The account table is accounts, the hierarchy column is admin_head_id pointing at accounts.id, the
-- transfer log keys on account_id - and this table alone called the same column user_id, a name it
-- carried from the days when it hung off app_users. The cost is not cosmetic: a query that reads
-- correctly writes to the wrong column, which is exactly how a scope grant went nowhere during the
-- role-grant investigation, and every new reader has to learn the mapping before they can trust a
-- join.
--
-- The rename keeps the constraint, the unique key and both foreign keys, renamed to match, so the
-- schema reads as one vocabulary: uq_admin_scope (account_id, scope), fk_admin_scopes_account and
-- fk_admin_scopes_grant.

ALTER TABLE admin_scopes
  DROP FOREIGN KEY fk_admin_scopes_user;

ALTER TABLE admin_scopes
  CHANGE COLUMN user_id account_id BIGINT UNSIGNED NOT NULL,
  DROP INDEX uq_admin_scope,
  ADD UNIQUE KEY uq_admin_scope (account_id, scope),
  ADD CONSTRAINT fk_admin_scopes_account FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE;
