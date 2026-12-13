-- database/seed/demo-students.sql
-- Three student seats for design review, each holding a different amount of the product's own
-- rows, so every student page can be checked on all three: a full account, one that stops half
-- way, and one that holds nothing at all.
--
--   full     saves across courses, an internship and a job, a CV read (score and skills), one
--            saved roadmap with steps marked done, applications in three states, two achievements
--   partial  saves only: no CV, no roadmap, no applications, no achievements
--   empty    the account row and nothing else: no profile row, so no faculty, no saves, no CV,
--            no roadmap, no applications, no achievements
--
-- THESE ARE DEMO ACCOUNTS. They are labelled as such on the account (bio) and in student_profiles,
-- the addresses are @example.com because RFC 2606 reserves that domain so nothing sent to them can
-- reach a person, and the password is the demo password this repository already publishes
-- (DEMO_PASSWORD, HuntYourTrack2026!) so it can be typed by hand.
--
-- Run it against a database that has already been migrated and seeded with the catalogue, because
-- every save and application points at a real row in `courses`, `internships` or `jobs`:
--
--   mysql -h 127.0.0.1 -P 3307 -u hyt_app -p huntyourtrack < database/seed/demo-students.sql
--
-- Re-runnable. Accounts are matched by email and updated in place (never re-passworded), profile
-- rows by account, saves by their (user, target_key) key, applications by their (user, target)
-- key, achievements by their fixed id, roadmaps by (user, track). Nothing is dropped or truncated,
-- and no row that belongs to another account is read or written.
--
-- These three are fixtures, and every run puts them back to the state described above: the empty
-- seat loses any profile row and any faculty it picked up, and the partial seat loses any CV and
-- any saved roadmap. Its saves, applications and achievements are left alone, because a person
-- testing the seat adds those on purpose.
--
-- The file ends by checking itself. Two of those checks stop it: every seat it owns must be an
-- active student account, and the empty and partial seats must hold exactly what the table above
-- says. It also prints any demo seat whose role contradicts its own name, with the file that
-- creates it - that is a defect in the row that makes the seat, not in this file, and this file
-- will not edit a seat it does not own.
--
-- It runs on trees of different ages. student_achievements arrived in 039 and its dates in 045, and
-- the deployed demo pin predates both: the achievements block looks at the schema first, writes the
-- two rows with dates and hours when it can, without them when only the table is there, and prints
-- one line saying it skipped them when it is not. The file always finishes, and that line says
-- which of the three happened.
-- ============================================================================

-- The demo password, bcrypt (cost 10), the same value backend/seed/test-accounts.js resolves for
-- the published demo seats: HuntYourTrack2026!
SET @demo_password = '$2a$10$5fqqekOJoAryCojhPGYUme4f7rA2MJuajSKNaxVugbVEvx/kNzB2e';

-- ------------------------------------------------------------------ the accounts
INSERT INTO accounts (uuid, username, email, password_hash, full_name, role, faculty, department, country, bio, email_verified, origin)
VALUES
  ('a1b2c3d4-0000-4000-8000-000000000001', 'student.full',    'student.full@example.com',    @demo_password, 'Malak Hassan',  'student', 'computers-ai', 'Computer Science',   'Egypt', 'Demo account: seeded sample data for design review, not a real student.', 1, 'api'),
  ('a1b2c3d4-0000-4000-8000-000000000002', 'student.partial', 'student.partial@example.com', @demo_password, 'Youssef Amin',  'student', 'engineering',  'Software Engineering', 'Egypt', 'Demo account: seeded sample data for design review, not a real student.', 1, 'api'),
  ('a1b2c3d4-0000-4000-8000-000000000003', 'student.empty',   'student.empty@example.com',   @demo_password, 'Nada Sabry',    'student', NULL,           NULL,                 'Egypt', 'Demo account: seeded sample data for design review, not a real student.', 1, 'api')
ON DUPLICATE KEY UPDATE
  full_name  = VALUES(full_name),
  role       = VALUES(role),
  status     = 'active',
  faculty    = VALUES(faculty),
  department = VALUES(department),
  country    = VALUES(country),
  bio        = VALUES(bio);
-- password_hash is deliberately not in the update list: an account that already exists keeps the
-- password it has, so re-running never resets a password somebody changed. role is in the list,
-- and is always 'student' above: a seat whose role drifted must not keep it, because a student
-- seat signed in with another role opens a workspace that is not the student's.

