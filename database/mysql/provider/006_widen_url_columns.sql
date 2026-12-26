-- The 8 Dec harvest carries longer canonical URLs than the first schema allowed
-- (some university course pages run past 255 characters). Widen the URL columns
-- instead of truncating a real link.
ALTER TABLE courses     MODIFY enrollment_url VARCHAR(1024) NULL, MODIFY thumbnail_url VARCHAR(1024) NULL;
ALTER TABLE internships MODIFY apply_url      VARCHAR(1024) NULL, MODIFY image_url     VARCHAR(1024) NULL;
ALTER TABLE jobs        MODIFY apply_url      VARCHAR(1024) NULL, MODIFY landed_url    VARCHAR(1024) NULL;
ALTER TABLE providers   MODIFY website        VARCHAR(1024) NULL, MODIFY logo_url      VARCHAR(1024) NULL;
