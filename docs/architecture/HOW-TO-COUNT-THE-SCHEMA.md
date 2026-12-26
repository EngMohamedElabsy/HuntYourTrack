# How to count the tables, so the number stops changing

Four documents in this repository used to state four different counts for the same MySQL schema, and none of
them said what it counted. On 16 December they were brought onto one number, stated one way. This file is the
record of how that count is made, what the answer is, and the rule for quoting it.

## The rule

A count of this schema is meaningless unless it says two things: **how** it was counted, and **whether
`schema_migrations` is in it**.

Count it by replaying the migrations, in the order `database/mysql/manifest.json` lists them, and count what is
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

Run against `main` at `87b888ff`:

```
$ python3 tools/count-schema-objects.py /path/to/HuntYourTrack
migrations replayed: 66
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
| `docs/reference/DEPLOYMENT.md` | "50 objects (48 tables and the 2 views)" | corrected on 16 December; it said 46 objects (44 tables) before that |
| `docs/architecture/erd.puml` | "48 tables, 2 views, plus the migrator's `schema_migrations`" | the right count, in the same words as the sentence above, since 16 December. It used to say "49 tables", which counted the migrator's own table as one of the migrations' |
| `docs/architecture/README.md` | nothing | it is a route map now and carries no count of its own, so there is nothing there to go stale |
| the migrations, replayed | 48 tables and 2 views, 50 objects, 51 with `schema_migrations` | this one |

## The two defects the count used to expose in the drawing, and where they went

The script also compares `erd.puml` with the migrations. Until 138370c9 it found two problems that no count
of the drawing could reveal on its own:

```
erd.puml declares 52 entities, 50 of them distinct
  drawn more than once: ['provider_connector_runs', 'provider_connectors']
  in the migrations but NOT drawn: ['accounts']
```

- `accounts` was missing, so the generator drew it as an empty box while the keys that named it pointed at
  the view that took its name. The cause was rule 4 above: `make-erd.py` followed `CREATE TABLE` and not
  `RENAME TABLE`.
- `provider_connectors` and `provider_connector_runs` were each defined twice, because `make-erd.py` listed
  both under "Catalogue" and again under "Provider connectors".

Both were fixed in `make-erd.py` in 138370c9, which also taught it `DROP TABLE` and `CREATE VIEW`, and the
drawing now agrees with the replay:

```
erd.puml declares 51 entities, 51 of them distinct
  the drawing matches the migrations
```

That last line is the one to look for after any migration. If it is replaced by a list of names, the
generator and the migrations have drifted apart again and `make-erd.py` is where to look.

## The script

`tools/count-schema-objects.py` in this folder does the replay and the comparison. It takes the path to a
clone and prints the counts above, then tells you what the drawing gets wrong. Run it after any migration and
before quoting a number.

```bash
git clone https://github.com/EngMohamedelabsy/HuntYourTrack.git
python3 HuntYourTrack/docs/architecture/tools/count-schema-objects.py HuntYourTrack
```
