#!/usr/bin/env python3
"""Count what the MySQL migrations actually leave behind, and compare it with the ERD.

    python3 count-schema-objects.py /path/to/HuntYourTrack

Why this exists: the repository states four different counts for one schema (31 tables in
component.puml, 46 objects in DEPLOYMENT.md, 50 in the generated ERD, and whatever the migrations
say). This script is the last of those, computed the only way that can be checked: replay every
statement the migrator runs, in the order the manifest lists it, and count what is left.

The rules it applies, which are the rules migrate.js applies:

  * the order is database/mysql/manifest.json, top to bottom. The folder is a taxonomy, the manifest
    is the schedule. Nothing sorts by file name.
  * CREATE TABLE adds a table. CREATE VIEW adds a view. DROP TABLE removes one.
  * RENAME TABLE moves a name and keeps its kind. This matters: 016_accounts.sql creates the one
    account table by renaming app_users to accounts, so a count that only follows CREATE TABLE
    misses accounts entirely and the ERD then draws it as an empty box.
  * schema_migrations is created by backend/db/migrate.js, not by a migration, so it is reported
    separately. A live database holds it; a count of "what the migrations create" does not.

Every number this prints says whether schema_migrations is in it. That is the part the four
documents disagreed about.
"""
import json
import os
import re
import sys

def main(root):
    manifest_path = os.path.join(root, "database", "mysql", "manifest.json")
    manifest = json.load(open(manifest_path))["migrations"]
    state = {}
    for entry in manifest:
        path = os.path.join(root, "database", "mysql", entry["folder"], entry["file"])
        sql = re.sub(r"--[^\n]*", "", open(path, encoding="utf-8", errors="replace").read())
        for statement in re.split(r";\s*\n", sql):
            s = statement.strip()
            if not s:
                continue
            m = re.match(r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([A-Za-z_0-9]+)`?", s, re.I)
            if m:
                state[m.group(1)] = "table"
                continue
            m = re.match(r"CREATE\s+(?:OR\s+REPLACE\s+)?(?:ALGORITHM\s*=\s*\w+\s+)?"
                         r"(?:DEFINER\s*=\s*\S+\s+)?(?:SQL\s+SECURITY\s+\w+\s+)?VIEW\s+`?([A-Za-z_0-9]+)`?",
                         s, re.I)
            if m:
                state[m.group(1)] = "view"
                continue
            m = re.match(r"DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?`?([A-Za-z_0-9]+)`?", s, re.I)
            if m:
                state.pop(m.group(1), None)
                continue
            m = re.match(r"RENAME\s+TABLE\s+`?([A-Za-z_0-9]+)`?\s+TO\s+`?([A-Za-z_0-9]+)`?", s, re.I)
            if m:
                kind = state.pop(m.group(1), "table")
                state[m.group(2)] = kind

    tables = sorted(n for n, k in state.items() if k == "table")
    views = sorted(n for n, k in state.items() if k == "view")
    print(f"migrations replayed: {len(manifest)}")
    print(f"tables: {len(tables)}")
    print(f"views:  {len(views)}  {views}")
    print(f"objects the migrations leave (tables + views, WITHOUT schema_migrations): {len(tables) + len(views)}")
    print(f"objects in a live database (WITH schema_migrations):                        {len(tables) + len(views) + 1}")

    erd_path = os.path.join(root, "docs", "architecture", "erd.puml")
    if os.path.exists(erd_path):
        drawn = re.findall(r'^\s*entity "([^"]+)" as ([a-z_0-9]+)', open(erd_path).read(), re.M)
        aliases = [a for _, a in drawn]
        unique = sorted(set(aliases))
        print(f"\nerd.puml declares {len(aliases)} entities, {len(unique)} of them distinct")
        duplicated = sorted({a for a in aliases if aliases.count(a) > 1})
        if duplicated:
            print(f"  drawn more than once: {duplicated}")
        expected = set(tables) | set(views) | {"schema_migrations"}
        missing = sorted(expected - set(unique))
        extra = sorted(set(unique) - expected)
        if missing:
            print(f"  in the migrations but NOT drawn: {missing}")
        if extra:
            print(f"  drawn but not in the migrations: {extra}")
        if not missing and not extra and not duplicated:
            print("  the drawing matches the migrations")

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
