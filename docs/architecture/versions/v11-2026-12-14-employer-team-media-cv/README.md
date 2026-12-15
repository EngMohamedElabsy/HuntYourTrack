# V11 - Employer team, media and CV files

**14 Dec 2026** | issues #2417, #2472, #2473 to #2484 | commit `a0c341b3` | 48 tables, 2 views, 541 columns, 63 foreign keys

## The diagrams

### The ERD for V11

![v11-erd](v11-erd.png)

[PDF](v11-erd.pdf) | [SVG](v11-erd.svg) | [PlantUML source](v11-erd.puml)

Drawn from the migrations replayed at `a0c341b3`, not from today's schema: the `CREATE TABLE`, `CREATE VIEW`, `ALTER TABLE`, `RENAME TABLE` and `DROP TABLE` statements applied in manifest order. The counts in the title are that replay's own output.

## What changed from the version before

Added: `account_media`, `cv_files`, `employer_invitations`, `employer_members`

## What this version is

The current shape: `employer_members` and `employer_invitations` (#2417), `account_media` (#2472), `cv_files`. Nothing has changed since `a0c341b3` on 14 December at 12:50.

## Design, UI/UX and screenshot material in this version

- `docs/card-audit/` - the card evidence set: course, internship and job card fronts and backs at 390
  and 1280, the flip and hover states, the row and plate captures, and three walkthrough videos (61 files).
  Deleted at the owner's request on 15 December 2026; every file is still readable at
  `git show fddf0f32:docs/card-audit/`.
- `docs/design/UX&UI New/README.md`

---
[Previous: V10](../v10-2026-12-13-achievements-and-admin/README.md) | [All versions](../README.md)
