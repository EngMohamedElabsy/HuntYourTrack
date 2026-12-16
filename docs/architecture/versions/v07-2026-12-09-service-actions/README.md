# V7 - Service actions

**9 Dec 2026** | issues #581, #601, US249, US277, US301 | commit `4d9f32ed` | 39 tables, 2 views, 462 columns, 49 foreign keys

## The diagrams

### The ERD for V7

![v7-erd](v7-erd.png)

[PDF](v7-erd.pdf) | [SVG](v7-erd.svg) | [PlantUML source](v7-erd.puml)

Drawn from the migrations replayed at `4d9f32ed`, not from today's schema: the `CREATE TABLE`, `CREATE VIEW`, `ALTER TABLE`, `RENAME TABLE` and `DROP TABLE` statements applied in manifest order. The counts in the title are that replay's own output.

## What changed from the version before

Added: `service_actions`

## What this version is

`service_actions` arrives with the health and connector work.

## Design, UI/UX and screenshot material in this version

- `docs/design/header-search.md`

---
[Previous: V6](../v06-2026-12-09-accounts-and-two-views/README.md) | [All versions](../README.md) | [Next: V8](../v08-2026-12-12-forty-table-plateau/README.md)
