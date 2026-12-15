# V10 - Achievements and the admin hierarchy

**13 Dec 2026** | issues #2031, #2032, #2033, #2053, #2132 | commit `355277b8` | 44 tables, 2 views, 507 columns, 56 foreign keys

## The diagrams

### The ERD for V10

![v10-erd](v10-erd.png)

[PDF](v10-erd.pdf) | [SVG](v10-erd.svg) | [PlantUML source](v10-erd.puml)

Drawn from the migrations replayed at `355277b8`, not from today's schema: the `CREATE TABLE`, `CREATE VIEW`, `ALTER TABLE`, `RENAME TABLE` and `DROP TABLE` statements applied in manifest order. The counts in the title are that replay's own output.

## What changed from the version before

Added: `admin_head_transfers`, `student_achievements`
Removed: `student_achievements`

## What this version is

`student_achievements` lands (#2031), is reverted an hour later (#2032) and re-lands keyed to `accounts` (#2033). `admin_head_transfers` arrives, `admin_scopes.user_id` is renamed to `account_id` (#2132), and the schema moves into role folders ordered by a manifest.

## Design, UI/UX and screenshot material in this version

- `docs/card-audit/01-course-front-1280.png`
- `docs/card-audit/02-course-back-1280.png`
- `docs/card-audit/03-internship-front-1280.png`
- `docs/card-audit/04-job-front-1280.png`
- `docs/card-audit/05-job-back-1280.png`
- `docs/card-audit/06-course-front-390.png`
- `docs/card-audit/07-course-back-390.png`
- `docs/card-audit/08-internship-front-390.png`
- `docs/card-audit/09-job-front-390.png`
- `docs/card-audit/10-course-plate-1280.png`
- `docs/card-audit/11-internship-plate-1280.png`
- `docs/card-audit/back-course-1280.png`
- and 58 more, listed in the inventory

---
[Previous: V9](../v9-2026-12-12-messages-and-sharing/README.md) | [All versions](../README.md) | [Next: V11](../v11-2026-12-14-employer-team-media-cv/README.md)
