# V6 - Accounts and two views

**8 to 9 Dec 2026** | issues #533, #551, #577 | commit `7dda71f5` | 38 tables, 2 views, 445 columns, 49 foreign keys

## The diagrams

### The ERD for V6

![v6-erd](v6-erd.png)

[PDF](v6-erd.pdf) | [SVG](v6-erd.svg) | [PlantUML source](v6-erd.puml)

Drawn from the migrations replayed at `7dda71f5`, not from today's schema: the `CREATE TABLE`, `CREATE VIEW`, `ALTER TABLE`, `RENAME TABLE` and `DROP TABLE` statements applied in manifest order. The counts in the title are that replay's own output.

## What changed from the version before

Added: `accounts`, `arabic_courses`, `course_attributes`, `course_listings`
Became views, no longer tables: `app_users`, `users`

## What this version is

The structural change that has confused every count since: `accounts` is created by renaming `app_users`, and `app_users` and `users` become views over it. The Arabic mirror and two course child tables arrive.

## Design, UI/UX and screenshot material in this version

- none

---
[Previous: V5](../v05-2026-12-08-same-day-buildout/README.md) | [All versions](../README.md) | [Next: V7](../v07-2026-12-09-service-actions/README.md)
