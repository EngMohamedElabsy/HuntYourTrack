-- The verification pass: what was checked, against which page, and what the page said.
--
-- A record in the catalogue is a claim about something that lives on someone else's site: this
-- course exists, that posting is open. A verification run fetches the record's own page and looks
-- for the record's own title in it. Nothing here is inferred from a feed answering, and nothing is
-- marked verified that was not fetched.
--
-- status is the whole answer:
--   ok        the page answered 200 and carried the record's title
--   mismatch  the page answered 200 and did not carry the title (the record may be stale)
--   missing   the page answered 404 or 410
--   error     the page did not answer, timed out, or answered something other than 200/404/410
--
-- findings holds what was compared, in a shape a reader can check: the url fetched, the final url
-- after redirects, the http status, the title that was looked for and the page's own <title>.
-- A run row records the totals so a nightly job can be judged without reading every record.

CREATE TABLE IF NOT EXISTS verification_runs (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  started_at    DATETIME        NOT NULL,
  finished_at   DATETIME        NULL,
  -- the source this run covered, or null when it covered every source
  source_key    VARCHAR(80)     NULL,
  records_total INT UNSIGNED    NOT NULL DEFAULT 0,
  checked       INT UNSIGNED    NOT NULL DEFAULT 0,
  ok_count      INT UNSIGNED    NOT NULL DEFAULT 0,
  mismatch_count INT UNSIGNED   NOT NULL DEFAULT 0,
  missing_count INT UNSIGNED    NOT NULL DEFAULT 0,
  error_count   INT UNSIGNED    NOT NULL DEFAULT 0,
  status        ENUM('ok','partial','failed','running') NOT NULL DEFAULT 'running',
  note          VARCHAR(500)    NULL,
  PRIMARY KEY (id),
  KEY ix_verification_run_started (started_at),
  KEY ix_verification_run_source (source_key, started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS record_verifications (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  run_id       BIGINT UNSIGNED NOT NULL,
  -- what was checked: a catalogue course or a live job posting
  record_kind  ENUM('course','job') NOT NULL,
  record_id    BIGINT UNSIGNED NOT NULL,
  source_key   VARCHAR(80)     NOT NULL,
  url          VARCHAR(1000)   NOT NULL,
  checked_at   DATETIME        NOT NULL,
  status       ENUM('ok','mismatch','missing','error') NOT NULL,
  http_status  INT             NULL,
  -- the url the fetch ended on, after redirects; a record that now lives somewhere else is a fact
  landed_url   VARCHAR(1000)   NULL,
  findings     JSON            NULL,
  PRIMARY KEY (id),
  KEY ix_record_verification_record (record_kind, record_id, checked_at),
  KEY ix_record_verification_run (run_id, status),
  CONSTRAINT fk_record_verification_run FOREIGN KEY (run_id) REFERENCES verification_runs (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
