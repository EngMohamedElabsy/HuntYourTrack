# 3. Data stores

There are three stores, and the product reads all three.

## MySQL: the relational side

- Migrations live in one folder per role under `database/sql/`: `core/` (15 files), `provider/` (14),
  `employer/` (9), `student/` (16), `admin/` (7). 61 files in total at `503607a7`.
- `database/sql/manifest.json` is the order they run in, and `backend/db/migrate.js` is what runs them. The
  folders are a taxonomy; the manifest is the schedule.
- `schema_migrations` is written by the migrator itself, one row per applied file, keyed on the file name.
  A migration may move between folders but is never renamed.
- `database/sql/tables.json` says which folder owns each table.
- Two generations of schema still answer. `016_accounts.sql` renames the old `users` table aside, creates
  `accounts` as the one account table, and exposes `app_users` and `users` as views over it, so both
  generations keep reading the names they know.

The ERD is generated from those migrations by `docs/architecture/tools/make-erd.py`, in manifest order, and
it applies the `ALTER TABLE` clauses too, so a table that later repoints its key is drawn against the table
it now references. It cannot drift from the schema unless someone forgets to rerun it.

The migrations leave 48 tables and 2 views behind: 50 objects. `backend/db/migrate.js` also creates
`schema_migrations` itself, so a live database holds 51. The generated diagram draws 51 boxes, grouped into
seven packages:

| Group | Tables | What it covers |
| --- | --- | --- |
| Identity and access | 15 | `accounts` and the two views over it, admin scopes and transfers, sessions, password resets, roles, profiles, media, CV files, published profiles, achievements, migrations |
| Catalogue | 14 | providers, the connector registry and its runs, courses and everything hanging off a course, the skill index, the Arabic mirror, completions, the catalogue copy, enrolments, completion verifications |
| Opportunities | 8 | internships and jobs with their skills, employer postings, employer members and invitations, opportunity applications |
| Learner activity | 5 | applications, follows, saved items, roadmaps, skills |
| Messaging and trust | 7 | threads, messages, reactions, reports, the moderation queue, notifications, seed runs |
| Provider connectors | 1 | connector sources |
| Record verification | 2 | verification runs and the records they produce |

## MongoDB: what is not relational

The application uses six collections (`backend/db/mongo.js`): `course_details`, `course_localizations`,
`message_threads`, `event_log`, `saved_searches`, `taxonomies`.

The collector keeps its own four: `courses`, `opportunities`, `sync_log`, `ingestion_logs`. MySQL also has
a `courses` table and a `message_threads` table; the relational copy is the one the API reads in `full`
mode, and the Mongo copies are the collector's record and the run log.

## The shipped dataset: what the site reads with no server

`frontend/data/` holds 41 JSON files at the top level plus `course-shards/`, `descriptions/` and
`job-descriptions/`. It is written by the collector and by `scripts/export/frontend-data.js`, and it is
served as static files, which is why the catalogue works on a static host with no API at all.

- `frontend/tools/build-counts.js` writes `counts.json` from the files themselves, so the figures the site
  prints and the rows it prints them from have one producer.
- `scripts/ci/verify-data-counts.js` is the guard: it compares `counts.json` with the files, the catalogue
  copies with each other, checks the description shards, one id per posting, no fabricated field, the data
  floors, and no drop of more than one percent against the last commit.

## Diagrams

| File | What it is |
| --- | --- |
| `erd.pdf` | the whole schema, 48 tables and 2 views, plus the migrator's own `schema_migrations`, and every foreign key. Rendered from `erd.svg` by `tools/render-diagrams.sh`, which draws the png, the svg and the pdf and checks each pdf against the source it records |
| `erd-icons.pdf` | an original drawing rather than an export: the schema as it stood on 15 December 2026, 48 tables and 2 views, with one icon per table family in each table header. No `.puml` draws it because nothing did - it was drawn by hand - so it is kept as a snapshot and not as a live view: the migrations now create 51 tables, among them `student_skills` and `for_you_renders`, and `erd.pdf` is the one that is current |
| `component.pdf`, `deployment.pdf`, `ingestion-sequence.pdf` | the other three diagrams, each rendered by the same script from its own `.puml` |
| the domain cuts | one package at a time, in [mermaid/](mermaid/), generated from `erd.puml` by `tools/make-mermaid-erd.py`. The seven hand-made per-package PDFs that used to sit beside these were deleted in 02dbac22's follow-up: they had no source, so no check could see them, and they drifted |

## What to watch

The repository used to state four different table counts for the same schema, and only one of them came from the
migrations. On 16 December all of them were brought onto the replay's number:

| Source | It says | What is actually true |
| --- | --- | --- |
| `docs/architecture/component.puml` | "31 tables" | 48 tables and 2 views. The number is years out of date. |
| `docs/reference/DEPLOYMENT.md` | 50 objects (48 tables and 2 views), plus `schema_migrations` | corrected on 16 December; it said 46 objects (44 tables) before that |
| the generated ERD | 48 tables, 2 views, plus the migrator's `schema_migrations` | Right count and right contents since 138370c9, and the title has counted it the same way as this page since 16 December: `accounts` is a table, `app_users` and `users` are drawn as the two views over it, and no foreign key points at a view. |
| the migrations, replayed in manifest order | | 48 tables and 2 views, and 51 objects once the migrator's own `schema_migrations` is counted. |

That last row is what this file and the diagrams use, and [HOW-TO-COUNT-THE-SCHEMA.md](HOW-TO-COUNT-THE-SCHEMA.md)
is the record of how it is computed, with a script that reproduces it. The ERD used to miss `accounts`:
`016_accounts.sql` creates the table by renaming `app_users`, and the generator followed only `CREATE TABLE`,
so `accounts` was drawn as an empty box while the keys that named it pointed at the view. That was fixed in
`make-erd.py` in 138370c9, which now follows `RENAME TABLE`, `DROP TABLE` and `CREATE VIEW`: `accounts`
carries the real columns and `app_users` and `users` are drawn as the two views over it.
