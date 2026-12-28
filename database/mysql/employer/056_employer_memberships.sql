-- Employer seats: a person added to an employer account, and the invitation that gets them in.
--
-- The employer account IS the company. employer_postings.employer_user_id already names it and
-- every employer query keys on it, so a seat needs no second company table - it needs a row that
-- says "this account works for that account, in this role".
--
--   employer_members.role   what the seat may do inside the company. Three words, and the routes
--                           read the same three from backend/lib/employer-membership.js, so there
--                           is one list of what a role means and not a second copy in a template:
--                             owner    everything, including the team
--                             manager  postings and applicant decisions
--                             screener applicant decisions only
--   status 'active'|'removed'  a removal is a tombstone, not a delete. The row keeps saying who
--                           worked here and when they stopped, so a posting or a decision made by
--                           that person can still be attributed after they are gone.
--   UNIQUE (member_user_id) one company per account. An account that wants a second company is a
--                           second account, which is what the product already means by a seat.
--
-- Nothing here deletes work. A posting belongs to the company (employer_postings.employer_user_id)
-- and only records who wrote it (created_by_user_id, added below), so removing the person who wrote
-- it cannot orphan the row: the company keeps the posting and the attribution survives.
CREATE TABLE IF NOT EXISTS employer_members (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  employer_user_id  BIGINT UNSIGNED NOT NULL,
  member_user_id    BIGINT UNSIGNED NOT NULL,
  role              ENUM('owner','manager','screener') NOT NULL DEFAULT 'screener',
  status            ENUM('active','removed') NOT NULL DEFAULT 'active',
  invited_by        BIGINT UNSIGNED NULL,
  joined_at         DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  removed_at        DATETIME        NULL,
  removed_by        BIGINT UNSIGNED NULL,
  updated_at        DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_employer_member (member_user_id),
  KEY ix_employer_members_company (employer_user_id, status),
  CONSTRAINT fk_employer_members_company FOREIGN KEY (employer_user_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT fk_employer_members_member  FOREIGN KEY (member_user_id)   REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT fk_employer_members_invited FOREIGN KEY (invited_by)        REFERENCES accounts (id) ON DELETE SET NULL,
  CONSTRAINT fk_employer_members_removed FOREIGN KEY (removed_by)        REFERENCES accounts (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- An invitation is a one-time link. The token is stored as its sha256, never in the clear, for the
-- same reason app_sessions stores a hash: a copy of this table is not a set of working links.
--
-- No unique key on (employer_user_id, email): a revoked invitation has to be replaceable, so the
-- route revokes the open one for that address when it issues a new one. Two open rows for one
-- address would be two live links, which the route refuses to create.
CREATE TABLE IF NOT EXISTS employer_invitations (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  employer_user_id  BIGINT UNSIGNED NOT NULL,
  email             VARCHAR(255)    NOT NULL,
  role              ENUM('owner','manager','screener') NOT NULL DEFAULT 'screener',
  token_hash        CHAR(64)        NOT NULL,
  invited_by        BIGINT UNSIGNED NULL,
  created_at        DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at        DATETIME        NOT NULL,
  accepted_at       DATETIME        NULL,
  accepted_by       BIGINT UNSIGNED NULL,
  revoked_at        DATETIME        NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_employer_invite_token (token_hash),
  KEY ix_employer_invites_company (employer_user_id, email),
  CONSTRAINT fk_employer_invites_company FOREIGN KEY (employer_user_id) REFERENCES accounts (id) ON DELETE CASCADE,
  CONSTRAINT fk_employer_invites_by      FOREIGN KEY (invited_by)       REFERENCES accounts (id) ON DELETE SET NULL,
  CONSTRAINT fk_employer_invites_accepted FOREIGN KEY (accepted_by)     REFERENCES accounts (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Who wrote a posting. The company owns the row (employer_user_id, unchanged); this only answers
-- "which seat published it", and SET NULL means a closed account leaves the posting attributed to
-- the company alone rather than to a deleted id.
--
-- GUARDED, the way 041_follow_label.sql is. A database whose ledger never recorded this file can
-- already hold the column, and MySQL 8 has no ADD COLUMN IF NOT EXISTS: the column is looked up in
-- information_schema first and the ALTER is prepared only when it is missing, so a second run is a
-- no-op instead of "Duplicate column name".
SET @has_posting_author := (SELECT COUNT(*) FROM information_schema.COLUMNS
                             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employer_postings'
                               AND COLUMN_NAME = 'created_by_user_id');
SET @sql := IF(@has_posting_author = 0,
  'ALTER TABLE employer_postings ADD COLUMN created_by_user_id BIGINT UNSIGNED NULL AFTER employer_user_id, ADD KEY ix_postings_created_by (created_by_user_id), ADD CONSTRAINT fk_postings_created_by FOREIGN KEY (created_by_user_id) REFERENCES accounts (id) ON DELETE SET NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- The same for an applicant decision: the application belongs to the student, the decision belongs
-- to the seat that recorded it. A removal does not take the decision back - it stands, and this says
-- who made it while the account still exists.
SET @has_application_decider := (SELECT COUNT(*) FROM information_schema.COLUMNS
                                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'applications'
                                    AND COLUMN_NAME = 'decided_by_user_id');
SET @sql := IF(@has_application_decider = 0,
  'ALTER TABLE applications ADD COLUMN decided_by_user_id BIGINT UNSIGNED NULL AFTER status, ADD KEY ix_applications_decided_by (decided_by_user_id), ADD CONSTRAINT fk_applications_decided_by FOREIGN KEY (decided_by_user_id) REFERENCES accounts (id) ON DELETE SET NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Every employer account that exists today is the owner of its own company, so the resolver has a
-- row to read from the first request instead of a special case for accounts that predate this file.
INSERT IGNORE INTO employer_members (employer_user_id, member_user_id, role, status)
SELECT a.id, a.id, 'owner', 'active'
  FROM accounts a
 WHERE a.role = 'employer'
   AND (a.status IS NULL OR a.status <> 'deleted');

-- Postings written before this column existed were written by the account that owns them.
UPDATE employer_postings
   SET created_by_user_id = employer_user_id
 WHERE created_by_user_id IS NULL;
