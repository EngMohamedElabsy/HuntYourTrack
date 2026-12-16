# V8 - The forty-table plateau

**9 to 12 Dec 2026** | issues #858, US372 | commit `75e9ef81` | 40 tables, 2 views, 477 columns, 50 foreign keys

## The diagrams

### The ERD for V8

![v8-erd](v8-erd.png)

[PDF](v8-erd.pdf) | [SVG](v8-erd.svg) | [PlantUML source](v8-erd.puml)

Drawn from the migrations replayed at `75e9ef81`, not from today's schema: the `CREATE TABLE`, `CREATE VIEW`, `ALTER TABLE`, `RENAME TABLE` and `DROP TABLE` statements applied in manifest order. The counts in the title are that replay's own output.

## What changed from the version before

Added: `app_password_resets`

## What this version is

The longest plateau: 40 tables held for three days while password reset, applications, the provider seat, threads and admin scopes grew inside them. Eight columns are added and no table is.

## Design, UI/UX and screenshot material in this version

- `docs/product/media/404-prefix.png`
- `docs/product/media/404-root.png`
- `docs/product/media/README.md`
- `docs/product/media/for-you-sign-in.png`
- `docs/product/media/for-you-signed-out.png`
- `docs/product/screenshots/01-landing.png`
- `docs/product/screenshots/02-catalogue.png`
- `docs/product/screenshots/03-student.png`
- `docs/product/screenshots/04-employer.png`
- `docs/product/screenshots/05-admin.png`
- `docs/product/screenshots/06-mobile.png`

---
[Previous: V7](../v07-2026-12-09-service-actions/README.md) | [All versions](../README.md) | [Next: V9](../v09-2026-12-12-messages-and-sharing/README.md)
