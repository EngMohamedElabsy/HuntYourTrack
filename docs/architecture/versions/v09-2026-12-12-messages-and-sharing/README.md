# V9 - Messages and sharing

**12 Dec 2026** | issues #1809, #1928 | commit `2ddbbb6e` | 42 tables, 2 views, 489 columns, 54 foreign keys

## The diagrams

### The ERD for V9

![v9-erd](v9-erd.png)

[PDF](v9-erd.pdf) | [SVG](v9-erd.svg) | [PlantUML source](v9-erd.puml)

Drawn from the migrations replayed at `2ddbbb6e`, not from today's schema: the `CREATE TABLE`, `CREATE VIEW`, `ALTER TABLE`, `RENAME TABLE` and `DROP TABLE` statements applied in manifest order. The counts in the title are that replay's own output.

## What changed from the version before

Added: `message_reactions`, `profile_publications`

## What this version is

`message_reactions` and `profile_publications` arrive.

## Design, UI/UX and screenshot material in this version

- none

---
[Previous: V8](../v08-2026-12-12-forty-table-plateau/README.md) | [All versions](../README.md) | [Next: V10](../v10-2026-12-13-achievements-and-admin/README.md)
