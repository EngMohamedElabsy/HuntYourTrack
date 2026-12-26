-- completion_verifications.user_id was a VARCHAR(64) pointing at the legacy
-- `users` table. Nothing writes that table any more: registration inserts
-- app_users (backend/routes/auth.api.routes.js:55,137) and the session table the
-- API authenticates against references app_users too. So every verification
-- write for a real account failed its foreign key, and the controller swallowed
-- the error, which is why nobody noticed.
--
-- The DELETE below cannot lose anything a person could see: nothing in the
-- codebase selects from this table, and no row could have been written for a
-- signed-in account while the foreign key pointed at an empty table.
DELETE FROM completion_verifications;

ALTER TABLE completion_verifications DROP FOREIGN KEY fk_verif_user;
ALTER TABLE completion_verifications MODIFY user_id BIGINT UNSIGNED NOT NULL;
ALTER TABLE completion_verifications ADD CONSTRAINT fk_verif_user
  FOREIGN KEY (user_id) REFERENCES app_users (id) ON DELETE CASCADE;
