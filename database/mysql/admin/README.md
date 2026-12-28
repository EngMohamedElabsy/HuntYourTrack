# admin — the console's decisions

The admin side is not "everything with an admin id on it". It is the rows a decision produces, and
the record of who decided what: a permission held, a posting approved, an account suspended, a
report resolved, a record verified, a service action taken. The account those decisions are taken
with lives in `core/`; the decision is here.

## What belongs here

- **Who may decide.** `admin_scopes` (which permissions an account holds) and the hierarchy that
  says which administrator heads whom (`032_admin_hierarchy.sql`).
- **Decisions about accounts.** `025_account_status.sql` — suspended or removed, held by the server
  rather than painted from browser storage.
- **Decisions about content.** `moderation_queue`, and `reports` with the conversation a report
  opens (`035_report_thread.sql`).
- **Decisions about records.** `verification_runs` and `record_verifications`: what was checked,
  against which page, and what the page said.
- **Decisions about services.** `service_actions`: every control an admin pressed and what came of
  it, with the probe that followed.

## Its migrations, in run order

The order below is the order `../manifest.json` gives them, which is the order they ran in.

| seq | file | what it does |
| --- | --- | --- |
| 18 | `013_record_verifications.sql` | the verification pass and its records |
| 20 | `015_service_actions.sql` | every control an admin pressed on a service |
| 31 | `025_account_status.sql` | an account can be suspended or removed, and the server holds it |
| 39 | `032_admin_hierarchy.sql` | an administrator can head other administrators |
| 42 | `035_report_thread.sql` | a report gets a conversation; runs after 033 and 034 |
| 51 | `051_admin_head_transfer.sql` | at most one primary administrator, enforced by the schema, and the log of every handover |
| 52 | `052_admin_scope_account_id.sql` | `admin_scopes.user_id` becomes `account_id`, the name every other admin table uses |

## Tables it owns

`admin_scopes`, `admin_head_transfers`, `moderation_queue`, `reports`, `record_verifications`,
`verification_runs`, `service_actions`.