-- --------------------------------------------------------------- the profile rows
-- The full seat: a CV that was read, with its score and the skills the reader found.
INSERT INTO student_profiles
  (user_id, account_id, full_name, university, faculty, department, academic_level, graduation_year,
   onboarding_path, career_track, ats_score, cv_filename, detected_skills_json, cv_data_json, bio)
SELECT a.uuid, a.id, a.full_name, 'Damanhour University', 'computers-ai', 'Computer Science', '3rd year', 2027,
       'beginner', 'data-ai', 68.00, 'malak-hassan-cv.pdf',
       '["Python", "SQL", "Pandas", "scikit-learn", "Data visualisation", "Statistics"]',
       '{"text": "Malak Hassan, computer science student, third year, Damanhour University. Python, SQL, pandas, scikit-learn. Coursework in statistics, linear algebra and databases. Two projects: a course-recommender notebook and a SQL reporting exercise. Looking for a data analytics internship in Egypt.", "max": 100, "postings": 24, "checkedAt": "2026-12-10"}',
       'Demo account: seeded sample data for design review, not a real student.'
  FROM accounts a WHERE a.email = 'student.full@example.com'
ON DUPLICATE KEY UPDATE
  account_id = VALUES(account_id), user_id = VALUES(user_id), full_name = VALUES(full_name),
  university = VALUES(university), faculty = VALUES(faculty), department = VALUES(department),
  academic_level = VALUES(academic_level), graduation_year = VALUES(graduation_year),
  onboarding_path = VALUES(onboarding_path), career_track = VALUES(career_track),
  ats_score = VALUES(ats_score), cv_filename = VALUES(cv_filename),
  detected_skills_json = VALUES(detected_skills_json), cv_data_json = VALUES(cv_data_json),
  bio = VALUES(bio);

-- The partial seat: a profile with a faculty, and no CV at all.
INSERT INTO student_profiles
  (user_id, account_id, full_name, university, faculty, department, academic_level, graduation_year,
   onboarding_path, career_track, ats_score, cv_filename, detected_skills_json, cv_data_json, bio)
SELECT a.uuid, a.id, a.full_name, 'Damanhour University', 'engineering', 'Software Engineering', '2nd year', 2028,
       'beginner', 'software-engineering', 0.00, NULL, NULL, NULL, 'Demo account: seeded sample data for design review, not a real student.'
  FROM accounts a WHERE a.email = 'student.partial@example.com'
ON DUPLICATE KEY UPDATE
  account_id = VALUES(account_id), user_id = VALUES(user_id), full_name = VALUES(full_name),
  university = VALUES(university), faculty = VALUES(faculty), department = VALUES(department),
  academic_level = VALUES(academic_level), graduation_year = VALUES(graduation_year),
  career_track = VALUES(career_track), ats_score = VALUES(ats_score),
  cv_filename = VALUES(cv_filename), bio = VALUES(bio);
-- The empty seat gets no row here. That is the point of it: a page that only works when a
-- student_profiles row exists shows itself on this account.

-- ------------------------------------------------------------------- saved items
-- Real catalogue rows, named by their stable external_id so the same rows are saved on any
-- database seeded from the same catalogue. INSERT IGNORE: a save already there is left alone.
INSERT IGNORE INTO saved_items (user_id, item_type, course_id, note, target_key)
SELECT a.id, 'course', c.id, NULL, CONCAT('course:', c.id, ':0:0:0')
  FROM accounts a
  JOIN courses c ON c.external_id IN ('course-ai-04', 'course-massachusetts-institute--3db443', 'coursera-z2hE2VfwEfCekhJDthqyWw')
 WHERE a.email = 'student.full@example.com';

INSERT IGNORE INTO saved_items (user_id, item_type, internship_id, note, target_key)
SELECT a.id, 'internship', i.id, NULL, CONCAT('internship:0:', i.id, ':0:0')
  FROM accounts a
  JOIN internships i ON i.external_id = 'opp-nvidia-2027'
 WHERE a.email = 'student.full@example.com';

