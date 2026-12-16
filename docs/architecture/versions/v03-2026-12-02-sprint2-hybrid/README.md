# V3 - Sprint 2 hybrid

**2 Dec 2026** | issues #158, US35 | commit `0f6f910b` | 8 tables, 0 views, 82 columns, 6 foreign keys

## The diagrams

### The ERD for V3

![v3-erd](v3-erd.png)

[PDF](v3-erd.pdf) | [SVG](v3-erd.svg) | [PlantUML source](v3-erd.puml)

Drawn from the migrations replayed at `0f6f910b`, not from today's schema: the `CREATE TABLE`, `CREATE VIEW`, `ALTER TABLE`, `RENAME TABLE` and `DROP TABLE` statements applied in manifest order. The counts in the title are that replay's own output.

## What changed from the version before

Added: `completion_verifications`
Removed: `course_enrollments`, `user_sessions`

## What this version is

`01_schema_init.sql` is deleted here and replaced by separate migration files. `course_enrollments` and `user_sessions` go; `completion_verifications` arrives.

## Design, UI/UX and screenshot material in this version

- none

---
[Previous: V2](../v02-2026-11-23-modular-backend/README.md) | [All versions](../README.md) | [Next: V4](../v04-2026-12-08-project-tree/README.md)
