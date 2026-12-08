-- One row per source: the thing that has terms, not the provider.
--
-- A provider is a place the catalogue knows about. A source is where a record actually came from,
-- and whose terms decide whether we may show it. Those are different questions and they have
-- different answers: the two provider connectors state their terms in code (spec().terms), the
-- employer ATS boards state none anywhere in this repository, and the platform catalogue and the
-- site crawl are sources with no licence on file at all.
--
-- licence_status is a three-state answer on purpose. 'unknown' means nobody has read the source's
-- terms and put them on file. It is not a quiet 'licensed', and nothing may present it as one:
-- the admin shows it as unknown, and the reason column says why.
--
-- terms_display holds the sentence we may show a reader, taken from the source's own terms, with
-- terms_url pointing at those terms and terms_checked_at saying when they were read. A licence
-- name with no terms beside it is a claim without a source, so the two are filled together or
-- not at all.

CREATE TABLE IF NOT EXISTS connector_sources (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  -- the connector's own name (mit-ocw, openlearn-dataset) or the ATS system (greenhouse)
  source_key        VARCHAR(80)     NOT NULL,
  label             VARCHAR(160)    NOT NULL,
  kind              ENUM('platform-partner','ats','site-crawl','manual') NOT NULL,
  licence_status    ENUM('licensed','unlicensed','unknown') NOT NULL DEFAULT 'unknown',
  licence_name      VARCHAR(160)    NULL,
  licence_url       VARCHAR(500)    NULL,
  -- what we may display, in the source's own words; null when no terms are on file
  terms_display     TEXT            NULL,
  terms_url         VARCHAR(500)    NULL,
  terms_checked_at  DATE            NULL,
  -- how many records in the catalogue came from this source; null means not counted yet, which is
  -- a different answer from zero
  records_pulled    INT UNSIGNED    NULL,
  last_check_at     DATETIME        NULL,
  last_check_status ENUM('ok','partial','failed','unknown') NOT NULL DEFAULT 'unknown',
  -- why the licence is unknown, in the words a reader needs
  unknown_reason    VARCHAR(255)    NULL,
  created_at        TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_connector_source (source_key),
  KEY ix_connector_source_licence (licence_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
