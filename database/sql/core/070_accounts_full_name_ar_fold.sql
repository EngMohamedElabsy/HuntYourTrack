-- 070_accounts_full_name_ar_fold.sql
-- هناء is not found by هنا, and عبد الله is not found by عبدالله.
--
-- Measured on a copy of the demo-state database, signed in as a seeded student, through
-- GET /api/v1/people on the tree before this file existed:
--
--   هناء فتحي  -> 1 result        هنا فتحي  -> 0 results
--   عبد الله   -> 1 result        عبدالله   -> 0 results
--
-- while the spellings the fold already knew kept matching (أحمد/احمد, سلمى/سلمي, فاطمة/فاطمه). So
-- the rule is right about the letters it carries and wrong about two things a name can also carry:
--
--   the standalone hamza   ء is a letter on the line, not a seat for one. هناء and هنا are one
--                          name typed two ways, and no fold removed the ء.
--   the space in a name    عبد الله and عبدالله are one name. 055 collapsed a run of whitespace to
--                          a single space, which keeps عبد الله and عبدالله apart for good.
--
-- WHY THIS IS A MIGRATION AND NOT A CODE CHANGE. The search compares the folded query term
-- (backend/lib/arabic-names.js) to accounts.full_name_ar_norm, which the DATABASE derives from
-- accounts.full_name_ar. Change only the module and the two sides fold differently: a term folded
-- one way cannot match a column folded another, and the search would stop finding names it finds
-- today. The expression is rebuilt here, in the same patch as the module, and
-- tests/arabic-name-search.test.js holds the two against each other so they cannot drift.
--
-- THE COLUMN IS REBUILT IN PLACE. app_users is a view over accounts that selects
-- full_name_ar_norm, so the column is not dropped and re-added: MODIFY COLUMN keeps its name, the
-- view keeps working, and MySQL re-derives the stored value of every row from the name it holds.
-- A row written before this file existed is therefore folded by the new rule without anybody
-- touching the row.
--
-- GUARDED, the way 041_follow_label.sql guards its ALTER. A database that already holds the column
-- (every database that ran 055) takes the MODIFY; one whose ledger never recorded 055, which a
-- ledger keyed on the file name can do, takes the ADD. Each statement is prepared only for the
-- case it fits, and a second run of either is a no-op.
--
-- The expression carries two dozen single-quoted literals inside a prepared string, so every quote
-- in it is doubled. The doubling is generated from the fold table rather than typed: one missed
-- quote would half-apply this on the database the demo runs from.

-- The name column itself, in case 055 never ran here.
SET @has_full_name_ar := (SELECT COUNT(*) FROM information_schema.COLUMNS
                           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'accounts'
                             AND COLUMN_NAME = 'full_name_ar');
SET @sql := IF(@has_full_name_ar = 0,
  'ALTER TABLE accounts ADD COLUMN full_name_ar VARCHAR(150) NULL AFTER full_name',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_full_name_ar_norm := (SELECT COUNT(*) FROM information_schema.COLUMNS
                                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'accounts'
                                  AND COLUMN_NAME = 'full_name_ar_norm');

-- The column is there: rebuild every stored value from the corrected expression.
SET @sql := IF(@has_full_name_ar_norm > 0,
  'ALTER TABLE accounts MODIFY COLUMN full_name_ar_norm VARCHAR(150) GENERATED ALWAYS AS (NULLIF(TRIM(REGEXP_REPLACE(LOWER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(full_name_ar, ''أ'', ''ا''), ''إ'', ''ا''), ''آ'', ''ا''), ''ٱ'', ''ا''), ''ى'', ''ي''), ''ئ'', ''ي''), ''ؤ'', ''و''), ''ء'', ''''), ''ة'', ''ه''), ''ـ'', ''''), ''ً'', ''''), ''ٌ'', ''''), ''ٍ'', ''''), ''َ'', ''''), ''ُ'', ''''), ''ِ'', ''''), ''ّ'', ''''), ''ْ'', ''''), ''ٰ'', ''''), ''ٓ'', ''''), ''ٔ'', ''''), ''ٕ'', '''')), ''[[:space:]]+'', '''')), '''')) STORED',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- The column is not there: add it, with the corrected expression rather than the old one.
SET @sql := IF(@has_full_name_ar_norm = 0,
  'ALTER TABLE accounts ADD COLUMN full_name_ar_norm VARCHAR(150) GENERATED ALWAYS AS (NULLIF(TRIM(REGEXP_REPLACE(LOWER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(full_name_ar, ''أ'', ''ا''), ''إ'', ''ا''), ''آ'', ''ا''), ''ٱ'', ''ا''), ''ى'', ''ي''), ''ئ'', ''ي''), ''ؤ'', ''و''), ''ء'', ''''), ''ة'', ''ه''), ''ـ'', ''''), ''ً'', ''''), ''ٌ'', ''''), ''ٍ'', ''''), ''َ'', ''''), ''ُ'', ''''), ''ِ'', ''''), ''ّ'', ''''), ''ْ'', ''''), ''ٰ'', ''''), ''ٓ'', ''''), ''ٔ'', ''''), ''ٕ'', '''')), ''[[:space:]]+'', '''')), '''')) STORED AFTER full_name_ar',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- The view is re-created after the rebuild so a database that somehow lost it gets it back, and so
-- the projection is written down in the file that last changed the column it carries.
CREATE OR REPLACE VIEW app_users AS
SELECT id, uuid, username, email, password_hash, full_name, full_name_ar, full_name_ar_norm,
       role, faculty, department, avatar_url, bio, country, provider_slug, admin_head_id,
       email_verified, status, created_at, updated_at, last_login_at
  FROM accounts;
