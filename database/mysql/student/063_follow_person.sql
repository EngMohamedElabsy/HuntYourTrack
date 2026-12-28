-- Person follows keep the directory UUID in track_slug, within their own target-key namespace.
-- Existing provider, track and company keys are unchanged.
ALTER TABLE follows MODIFY COLUMN entity_type ENUM('provider','track','company','person') NOT NULL;
