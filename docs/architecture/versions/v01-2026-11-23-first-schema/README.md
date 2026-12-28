# V1 - First schema

**23 Nov 2026** | issues #120, US34 | commit `9f91a880` | 5 tables, 0 views, 38 columns, 4 foreign keys

## The diagrams

### The ERD for V1

![v1-erd](v1-erd.png)

[PDF](v1-erd.pdf) | [SVG](v1-erd.svg) | [PlantUML source](v1-erd.puml)

Drawn from the migrations replayed at `9f91a880`, not from today's schema: the `CREATE TABLE`, `CREATE VIEW`, `ALTER TABLE`, `RENAME TABLE` and `DROP TABLE` statements applied in manifest order. The counts in the title are that replay's own output.

## What changed from the version before

Added: `course_enrollments`, `opportunity_applications`, `student_profiles`, `user_sessions`, `users`

## What this version is

The first SQL file, `database/mysql/01_schema_init.sql`, with five tables: users, student profiles, sessions, course enrolments and applications. Everything before it is design.

## Design, UI/UX and screenshot material in this version

- none

---
[Previous: V0](../v00-2026-10-24-design-only/README.md) | [All versions](../README.md) | [Next: V2](../v02-2026-11-23-modular-backend/README.md)
