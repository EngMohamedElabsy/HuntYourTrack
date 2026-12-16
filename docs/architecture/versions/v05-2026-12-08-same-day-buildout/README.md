# V5 - Same-day build-out

**8 Dec 2026** | issues #402, #448, #483, #495, #531 | commit `a0ca5dda` | 36 tables, 0 views, 406 columns, 43 foreign keys

## The diagrams

### The ERD for V5

![v5-erd](v5-erd.png)

[PDF](v5-erd.pdf) | [SVG](v5-erd.svg) | [PlantUML source](v5-erd.puml)

Drawn from the migrations replayed at `a0ca5dda`, not from today's schema: the `CREATE TABLE`, `CREATE VIEW`, `ALTER TABLE`, `RENAME TABLE` and `DROP TABLE` statements applied in manifest order. The counts in the title are that replay's own output.

## What changed from the version before

Added: `connector_sources`, `employer_postings`, `provider_connector_runs`, `provider_connectors`, `record_verifications`, `skill_index`, `verification_runs`

## What this version is

Five merges on one afternoon, 30, 32, 33, 35 and 36 tables: employer postings, the connector registry, connector sources, record verification and the skill index. One drawing, made at the last of the five.

## Design, UI/UX and screenshot material in this version

- `docs/architecture/planned-architecture/2026-11-02/DESIGNS.md`

---
[Previous: V4](../v04-2026-12-08-project-tree/README.md) | [All versions](../README.md) | [Next: V6](../v06-2026-12-09-accounts-and-two-views/README.md)
