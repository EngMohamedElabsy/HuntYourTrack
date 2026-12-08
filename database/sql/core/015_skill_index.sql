-- The 80-skill index the site ships, as its own table.
--
-- It was the last data file written by hand: frontend/data/skill-courses.json listed
-- 80 skills with one best course each, while the catalogue only carries skills on 625
-- course rows across 26 distinct skills. Rebuilding the file from course_skills alone
-- would have replaced 80 skills with 26 and lost the list, so the file was imported
-- once as a seeded source (database/registry/skill-list.json) and the export now
-- writes it from here. The published values are stored as published, because the
-- counts and ratings were computed against the catalogue as it stood when each skill
-- was chosen, and re-deriving them would change the file rather than reproduce it.
CREATE TABLE IF NOT EXISTS skill_index (
  skill         VARCHAR(160)    NOT NULL,
  position      INT             NOT NULL,
  published_id  VARCHAR(255)    NOT NULL,
  title         VARCHAR(400)    NOT NULL,
  provider      VARCHAR(255)    NOT NULL DEFAULT '',
  url           VARCHAR(1000)   NOT NULL,
  is_free       TINYINT(1)      NULL,
  rating        DECIMAL(3,2)    NULL,
  courses_count INT             NOT NULL DEFAULT 0,
  source        VARCHAR(32)     NOT NULL DEFAULT 'file',
  PRIMARY KEY (skill),
  KEY ix_skill_index_position (position)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
