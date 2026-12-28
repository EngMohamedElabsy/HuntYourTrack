-- A logo is a picture, not a short string. Since the avatar upload shipped, avatar_url has held
-- a data URL, and VARCHAR(512) cannot hold one: a 160px JPEG is several thousand characters of
-- base64. On MySQL the save failed at the column, the account kept an empty avatar, and the page
-- said "saved permanently" anyway. MEDIUMTEXT is the smallest type that holds a real logo.
--
-- accounts is the table. app_users is a VIEW over it (016_accounts.sql, redefined by
-- 025_account_status.sql), and ALTER TABLE on a view fails with "is not BASE TABLE", which stops
-- the migration runner before it records anything. Widening the table is what the view reads.
ALTER TABLE accounts MODIFY COLUMN avatar_url MEDIUMTEXT NULL;
