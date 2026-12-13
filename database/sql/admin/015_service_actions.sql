-- Every control an admin pressed on a service, and what came of it.
--
-- The page shows this record instead of a toast: who asked, when, what was asked, what happened,
-- how long it took, and the measured latency of the probe that followed. A restart that has not
-- been probed yet is recorded as restarting, never as restarted.
CREATE TABLE IF NOT EXISTS service_actions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  service VARCHAR(40) NOT NULL,
  action VARCHAR(20) NOT NULL,
  requested_by BIGINT UNSIGNED NULL,
  requested_by_email VARCHAR(190) NULL,
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at DATETIME NULL,
  duration_ms INT NULL,
  outcome VARCHAR(20) NOT NULL,
  detail VARCHAR(400) NULL,
  probe_latency_ms INT NULL,
  probe_ok TINYINT(1) NULL,
  PRIMARY KEY (id),
  KEY idx_service_actions_service (service, requested_at),
  KEY idx_service_actions_outcome (outcome)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
