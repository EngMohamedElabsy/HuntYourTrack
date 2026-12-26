# The schema, split by role

Every migration lives in the folder of the role it serves:

| Folder | Owns |
| --- | --- |
| `core/` | what no single role owns: accounts and the two compatibility views over them, sessions, password resets, conversations and messages, notifications, the seed run log, and `schema_migrations` itself |
| `provider/` | the catalogue and the people who publish it: providers, the connector registry that reads them, courses and every table hanging off a course, the Arabic mirror, the skill index |
| `employer/` | what an employer publishes and we harvest: jobs, internships, the skills on both, and employer postings |
| `student/` | the student's own rows: profile, applications, saves, follows, roadmaps, achievements, the public profile link, enrolments and completion verifications |
| `admin/` | the console's decisions: admin scopes and hierarchy, moderation queue, reports, verification runs and their records, service actions |

`core/` is the fifth folder and it is not a leftover bin. Identity and conversations are read by
all four roles: an employer and a student share one `accounts` table and one message thread, and
filing those under either role would have been a guess. Every other table has exactly one owner,
and `tables.json` in this folder is that map in a form a test can read.

## The order is a list, not a sort

`manifest.json` is the run order. `backend/db/migrate.js` reads it and applies the entries top to
bottom; nothing sorts file names any more, and the file names still start with a number only
because history put one there.

The order is the order the migrations actually ran in: the first-generation files (`001_users_rbac`
… `005_courses_catalog`), then the core generation in its own order. That sequence is kept as it
was on purpose. A migration is a step in a history, not a declaration of a final shape: `014` runs
before `016` because that is when it ran, and re-sorting the list by role would have replayed a
different history against a fresh database to prove nothing.

A new migration goes at the **end** of `manifest.json`, inside the folder that owns it. That is the
one thing about this layout that is not obvious: a new `student/` migration does not run with the
other student files, it runs last, because last is when it was written.

## Identity: never rename a migration

`schema_migrations` records the file **name**, not its path:

```
filename   VARCHAR(160) NOT NULL PRIMARY KEY
```

That is what made this reorganisation safe. Every file kept its name and only its folder changed,
so a database that had already run `016_accounts.sql` still answers to that name and applies
nothing. The other half of the bargain is the rule that has to hold from now on:

- **Never rename a migration.** A rename reads as a new migration, and a migration is not written
  to survive being applied twice: `ALTER TABLE … ADD COLUMN` fails, `INSERT` duplicates rows, and a
  data migration moves the same rows again.
- **Never reorder `manifest.json`.** The order is history. An applied migration that moves earlier
  is skipped anyway, so the reorder buys nothing and costs the one property that is worth having:
  a fresh database and an old one end up at the same place.
- **Moving a file between folders is safe**, and only because of the first rule.

`migrate.js` refuses to run if the manifest and the folders disagree: a file on disk that the
manifest does not list (it would never run), an entry with no file, a name listed twice, a `.sql`
file left at the root of `database/mysql`, or a sequence with a gap. It also names, as a warning, any
row in `schema_migrations` that no file answers to, because that is what a rename looks like from
the database's side.

## Adding a migration

1. Write it in the folder of the role that owns what it changes.
2. Name it `<next number>_<what it does>.sql`, keeping the name unique across all folders.
3. Append `{"seq": n, "folder": "<folder>", "file": "<name>"}` to the end of `manifest.json`.
4. If it creates a table or a view, add it to `tables.json` under its owner.
5. `npm test` runs `tests/migration-layout.test.js`, which fails if any of the above is skipped.

## The two generations, and the files that still mix roles

The schema arrived in two generations and both still answer. The first generation created eight
tables that the legacy routers behind `legacy.bridge.js` query; `016_accounts.sql` then made
`accounts` the one account table and exposed `users` and `app_users` as views over it, so both
generations keep reading the names they know. The first-generation tables that the API outgrew
(`courses_catalog`, `student_course_enrollments`, `completion_verifications`, `opportunity_applications`,
`sessions`) are still created, still empty on a fresh install, and still read by the old routes.

Three files carry more than one role's tables, and they are listed here rather than pretended
away, because a file that has already run cannot be split without renaming it:

- `core/001_schema.sql` is the shared spine: it creates the base table for every role (accounts,
  courses, jobs, internships, applications, reports, notifications). The role folders own those
  tables now; the file is where they were born.
- `provider/006_widen_url_columns.sql` widens URL columns on courses, internships, jobs and
  providers in one pass.
- `provider/008_shape_parity.sql` makes the relational store a faithful projection of the shipped
  dataset, across the catalogue and the opportunity rows together.

New work does not add to them. A change to one role's tables goes in that role's folder.
