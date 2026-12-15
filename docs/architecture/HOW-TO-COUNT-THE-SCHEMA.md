# How to count the tables, so the number stops changing

Four documents in this repository state four different counts for the same MySQL schema. None of them says
what it counted. This file is the record of how the count is actually made, what the answer is, and the rule
for quoting it.

## The rule

A count of this schema is meaningless unless it says two things: **how** it was counted, and **whether
`schema_migrations` is in it**.

Count it by replaying the migrations, in the order `database/sql/manifest.json` lists them, and count what is
left:

1. `CREATE TABLE` adds a table.
2. `CREATE VIEW` adds a view.
3. `DROP TABLE` removes one.
4. `RENAME TABLE` moves a name and keeps its kind. **This is the step that matters most.**
   `016_accounts.sql` creates the one account table by renaming `app_users` to `accounts`, so a count that
   follows only `CREATE TABLE` does not see `accounts` at all.
5. `schema_migrations` is created by `backend/db/migrate.js`, not by a migration. Report it separately.

The order is the manifest, never the file name. The folders are a taxonomy; the manifest is the schedule.

## The answer

Run against `main` at `503607a7`:

```
$ python3 tools/count-schema-objects.py /path/to/HuntYourTrack
migrations replayed: 61
tables: 48
views:  2  ['app_users', 'users']
objects the migrations leave (tables + views, WITHOUT schema_migrations): 50
objects in a live database (WITH schema_migrations):                        51
```

So the sentence to use is: **48 tables and 2 views, which is 50 objects, and 51 in a live database once the
migrator's own `schema_migrations` is counted.**

## What each source in the repository says, and why it is wrong

| Source | It says | What happened |
| --- | --- | --- |
| `docs/architecture/component.puml` | "31 tables" | written years ago and never revisited; the schema has grown by two generations since |
| `docs/DEPLOYMENT.md` | "46 objects (44 tables and the 2 views)" | it was true when written; four tables have been added since |
| `docs/architecture/erd.puml` | "50 tables" | the right total, the wrong contents, see below |
| `docs/architecture/README.md` | "44 tables", and "47 migration files" | both stale; the manifest now lists 61 |
| the migrations, replayed | 48 tables and 2 views, 50 objects, 51 with `schema_migrations` | this one |

## The two defects the count exposes in the drawing

The script also compares `erd.puml` with the migrations, and it finds two problems that no count of the
drawing would reveal on its own:

```
erd.puml declares 52 entities, 50 of them distinct
  drawn more than once: ['provider_connector_runs', 'provider_connectors']
  in the migrations but NOT drawn: ['accounts']
```

- `accounts` is missing, so the generator draws it as an empty box while 34 foreign keys point at it. The
  cause is rule 4 above: `make-erd.py` follows `CREATE TABLE` and not `RENAME TABLE`.
- `provider_connectors` and `provider_connector_runs` are each defined twice, because `make-erd.py` lists
  both under "Catalogue" and again under "Provider connectors".

Both belong in `make-erd.py`, and both are fixed only in the ERD sources in this folder, not in the
repository.

## The script

`tools/count-schema-objects.py` in this folder does the replay and the comparison. It takes the path to a
clone and prints the counts above, then tells you what the drawing gets wrong. Run it after any migration and
before quoting a number.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
python3 tools/count-schema-objects.py HuntYourTrack
```
