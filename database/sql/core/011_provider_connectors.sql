-- One row per provider: how we can read its data, and one row per attempt to read it.
--
-- The inventory is only worth having if it is honest about what we cannot reach, so a
-- provider with no known source still gets a row, of type 'unknown', carrying the reason.
--
-- One row per provider, not one per source. The question the registry answers for a course
-- provider is "where do this provider's courses come from", and a provider covered by its own
-- site and by a platform catalogue at once is one provider with one answer, 'both'. The ATS
-- board such a provider also runs is a column on that row (ats_name, board_ref), not a second
-- row: a vendor row per ATS (greenhouse, lever, ...) would say nothing about any provider.
--
-- A board whose employer is not a course provider still belongs in the registry, because it is
-- a data source the project reads every night. Those rows carry connector_type 'ats', a null
-- provider_id and the employer's name, so the board is recorded without inventing a provider.
--
-- Nothing here stores a credential: secret_ref is the NAME of a secret kept outside the
-- database, and there is no column a key could be pasted into.

CREATE TABLE IF NOT EXISTS provider_connectors (
  id                   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  -- null only on an 'ats' row whose employer is not in the providers table
  provider_id          BIGINT UNSIGNED NULL,
  -- the coverage record's own vocabulary: platform-partner, provider-site (site-crawl), both;
  -- 'ats' for an employer board with no course source; 'unknown' when there is no source at all
  connector_type       ENUM('platform-partner','site-crawl','both','ats','unknown') NOT NULL DEFAULT 'unknown',
  -- the employer the board belongs to, kept even when provider_id is null
  employer_name        VARCHAR(160)    NULL,
  -- which ATS the board belongs to (greenhouse, lever, smartrecruiters, workable, ashby, recruitee)
  ats_name             VARCHAR(40)     NULL,
  -- the board or slug that identifies the employer on that source
  board_ref            VARCHAR(160)    NULL,
  -- the name of a secret held outside this database; never the secret itself
  secret_ref           VARCHAR(160)    NULL,
  -- non-secret settings only: endpoint, page size, the harvest's own note about this source
  config               JSON            NULL,
  enabled              TINYINT(1)      NOT NULL DEFAULT 1,
  last_checked_at      DATETIME        NULL,
  last_status          ENUM('ok','partial','failed') NULL,
  last_error           VARCHAR(500)    NULL,
  consecutive_failures INT UNSIGNED    NOT NULL DEFAULT 0,
  next_check_at        DATETIME        NULL,
  -- for connector_type 'unknown': why we have no source, in one sentence
  unknown_reason       VARCHAR(200)    NULL,
  created_at           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  -- one row per provider; MySQL allows many nulls, which is what the employer-only rows need
  UNIQUE KEY uq_provider_connector (provider_id),
  -- one row per board, whichever kind of row it sits on
  UNIQUE KEY uq_connector_board (ats_name, board_ref),
  KEY ix_connector_type (connector_type),
  KEY ix_connector_next_check (next_check_at),
  KEY ix_connector_status (last_status, consecutive_failures),
  CONSTRAINT fk_connector_provider FOREIGN KEY (provider_id) REFERENCES providers (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS provider_connector_runs (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  connector_id BIGINT UNSIGNED NOT NULL,
  started_at   DATETIME        NOT NULL,
  finished_at  DATETIME        NULL,
  status       ENUM('ok','partial','failed') NOT NULL,
  items_found  INT UNSIGNED    NOT NULL DEFAULT 0,
  error        VARCHAR(500)    NULL,
  PRIMARY KEY (id),
  KEY ix_connector_run_started (connector_id, started_at),
  CONSTRAINT fk_run_connector FOREIGN KEY (connector_id) REFERENCES provider_connectors (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
