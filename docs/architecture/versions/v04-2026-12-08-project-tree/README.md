# V4 - The project tree

**8 Dec 2026** | issues #197, US74 | commit `77d9db6c` | 29 tables, 0 views, 315 columns, 39 foreign keys

## The diagrams

### The ERD for V4

![v4-erd](v4-erd.png)

[PDF](v4-erd.pdf) | [SVG](v4-erd.svg) | [PlantUML source](v4-erd.puml)

Drawn from the migrations replayed at `77d9db6c`, not from today's schema: the `CREATE TABLE`, `CREATE VIEW`, `ALTER TABLE`, `RENAME TABLE` and `DROP TABLE` statements applied in manifest order. The counts in the title are that replay's own output.

## What changed from the version before

Added: `admin_scopes`, `app_sessions`, `app_users`, `applications`, `course_completions`, `course_skills`, `courses`, `follows`, `internship_skills`, `internships`, `job_skills`, `jobs`, `message_threads`, `messages`, `moderation_queue`, `notifications`, `providers`, `reports`, `saved_items`, `seed_runs`, `user_roadmaps`

## What this version is

The project tree: 21 tables in one commit, and the shape the product still has. Identity, catalogue, opportunities, messaging and trust all appear.

## Design, UI/UX and screenshot material in this version

- none

---
[Previous: V3](../v03-2026-12-02-sprint2-hybrid/README.md) | [All versions](../README.md) | [Next: V5](../v05-2026-12-08-same-day-buildout/README.md)
