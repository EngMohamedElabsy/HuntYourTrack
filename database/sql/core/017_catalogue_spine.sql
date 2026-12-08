-- 017_catalogue_spine.sql
-- The columns the shipped catalogue needs before it can be rebuilt from here.
--
-- Until this migration the catalogue could only travel one way. The shipped
-- course record carries fields no column held (source_url, freeCheckedAt, and
-- the source's own keys: topics, courseNumber, asTaughtIn, license and its
-- companions, type, credit, subject), and it distinguishes three states the
-- schema flattened into one: null (the source published nothing), "" (it
-- published an empty string) and a value. rating DECIMAL(3,2) cannot hold "",
-- so 1,500 rows came back as 0 or null and the file could not be reproduced.
--
-- What is added, and why each one is data rather than decoration:
--   description_full   the full text; courses.description keeps the 300 character
--                      excerpt the card shows, and the detail shard is built from this
--   source_url         the record's own page, published on 4,848 of 10,243 rows
--   free_checked_at_text  the published date string, verbatim (6 rows carry one)
--   *_text             the published form of rating, reviewsCount, enrolledCount and
--                      the two dates, so "" and null stay different values
--   dataset_position   the row's place in the file; the catalogue is not ordered by id
--   course_attributes  the source's own keys, one row per key, value kept as JSON so a
--                      list (topics) and a string (courseNumber) both survive
--   providers.logo_kind  the logo manifest classifies 2,017 logos (wordmark, symbol,
--                      ambiguous); the file ships it on every row that has a logo
--   jobs.dataset_position, internships.dataset_position  the same ordering contract
--   arabic_courses     the 1,757 Arabic editions were only ever a file

ALTER TABLE courses
  -- the id the dataset publishes, which repeats on 932 of the 10,243 rows (one
  -- OpenLearn section id appears on 930 of them); external_id stays unique so the
  -- rows can be joined, and this is the value that goes back into the file
  ADD COLUMN dataset_id           VARCHAR(255)    NULL AFTER external_id,
  ADD COLUMN description_full     TEXT            NULL AFTER description,
  ADD COLUMN source_url           VARCHAR(700)    NULL AFTER enrollment_url,
  ADD COLUMN free_checked_at_text VARCHAR(40)     NULL AFTER source_url,
  -- the published value, kept as the JSON token the file carries: rating is "" on
  -- 8,048 rows and 4.8 on 155, reviewsCount is the string "0" on 6,429 and the
  -- number 10 on 26. A DECIMAL/INT column cannot tell "" from 0 from "0", so the
  -- token is stored beside the projection and parsed back on export.
  ADD COLUMN rating_json          VARCHAR(24)     NULL AFTER rating,
  ADD COLUMN reviews_count_json   VARCHAR(24)     NULL AFTER reviews_count,
  ADD COLUMN enrolled_count_json  VARCHAR(24)     NULL AFTER enrolled_count,
  ADD COLUMN start_date_text      VARCHAR(40)     NULL AFTER start_date,
  ADD COLUMN end_date_text        VARCHAR(40)     NULL AFTER end_date,
  ADD COLUMN dataset_position     INT NOT NULL DEFAULT 0;

ALTER TABLE providers
  ADD COLUMN logo_kind VARCHAR(40) NULL AFTER local_logo;

ALTER TABLE jobs
  ADD COLUMN dataset_position INT NOT NULL DEFAULT 0;

ALTER TABLE internships
  ADD COLUMN dataset_position INT NOT NULL DEFAULT 0,
  -- the file publishes "" for applicantsCount on all 309 rows; 0 is a different answer
  ADD COLUMN applicants_count_json VARCHAR(24) NULL,
  -- the card's own image, which is not always the record's imageUrl (287 rows ship "")
  ADD COLUMN thumbnail VARCHAR(700) NULL,
  -- 14 of the 309 rows publish no `verified` key at all; false is a different answer
  MODIFY verified TINYINT(1) NULL;

-- The keys a harvest source adds that other sources do not have. One row per key
-- per course, in the order the record lists them, with the value kept as JSON so
-- a list of topics and a course number are stored the way the source published them.
CREATE TABLE IF NOT EXISTS course_attributes (
  course_id  BIGINT UNSIGNED NOT NULL,
  name       VARCHAR(60)     NOT NULL,
  value_json JSON            NULL,
  position   INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (course_id, name),
  KEY ix_course_attributes_name (name),
  CONSTRAINT fk_course_attributes_course FOREIGN KEY (course_id) REFERENCES courses (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Arabic editions: the same shape the file ships, one row per edition. They are
-- catalogue rows, not a footnote, so they live in the catalogue's own database
-- rather than only in the document store.
-- A course can be listed by more than one provider: the four publishers the
-- directory only carries in frontend/data (packt, john-wiley-and-sons,
-- sage-publications, pearson-international-higher-education) list 244 Coursera
-- courses that Coursera lists too. One listing_slug column on courses could only
-- keep the last of them, which is why provider-courses.json lost four keys when it
-- was rebuilt from the table. A listing entry is a position in a provider's list,
-- and the id it publishes, which repeats on 932 catalogue rows.
CREATE TABLE IF NOT EXISTS course_listings (
  listing_slug VARCHAR(160)    NOT NULL,
  position     INT             NOT NULL,
  published_id VARCHAR(255)    NOT NULL,
  course_id    BIGINT UNSIGNED NULL,
  PRIMARY KEY (listing_slug, position),
  KEY ix_course_listings_course (course_id),
  KEY ix_course_listings_published (published_id),
  CONSTRAINT fk_course_listings_course FOREIGN KEY (course_id) REFERENCES courses (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS arabic_courses (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  external_id     VARCHAR(140)    NOT NULL,
  title           VARCHAR(400)    NOT NULL,
  provider        VARCHAR(200)    NULL,
  platform        VARCHAR(120)    NULL,
  language        VARCHAR(60)     NULL,
  compact         TINYINT(1)      NOT NULL DEFAULT 1,
  enrollment_url  VARCHAR(700)    NULL,
  source          VARCHAR(160)    NULL,
  verified_at_text VARCHAR(40)    NULL,
  thumbnail       VARCHAR(700)    NULL,
  dataset_position INT            NOT NULL DEFAULT 0,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_arabic_external (external_id),
  KEY ix_arabic_provider (provider)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