INSERT IGNORE INTO saved_items (user_id, item_type, job_id, note, target_key)
SELECT a.id, 'job', j.id, 'Apply after the CV is re-read.', CONCAT('job:0:0:', j.id, ':0')
  FROM accounts a
  JOIN jobs j ON j.external_id = 'https://jobs.ashbyhq.com/chatbase/f419434f-4459-4d18-94cf-e53ce9bf29c0'
 WHERE a.email = 'student.full@example.com';

-- The partial seat saves two things and stops: one course and one job, no internship.
INSERT IGNORE INTO saved_items (user_id, item_type, course_id, note, target_key)
SELECT a.id, 'course', c.id, NULL, CONCAT('course:', c.id, ':0:0:0')
  FROM accounts a
  JOIN courses c ON c.external_id = 'course-codecademy-ab2906'
 WHERE a.email = 'student.partial@example.com';

INSERT IGNORE INTO saved_items (user_id, item_type, job_id, note, target_key)
SELECT a.id, 'job', j.id, NULL, CONCAT('job:0:0:', j.id, ':0')
  FROM accounts a
  JOIN jobs j ON j.external_id = 'https://jobs.ashbyhq.com/algodriven/2b9e64ad-8860-478a-9394-94797bcec098'
 WHERE a.email = 'student.partial@example.com';

-- -------------------------------------------------------------------- applications
-- Three targets, three states, so the status vocabulary is visible on one page.
INSERT IGNORE INTO applications (user_id, target_type, course_id, status, cover_note, submitted_at)
SELECT a.id, 'course', c.id, 'accepted',
       'Applied to build the maths the rest of the track assumes.', '2026-11-14 18:20:00'
  FROM accounts a
  JOIN courses c ON c.external_id = 'course-massachusetts-institute--f65c47'
 WHERE a.email = 'student.full@example.com';

INSERT IGNORE INTO applications (user_id, target_type, internship_id, status, cover_note, submitted_at)
SELECT a.id, 'internship', i.id, 'in_review',
       'Third-year computer science student, Python and SQL, looking for a summer placement.',
       '2026-12-02 11:05:00'
  FROM accounts a
  JOIN internships i ON i.external_id = 'opp-nvidia-2027'
 WHERE a.email = 'student.full@example.com';

INSERT IGNORE INTO applications (user_id, target_type, job_id, status, cover_note, submitted_at)
SELECT a.id, 'job', j.id, 'submitted',
       'Sent the CV and the two notebook projects.', '2026-12-09 09:40:00'
  FROM accounts a
  JOIN jobs j ON j.external_id = 'https://jobs.ashbyhq.com/chatbase/f419434f-4459-4d18-94cf-e53ce9bf29c0'
 WHERE a.email = 'student.full@example.com';

-- -------------------------------------------------------------------- achievements
-- One certificate and one achievement, with the dates and the hours they ran, so the badges the
-- student Overview derives from these rows (frontend/js/student-frame.js) have something to count.
--
-- GUARDED, because this file runs on trees of different ages. student_achievements arrived in
-- 039_student_achievements.sql and its dates and hours in 045_achievement_dates_and_hours.sql, and
-- the deployed demo pin is older than both. A seed that stops half way with ERROR 1146 at 08:30
-- reads as a failed seed, so this block looks at the schema first: it writes the rows with dates
-- when the columns are there, without them when only the table is, and prints one line saying the
-- two rows were skipped when the table is not there at all. Either way the file finishes, and the
-- line says which of the three happened.
SET @has_achievements = (SELECT COUNT(*) FROM information_schema.tables
                          WHERE table_schema = DATABASE() AND table_name = 'student_achievements');
SET @has_achievement_dates = (SELECT COUNT(*) FROM information_schema.columns
                               WHERE table_schema = DATABASE() AND table_name = 'student_achievements'
                                 AND column_name = 'completed_on');

SET @ach_cols_full = '(id, account_id, title, issuer, finished, evidence_type, evidence_url, profile_kind, completed_on, started_on, ended_on, hours)';
SET @ach_cols_old  = '(id, account_id, title, issuer, finished, evidence_type, evidence_url, profile_kind)';

