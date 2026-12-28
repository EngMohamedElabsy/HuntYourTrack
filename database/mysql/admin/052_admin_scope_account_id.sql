-- One name for one thing: admin_scopes.user_id becomes account_id.
--
-- The account table is accounts, the hierarchy column is admin_head_id pointing at accounts.id, the
-- transfer log keys on account_id - and this table alone called the same column user_id, a name it
-- carried from the days when it hung off app_users. The cost is not cosmetic: a query that reads
-- correctly writes to the wrong column, which is how a scope grant went nowhere during the
-- role-grant investigation, and every new reader has to learn the mapping before trusting a join.
--
-- TWO SHAPES, ONE FILE. 001_schema.sql creates admin_scopes with account_id already, so a fresh
-- install has nothing to rename and no fk_admin_scopes_user to drop; a database built before this
-- change has user_id, uq_admin_scope(user_id, scope) and fk_admin_scopes_user. The first version of
-- this file assumed the second shape and failed on the first, which stopped `npm run migrate` on
-- every new deployment. Every statement below is now guarded against information_schema and turns
-- into a no-op when the work is already done, so the file runs on either shape and a retry after a
-- partial failure picks up where it stopped.

-- 1. the old foreign key, only where it exists
SET @has_old_fk := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
   WHERE CONSTRAINT_SCHEMA = DATABASE()
     AND TABLE_NAME = 'admin_scopes'
     AND CONSTRAINT_NAME = 'fk_admin_scopes_user'
     AND CONSTRAINT_TYPE = 'FOREIGN KEY'
);
SET @sql := IF(@has_old_fk > 0,
  'ALTER TABLE admin_scopes DROP FOREIGN KEY fk_admin_scopes_user',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. the column, only where it still carries the old name. Renaming it renames its references in
--    uq_admin_scope too, so the unique key follows without being rebuilt here.
SET @has_old_col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_scopes' AND COLUMN_NAME = 'user_id'
);
SET @sql := IF(@has_old_col > 0,
  'ALTER TABLE admin_scopes CHANGE COLUMN user_id account_id BIGINT UNSIGNED NOT NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. the unique key, by name, wherever it is missing
SET @has_uq := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_scopes' AND INDEX_NAME = 'uq_admin_scope'
);
SET @sql := IF(@has_uq = 0,
  'ALTER TABLE admin_scopes ADD UNIQUE KEY uq_admin_scope (account_id, scope)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. the foreign key under its new name, only where no key on account_id exists yet
SET @has_new_fk := (
  SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'admin_scopes'
     AND COLUMN_NAME = 'account_id'
     AND REFERENCED_TABLE_NAME IS NOT NULL
);
SET @sql := IF(@has_new_fk = 0,
  'ALTER TABLE admin_scopes ADD CONSTRAINT fk_admin_scopes_account FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
