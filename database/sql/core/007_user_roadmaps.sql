-- One saved roadmap per account per track.
-- The roadmap page keeps its own copy in the browser; this is the copy that
-- follows the student to another device, so it is written per user and per track.
CREATE TABLE IF NOT EXISTS user_roadmaps (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     BIGINT UNSIGNED NOT NULL,
  track       VARCHAR(120)    NOT NULL,
  payload     JSON            NOT NULL,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_roadmaps_user_track (user_id, track),
  CONSTRAINT fk_user_roadmaps_user FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