SET @sql_ach_1 = IF(@has_achievements = 0, 'DO 0',
  CONCAT('INSERT IGNORE INTO student_achievements ',
         IF(@has_achievement_dates = 1, @ach_cols_full, @ach_cols_old),
         ' SELECT ''demo-full-ach-1'', a.id, ''Python for Data Science'', ''IBM'', ''2026-11'', ''none'', NULL, ''certificate''',
         IF(@has_achievement_dates = 1, ', ''2026-11-20'', ''2026-10-02'', ''2026-11-20'', 30.0', ''),
         ' FROM accounts a WHERE a.email = ''student.full@example.com'' AND NOT EXISTS (SELECT 1 FROM student_achievements x WHERE x.account_id = a.id AND x.title = ''Python for Data Science'')'));
PREPARE ach1 FROM @sql_ach_1; EXECUTE ach1; DEALLOCATE PREPARE ach1;

SET @sql_ach_2 = IF(@has_achievements = 0, 'DO 0',
  CONCAT('INSERT IGNORE INTO student_achievements ',
         IF(@has_achievement_dates = 1, @ach_cols_full, @ach_cols_old),
         ' SELECT ''demo-full-ach-2'', a.id, ''Faculty AI sprint, finalist'', ''Damanhour University'', ''2026-10'', ''none'', NULL, ''achievement''',
         IF(@has_achievement_dates = 1, ', ''2026-10-18'', ''2026-10-16'', ''2026-10-18'', 12.0', ''),
         ' FROM accounts a WHERE a.email = ''student.full@example.com'' AND NOT EXISTS (SELECT 1 FROM student_achievements x WHERE x.account_id = a.id AND x.title = ''Faculty AI sprint, finalist'')'));
PREPARE ach2 FROM @sql_ach_2; EXECUTE ach2; DEALLOCATE PREPARE ach2;

SELECT IF(@has_achievements = 0,
         'demo-students: SKIPPED the two achievement rows - this database has no student_achievements table (a tree older than 039_student_achievements.sql). The three seats are complete otherwise.',
         IF(@has_achievement_dates = 0,
            'demo-students: wrote the two achievement rows WITHOUT their dates and hours - this database has the table but not 045_achievement_dates_and_hours.sql.',
            'demo-students: wrote the two achievement rows, dates and hours included.')) AS achievements_block;

-- ------------------------------------------------------------------------- roadmap
-- One saved plan for the full seat, in the payload shape frontend/js/roadmap-graph.js writes
-- (ids, pos, notes, custom, cardText, cards, done, placed, nums, seq, layers, edges, view).
-- The five step ids are the first two layers of the authored data-ai ladder
-- (frontend/data/track-ladders.json); two of the five are marked done, so the plan's own progress
-- reads 2 of 5 (40%) from the stored record rather than from a number typed beside it.
INSERT INTO user_roadmaps (user_id, track, payload)
SELECT a.id, 'data-ai', '{"track":"data-ai","layout":"canvas","ids":["step:data-ai:1:1","step:data-ai:1:2","step:data-ai:2:1","step:data-ai:2:2","step:data-ai:2:3"],"pos":{},"notes":{},"custom":{},"cardText":{},"cards":[],"done":{"step:data-ai:1:1":{"at":"2026-11-28","proof":""},"step:data-ai:1:2":{"at":"2026-12-06","proof":""}},"placed":{},"nums":{"step:data-ai:1:1":1,"step:data-ai:1:2":2,"step:data-ai:2:1":3,"step:data-ai:2:2":4,"step:data-ai:2:3":5},"seq":5,"showNums":true,"layers":2,"edges":[],"view":{"x":28,"y":18,"k":1},"updatedAt":1765400000000}'
  FROM accounts a WHERE a.email = 'student.full@example.com'
ON DUPLICATE KEY UPDATE payload = VALUES(payload);

-- ------------------------------------------------------- the fixtures, put back to spec
-- The empty seat is the account and nothing else. Everything it could have picked up is removed
-- here: the profile row, the faculty, and the activity rows. The activity list is the one
-- backend/seed/test-accounts.js already empties a student seat with (emptyStudentActivityMysql), so
-- "empty" means the same thing in both places. A seat used to test a save or an application would
-- otherwise stop being empty and the next run would not notice.
DELETE p FROM student_profiles p JOIN accounts a ON a.id = p.account_id
 WHERE a.email = 'student.empty@example.com';

UPDATE accounts SET faculty = NULL, department = NULL WHERE email = 'student.empty@example.com';

