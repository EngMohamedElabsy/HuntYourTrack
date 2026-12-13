-- 040_provider_connector_duplicate_index.sql
--
-- provider_connectors carries one rule twice: 011_provider_connectors created
-- UNIQUE KEY uq_provider_connector (provider_id), and 023_connector_feed_kind added
-- UNIQUE KEY uq_provider_connectors_provider (provider_id) on the same column. MySQL keeps
-- both because the second ALTER named a new key and could not see that the rule already held.
--
-- Two identical unique keys are two B-trees written on every insert and two names for one
-- rule. The damage is in what happens next: a later migration that drops uq_provider_connector
-- to loosen the rule would take one name away and leave the rule standing under the other,
-- so the change would look applied and do nothing. The rule is one connector row per provider,
-- so one key keeps it and the copy goes.
--
-- Which one survives: the older name, uq_provider_connector, because it is the one 011 wrote
-- and the one a reader of the migrations meets first.
--
-- Written to be safe to run twice and safe on a database that never had the copy: the
-- information_schema check turns a missing index into a statement that does nothing, because
-- MySQL has no DROP INDEX IF EXISTS and this file has to survive a reset on any copy.
SET @drop_duplicate_index := (
  SELECT IF(
    COUNT(*) > 0,
    'ALTER TABLE provider_connectors DROP INDEX uq_provider_connectors_provider',
    'SELECT 1'
  )
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'provider_connectors'
    AND index_name = 'uq_provider_connectors_provider'
);
PREPARE drop_duplicate_index FROM @drop_duplicate_index;
EXECUTE drop_duplicate_index;
DEALLOCATE PREPARE drop_duplicate_index;
