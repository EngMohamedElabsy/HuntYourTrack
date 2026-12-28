# core — what no single role owns

Identity, sessions and conversations. Four roles read these tables and none of them owns them: an
employer and a student share one `accounts` row shape and one thread, and filing `accounts` under
either folder would have been a guess about who the table belongs to.

## What belongs here

- **Accounts and identity.** `accounts` is the one account table; `users` and `app_users` are
  compatibility views over it, so the first-generation routers and the current API keep reading
  the names they know. `roles`, `app_sessions`, `sessions`, `app_password_resets`.
- **Conversations.** `message_threads`, `messages`, `message_reactions` — every role talks in the
  same thread store.
- **The shared spine.** `core/001_schema.sql` creates the base table for every role. It lives here
  because it is the schema's foundation, not because the tables it creates are all shared; who owns
  each table is in `../tables.json`.
- **The run log.** `schema_migrations` (written by `backend/db/migrate.js`), `notifications`,
  `seed_runs`.

## Its migrations, in run order

The order below is the order `../manifest.json` gives them, which is the order they ran in. It is
not a sort of the file names.

**This table is a copy, and the manifest is the authority.** It exists so a reader of this folder
sees where its files sit in the run without opening the JSON. It is checked:
`tests/migration-readme-order-matches-the-manifest.test.js` fails when a seq here is not the seq
there, so the copy cannot drift silently - which is the failure a second copy has every time.

| seq | file | what it does |
| --- | --- | --- |
| 1 | `001_users_rbac.sql` | first generation: `roles`, `users` |
| 3 | `003_sessions.sql` | first generation: `sessions` |
| 6 | `001_schema.sql` | the shared spine: the base table for every role |
| 9 | `004_stale_flags.sql` | records why the stale columns live in `001_schema.sql` instead of here |
| 22 | `016_accounts.sql` | one account table, with `users` and `app_users` as views over it |
| 32 | `025_password_resets.sql` | single-use reset tokens, stored as a hash |
| 33 | `026_avatar_mediumtext.sql` | `avatar_url` holds a data URL, so it is no longer a short string |
| 38 | `031_app_users_view_keeps_status.sql` | puts `status` back on the `app_users` view |
| 40 | `033_thread_pair.sql` | one conversation per pair of accounts |
| 41 | `034_platform_thread_key.sql` | one conversation per person with the platform; runs after 033 |
| 44 | `037_message_reply_and_reaction.sql` | a message can answer one message, and carry one reaction |
| 54 | `054_thread_peer_category.sql` | a student-to-student conversation is its own category, not an admin thread |
| 55 | `055_accounts_full_name_ar.sql` | an account can carry its Arabic name, with a generated column holding the folded form the people search compares |
| 58 | `058_account_media.sql` | the bytes behind an account photo, stored once, with a URL in the row |
| 60 | `060_achievement_evidence_media.sql` | the picture of a certificate is stored the same way, and the achievement row keeps its id |
| 64 | `064_widen_course_duration.sql` | a duration is prose from the source, so the column holds 255 characters rather than cutting the sentence at 120 |
| 66 | `066_course_duration_is_text.sql` | a duration is a sentence of unbounded length, so the column holds text and the card does the shortening |
| 68 | `068_job_pictures.sql` | the posting's own picture lives on the row, so the export writes the file and nothing writes past the database |
| 69 | `069_internship_pictures.sql` | the internship's picture lives on its row too, the same seam one table over |
| 70 | `070_accounts_full_name_ar_fold.sql` | the folded Arabic name drops the standalone hamza and the space inside a name, so هناء is found by هنا and عبد الله by عبدالله |

## Tables it owns

`accounts`, `users`, `app_users`, `roles`, `app_sessions`, `sessions`, `app_password_resets`,
`message_threads`, `messages`, `message_reactions`, `notifications`, `seed_runs`,
`account_media`, `schema_migrations`.