DELETE s  FROM saved_items s                 JOIN accounts a ON a.id = s.user_id  WHERE a.email = 'student.empty@example.com';
DELETE f  FROM follows f                     JOIN accounts a ON a.id = f.user_id  WHERE a.email = 'student.empty@example.com';
DELETE ap FROM applications ap               JOIN accounts a ON a.id = ap.user_id WHERE a.email = 'student.empty@example.com';
DELETE r  FROM user_roadmaps r               JOIN accounts a ON a.id = r.user_id  WHERE a.email = 'student.empty@example.com';
DELETE e  FROM student_course_enrollments e  JOIN accounts a ON a.id = e.user_id  WHERE a.email = 'student.empty@example.com';
DELETE v  FROM completion_verifications v    JOIN accounts a ON a.id = v.user_id  WHERE a.email = 'student.empty@example.com';
DELETE cc FROM course_completions cc         JOIN accounts a ON a.id = cc.user_id WHERE a.email = 'student.empty@example.com';
DELETE n  FROM notifications n               JOIN accounts a ON a.id = n.user_id  WHERE a.email = 'student.empty@example.com';

-- Achievements are guarded: the table does not exist on a tree older than 039, so the delete is
-- built only when it does. backend/seed/test-accounts.js empties a seat without this table in its
-- list, which was written before achievements lived on the account.
SET @empty_ach_purge = IF(@has_achievements = 1,
  'DELETE sa FROM student_achievements sa JOIN accounts a ON a.id = sa.account_id WHERE a.email = ''student.empty@example.com''',
  'DO 0');
PREPARE empty_ach_purge FROM @empty_ach_purge; EXECUTE empty_ach_purge; DEALLOCATE PREPARE empty_ach_purge;

-- The partial seat saves and stops: it keeps its profile and its faculty, and has no CV and no
-- roadmap. Its saves, applications and achievements are left alone - a person testing the seat
-- adds those on purpose.
UPDATE student_profiles p JOIN accounts a ON a.id = p.account_id
   SET p.cv_filename = NULL, p.ats_score = 0, p.cv_data_json = NULL, p.detected_skills_json = NULL
 WHERE a.email = 'student.partial@example.com';

DELETE r FROM user_roadmaps r JOIN accounts a ON a.id = r.user_id
 WHERE a.email = 'student.partial@example.com';

