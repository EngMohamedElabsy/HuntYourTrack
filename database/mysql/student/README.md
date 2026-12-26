# student — the student's own rows

Everything a student creates, and nothing a student only reads. The catalogue and the postings are
in `provider/` and `employer/`; this folder is what the student writes.

## What belongs here

- **Profile.** `student_profiles`, and `profile_publications` — the short link a company can open
  with no account.
- **Applications.** `applications` (which can point at a course, an internship, a job or an
  employer posting) and the first-generation `opportunity_applications` the legacy endpoint still
  writes.
- **The student's own lists.** `saved_items`, `follows`, `user_roadmaps`.
- **Proof of learning.** `student_course_enrollments`, `completion_verifications`,
  `student_achievements`. Achievements are on the account, not in one browser's storage.
- **The skill index the site ships.** `015_skill_index.sql` builds `skill_index` from the catalogue;
  it is here because it is the 80-skill list the student's pages read.

## Its migrations, in run order

The order below is the order `../manifest.json` gives them, which is the order they ran in.

| seq | file | what it does |
| --- | --- | --- |
| 2 | `002_student_profiles.sql` | first generation: academic profile and CV metadata |
| 4 | `004_applications.sql` | first generation: the internship application lifecycle |
| 12 | `007_user_roadmaps.sql` | one saved roadmap per account per track, so it follows the student |
| 19 | `014_verifications_for_app_users.sql` | points completion verifications at the account table, not the legacy users table |
| 21 | `015_skill_index.sql` | the 80-skill index as its own table |
| 34 | `027_application_posting_target.sql` | an application can point at an employer posting |
| 35 | `028_application_target_unique.sql` | one application per student per target |
| 36 | `029_legacy_posting_applications.sql` | moves a posting application the legacy endpoint filed into `applications` |
| 45 | `038_profile_publications.sql` | the profile link a company can open with no account |
| 46 | `039_student_achievements.sql` | achievements and certificates on the account |
| 48 | `041_follow_label.sql` | a follow keeps the name the reader compares against, not only the slug |
| 49 | `043_profile_publications_replaced_by.sql` | a replaced link is told apart from a switched-off one, and the database keeps one live link per account |
| 50 | `044_profile_achievement_kind.sql` | private profile achievements and certificates retain their category |
| 53 | `045_achievement_dates_and_hours.sql` | when a training ran and how long it took: the completion day, optional start and end, and hours |
| 59 | `059_cv_record.sql` | the CV record: the uploaded file itself in `cv_files`, and the track the CV points at with the skills that named it |
| 61 | `061_achievement_repo_and_linkedin.sql` | the GitHub repository a project lives in and the LinkedIn post about it, both optional |
| 62 | `062_for_you_profile.sql` | the For you profile on the account - target role, skills, country, city and the remote preference - so a recommendation can be reproduced |
| 63 | `063_follow_person.sql` | lets the existing follows table store a directory person by UUID |
| 65 | `065_projects.sql` | a saved plan is a named project, so one track can hold several |
| 67 | `067_student_skills.sql` | the skills a finished step earned, with the project and step they came from, so un-marking a step takes them back |
| 71 | `071_for_you_renders.sql` | a rendered For you list, kept with the profile it was ranked under, so the same profile in gives the same list out and a changed profile is detectable |
| 74 | `071_roadmap_folders.sql` | a folder is a label on a roadmap, not a table of its own, so several roadmaps can be held under one name |
| 72 | `072_for_you_renders.sql` | the profile that produced a rendered For you list, kept with the list, so the same profile in gives the same list out and a changed profile can be told from a changed catalogue |
| 73 | `073_achievement_course.sql` | the catalogue course an achievement proves, so a proven completion can tick the plan box for that same course |
| 75 | `074_repair_spliced_folder.sql` | puts back the folder name one row had spliced into itself, matched on its exact value so it is safe to run twice |

## Tables it owns

`student_profiles`, `profile_publications`, `applications`, `opportunity_applications`,
`saved_items`, `follows`, `user_roadmaps`, `student_course_enrollments`,
`completion_verifications`, `student_achievements`, `cv_files`, `for_you_renders`.
