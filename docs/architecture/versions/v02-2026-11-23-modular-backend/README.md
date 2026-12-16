# V2 - Modular backend

**23 Nov 2026** | issues US38 | commit `46d94f9c` | 9 tables, 0 views, 72 columns, 7 foreign keys

## The diagrams

### The ERD for V2

![v2-erd](v2-erd.png)

[PDF](v2-erd.pdf) | [SVG](v2-erd.svg) | [PlantUML source](v2-erd.puml)

Drawn from the migrations replayed at `46d94f9c`, not from today's schema: the `CREATE TABLE`, `CREATE VIEW`, `ALTER TABLE`, `RENAME TABLE` and `DROP TABLE` statements applied in manifest order. The counts in the title are that replay's own output.

## What changed from the version before

Added: `courses_catalog`, `roles`, `sessions`, `student_course_enrollments`

## What this version is

The modular backend arrives: `roles`, `sessions`, `courses_catalog` and `student_course_enrollments` join, and the schema is split into six files.

## Design, UI/UX and screenshot material in this version

- none

---
[Previous: V1](../v01-2026-11-23-first-schema/README.md) | [All versions](../README.md) | [Next: V3](../v03-2026-12-02-sprint2-hybrid/README.md)
