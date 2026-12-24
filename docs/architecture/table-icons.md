# The table icons, transcribed

Until 24 December 2026 this mapping lived in one place: `erd-icons.pdf`, a hand-made drawing of the
schema as it stood on 15 December 2026, with a glyph on every table header. Nothing generated that
drawing and nothing checked it, so the only copy of the mapping was an image that could not be
regenerated and could not be kept in step.

The mapping is below, read out of the drawing itself rather than inferred from the code, because the
code has none: no script in this repository names a glyph, and `tools/make-erd.py` draws no icons at
all. That is the finding worth stating first - **there is no renderer to agree or disagree with.** The
drawing was the whole record, which is exactly why it is transcribed here and deleted as a picture.

The variant the drawing represents - a per-table icon on an ERD - is not produced anywhere in the
documentation set today. `erd.pdf` (from `erd.puml`) is the current drawing and carries no icons;
`mermaid/` carries one package at a time. So a reader who remembers the picture should read this table
for the mapping and `erd.pdf` for the schema, and should not expect the icons to appear in a render.

## What the glyphs mean

Icons are chosen by **what a table is**, not by which folder owns it: the four skill and tag tables
share a tag, the three identity tables share a person, the two session tables share a padlock. Thirty
distinct glyphs cover the 49 tables that carry one; `schema_migrations` carries none, because the
migrator creates it rather than a migration.

| Glyph (OpenIconic name) | What it marks | Tables |
| --- | --- | --- |
| `person` | a person or an account | `accounts`, `app_users` (view), `users` (view), `student_profiles` |
| `people` | a set of people, or a role held by one | `roles`, `admin_head_transfers`, `employer_members` |
| `key` | a credential being reset | `app_password_resets` |
| `lock-locked` | a live session | `app_sessions`, `sessions` |
| `shield` | a permission or a moderation decision | `admin_scopes`, `moderation_queue` |
| `badge` | something earned or verified about a person | `student_achievements`, `completion_verifications` |
| `tag` | a skill attached to a row | `course_skills`, `internship_skills`, `job_skills` |
| `tags` | the skill vocabulary itself | `skill_index` |
| `list` | a set of attributes or listings for one parent | `course_attributes`, `course_listings` |
| `globe` | something published beyond the account, or another language | `profile_publications`, `arabic_courses` |
| `link-intact` | a connector, or a source it reads | `provider_connectors`, `connector_sources` |
| `loop-circular` | a run of something that repeats | `provider_connector_runs`, `seed_runs` |
| `book` | the course catalogue | `courses` |
| `grid-three-up` | the catalogue as a whole, one row per copy | `courses_catalog` |
| `check` | a completion, or a record that was verified | `course_completions`, `record_verifications` |
| `check-box` | an enrolment the student controls | `student_course_enrollments` |
| `briefcase` | a posting | `internships`, `jobs` |
| `bullhorn` | a posting an employer publishes | `employer_postings` |
| `envelope-closed` | an invitation, or a message | `employer_invitations`, `messages` |
| `clipboard` | an application to a posting | `applications`, `opportunity_applications` |
| `heart` | a follow, or a reaction | `follows`, `message_reactions` |
| `star` | something kept | `saved_items` |
| `image` | an uploaded picture | `account_media` |
| `map-marker` | a plan placed on a canvas | `user_roadmaps` |
| `document` | an uploaded file | `cv_files` |
| `home` | the provider registry itself | `providers` |
| `chat` | a conversation | `message_threads` |
| `flag` | something reported | `reports` |
| `bell` | a notification | `notifications` |
| `pulse` | a verification pass | `verification_runs` |
| `wrench` | an operator action | `service_actions` |
| none | the migrator's own bookkeeping | `schema_migrations` |

Two tables that exist now were not in the drawing and so have no glyph: `student_skills` (migration
067, 17 December) and `for_you_renders` (migration 072, 23 December). By the rule above,
`student_skills` belongs with the `tag` family and `for_you_renders` with `star` or `globe`; that is a
proposal, not a transcription, and it is marked as one.

## Why the picture went

`erd-icons.pdf` was the last hand-made diagram in `docs/architecture/` after the seven per-package PDFs
went on 16 December. It stayed because this mapping existed nowhere else - and a snapshot that cannot
be regenerated, cannot be checked and does not match the schema it claims to draw (48 tables then, 50
now) is a document that will be wrong in a way nobody notices. The information is above; the picture is
deleted, and the exception in `tests/architecture-pdfs-have-sources.test.js` is gone with it, so every
PDF in this folder is now an export of a `.puml` beside it.