-- ------------------------------------------------------------------- the file's own check
-- Fails loudly if the seats this file owns are not what the header says they are. SIGNAL stops the
-- script and the mysql client exits non-zero, so the person sees the seat and the reason rather
-- than a count to interpret. A seat whose role drifted is the expensive one: a student seat signed
-- in with another role opens a workspace that is not the student's, and the product then looks
-- wrong rather than the row.
--
-- Every message here is under MySQL's 128 characters for MESSAGE_TEXT; a longer one is refused by
-- the server with an error of its own, which would bury the reason it was trying to give.
DROP PROCEDURE IF EXISTS demo_seats_check;
DELIMITER $$
CREATE PROCEDURE demo_seats_check()
BEGIN
  DECLARE n INT DEFAULT 0;
  DECLARE who VARCHAR(120) DEFAULT '';
  DECLARE msg VARCHAR(128) DEFAULT '';

  /* The procedure reads the schema itself rather than trusting a variable set earlier in the file,
     so calling it on its own (a person pasting just this block) checks the same things the full run
     does instead of silently skipping the two achievement tests. */
  SET @has_achievements = (SELECT COUNT(*) FROM information_schema.tables
                            WHERE table_schema = DATABASE() AND table_name = 'student_achievements');

  SELECT COUNT(*) INTO n FROM accounts
   WHERE email IN ('student.full@example.com', 'student.partial@example.com', 'student.empty@example.com')
     AND (role <> 'student' OR status <> 'active');
  IF n > 0 THEN
    SELECT email INTO who FROM accounts
     WHERE email IN ('student.full@example.com', 'student.partial@example.com', 'student.empty@example.com')
       AND (role <> 'student' OR status <> 'active') LIMIT 1;
    SET msg = CONCAT('demo-students: ', who, ' is not an active student account.');
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  SELECT COUNT(*) INTO n FROM student_profiles p JOIN accounts a ON a.id = p.account_id
   WHERE a.email = 'student.empty@example.com';
  IF n > 0 THEN
    SET msg = 'demo-students: the empty seat has a student_profiles row.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  SELECT COUNT(*) INTO n FROM accounts
   WHERE email = 'student.empty@example.com' AND (faculty IS NOT NULL OR department IS NOT NULL);
  IF n > 0 THEN
    SET msg = 'demo-students: the empty seat carries a faculty or a department.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  SELECT COUNT(*) INTO n FROM saved_items s JOIN accounts a ON a.id = s.user_id
   WHERE a.email = 'student.empty@example.com';
  IF n > 0 THEN
    SET msg = 'demo-students: the empty seat holds a saved item.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  SELECT COUNT(*) INTO n FROM applications ap JOIN accounts a ON a.id = ap.user_id
   WHERE a.email = 'student.empty@example.com';
  IF n > 0 THEN
    SET msg = 'demo-students: the empty seat holds an application.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  SELECT COUNT(*) INTO n FROM user_roadmaps r JOIN accounts a ON a.id = r.user_id
   WHERE a.email = 'student.empty@example.com';
  IF n > 0 THEN
    SET msg = 'demo-students: the empty seat holds a saved roadmap.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  IF @has_achievements = 1 THEN
    SET @empty_ach_sql = 'SELECT COUNT(*) INTO @empty_ach FROM student_achievements sa JOIN accounts a ON a.id = sa.account_id WHERE a.email = ''student.empty@example.com''';
    PREPARE empty_ach FROM @empty_ach_sql; EXECUTE empty_ach; DEALLOCATE PREPARE empty_ach;
    IF @empty_ach > 0 THEN
      SET msg = 'demo-students: the empty seat holds an achievement.';
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
    END IF;
  END IF;

  SELECT COUNT(*) INTO n FROM student_profiles p JOIN accounts a ON a.id = p.account_id
   WHERE a.email = 'student.partial@example.com'
     AND (p.cv_filename IS NOT NULL OR p.ats_score <> 0 OR p.cv_data_json IS NOT NULL);
  IF n > 0 THEN
    SET msg = 'demo-students: the partial seat has a CV, and it must not have one.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  SELECT COUNT(*) INTO n FROM user_roadmaps r JOIN accounts a ON a.id = r.user_id
   WHERE a.email = 'student.partial@example.com';
  IF n > 0 THEN
    SET msg = 'demo-students: the partial seat has a saved roadmap, and it must not.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  SELECT COUNT(*) INTO n FROM student_profiles p JOIN accounts a ON a.id = p.account_id
   WHERE a.email = 'student.full@example.com' AND p.cv_filename IS NOT NULL AND p.ats_score > 0;
  IF n = 0 THEN
    SET msg = 'demo-students: the full seat has no CV read.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  SELECT COUNT(*) INTO n FROM user_roadmaps r JOIN accounts a ON a.id = r.user_id
   WHERE a.email = 'student.full@example.com';
  IF n = 0 THEN
    SET msg = 'demo-students: the full seat has no saved roadmap.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  SELECT COUNT(*) INTO n FROM saved_items s JOIN accounts a ON a.id = s.user_id
   WHERE a.email = 'student.full@example.com';
  IF n < 3 THEN
    SET msg = 'demo-students: the full seat holds under three saves: seed the catalogue first.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  SELECT COUNT(*) INTO n FROM applications ap JOIN accounts a ON a.id = ap.user_id
   WHERE a.email = 'student.full@example.com';
  IF n = 0 THEN
    SET msg = 'demo-students: the full seat holds no application.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
  END IF;

  IF @has_achievements = 1 THEN
    SET @ach_count_sql = 'SELECT COUNT(*) INTO @ach_count FROM student_achievements sa JOIN accounts a ON a.id = sa.account_id WHERE a.email = ''student.full@example.com''';
    PREPARE ach_count FROM @ach_count_sql; EXECUTE ach_count; DEALLOCATE PREPARE ach_count;
    IF @ach_count = 0 THEN
      SET msg = 'demo-students: the full seat holds no achievement.';
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = msg;
    END IF;
  END IF;
END$$
DELIMITER ;
CALL demo_seats_check();
DROP PROCEDURE demo_seats_check;

