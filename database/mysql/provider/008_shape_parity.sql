-- 008_shape_parity.sql
-- Make the relational store a faithful projection of the shipped dataset, so that
-- GET /api/v1/data/<file> can answer with the same values the JSON files carry.
--
--  * verified_at keeps milliseconds: the dataset writes ISO strings with .mmm
--  * courses.is_free may be NULL: 5,895 rows carry null, not false
--  * skills keep the order the dataset lists them in
--  * courses keep the provider listing that provider-courses.json partitions on
--    (it is not the course's own provider name: 7 providers would lose their
--    courses otherwise)
--  * opportunities keep the dataset's own id (14 upstream ids repeat in the file)
--    plus the three optional fields only some rows carry
--  * providers keep the dataset's row order (the home page strip shows the first 24)

ALTER TABLE courses
  MODIFY verified_at DATETIME(3) NULL,
  MODIFY is_free     TINYINT(1)   NULL,
  ADD COLUMN listing_slug     VARCHAR(160) NULL AFTER provider_name,
  ADD COLUMN listing_position INT NOT NULL DEFAULT 0,
  -- the order this record's own keys appear in inside the dataset file
  ADD COLUMN field_order      VARCHAR(400) NULL,
  -- the dataset's timestamp string verbatim: 5,895 courses carry a date only
  -- ("2026-12-08") and 1,981 carry a full ISO instant with milliseconds
  ADD COLUMN verified_at_text VARCHAR(40) NULL;

ALTER TABLE internships
  MODIFY verified_at DATETIME(3) NULL,
  ADD COLUMN dataset_id               VARCHAR(140) NULL AFTER external_id,
  ADD COLUMN vcode                    VARCHAR(191) NULL,
  ADD COLUMN harvest_track            VARCHAR(120) NULL,
  ADD COLUMN local_fallback_thumbnail VARCHAR(700) NULL,
  ADD COLUMN field_order              VARCHAR(400) NULL,
  ADD COLUMN verified_at_text         VARCHAR(40) NULL;

ALTER TABLE providers
  ADD COLUMN dataset_position INT NOT NULL DEFAULT 0;

ALTER TABLE course_skills     ADD COLUMN position INT NOT NULL DEFAULT 0;
ALTER TABLE internship_skills ADD COLUMN position INT NOT NULL DEFAULT 0;
ALTER TABLE job_skills        ADD COLUMN position INT NOT NULL DEFAULT 0;