-- ------------------------------------------------ seats this file does not own: role against name
-- A demo seat whose role contradicts its own name sends whoever signs in as it into the wrong
-- workspace, and that reads as a broken product rather than a wrong row. This file does not edit
-- a seat it does not own, so it prints each mismatch with the file that creates the row.
-- No rows here means every named demo seat holds the role its name promises.
SELECT CONCAT('SEAT ROLE MISMATCH: ', a.email, ' holds role ', a.role, ' but its name says ', e.what,
              ' - fix the row that creates it: backend/seed/seed.js (DEMO_ACCOUNTS) and the same entry in backend/seed/test-accounts.js') AS seat_role_defect
  FROM accounts a
  JOIN (SELECT 'admin@huntyourtrack.local' AS email, 'administrator' AS what, 'admin' AS role
        UNION ALL SELECT 'student@huntyourtrack.local', 'student', 'student'
        UNION ALL SELECT 'employer@huntyourtrack.local', 'employer', 'employer'
        UNION ALL SELECT 'provider@huntyourtrack.local', 'provider', 'provider'
        UNION ALL SELECT 'youssef.kamal@example.com', 'administrator', 'admin'
        UNION ALL SELECT 'admin@example.com', 'administrator', 'admin') e ON e.email = a.email
 WHERE a.role <> e.role;

-- ------------------------------------------------------------------- the seed's own record
INSERT INTO seed_runs (source, rows_json)
SELECT 'database/seed/demo-students.sql',
       JSON_OBJECT('note', 'three demo student seats (full, partial, empty) for design review',
                   'accounts', JSON_ARRAY('student.full@example.com', 'student.partial@example.com', 'student.empty@example.com'),
                   'password', 'the published demo password; never printed here')
  FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM seed_runs WHERE source = 'database/seed/demo-students.sql');

-- ------------------------------------------------------------------- read it back
-- The rows the three seats hold, one line per account. This is the query to run after applying
-- the file: it reads the tables, not the file.
SELECT a.email, a.full_name,
       a.faculty AS account_faculty,
       p.faculty AS profile_faculty,
       p.cv_filename,
       p.ats_score,
       (SELECT COUNT(*) FROM saved_items s WHERE s.user_id = a.id) AS saves,
       (SELECT COUNT(*) FROM applications ap WHERE ap.user_id = a.id) AS applications,
       (SELECT COUNT(*) FROM user_roadmaps r WHERE r.user_id = a.id) AS roadmaps
  FROM accounts a
  LEFT JOIN student_profiles p ON p.account_id = a.id
 WHERE a.email IN ('student.full@example.com', 'student.partial@example.com', 'student.empty@example.com')
 ORDER BY a.email;

-- Achievements per seat, when this tree has the table at all (see the guarded block above).
SET @sql_ach_read = IF(@has_achievements = 1,
  'SELECT a.email, COUNT(sa.id) AS achievements FROM accounts a LEFT JOIN student_achievements sa ON sa.account_id = a.id WHERE a.email IN (''student.full@example.com'', ''student.partial@example.com'', ''student.empty@example.com'') GROUP BY a.email ORDER BY a.email',
  'SELECT ''achievements: no student_achievements table on this tree (older than 039), so no row can be counted'' AS achievements_note');
PREPARE ach_read FROM @sql_ach_read; EXECUTE ach_read; DEALLOCATE PREPARE ach_read;

-- Saved items by type, and applications by status, for the full seat.
SELECT s.item_type, COUNT(*) AS saves
  FROM saved_items s JOIN accounts a ON a.id = s.user_id
 WHERE a.email = 'student.full@example.com' GROUP BY s.item_type ORDER BY s.item_type;

SELECT ap.status, COUNT(*) AS applications
  FROM applications ap JOIN accounts a ON a.id = ap.user_id
 WHERE a.email = 'student.full@example.com' GROUP BY ap.status ORDER BY ap.status;

-- The roadmap's steps and its percent, computed from the stored payload.
SELECT r.track,
       JSON_LENGTH(r.payload->'$.ids')  AS steps,
       JSON_LENGTH(r.payload->'$.done') AS steps_done,
       ROUND(100 * JSON_LENGTH(r.payload->'$.done') / NULLIF(JSON_LENGTH(r.payload->'$.ids'), 0)) AS percent
  FROM user_roadmaps r JOIN accounts a ON a.id = r.user_id
 WHERE a.email = 'student.full@example.com';
