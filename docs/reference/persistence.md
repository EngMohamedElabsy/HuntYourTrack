# What is stored where

The rule: when a page is served by the app itself (127.0.0.1:3000, or any page with `?api=` pointed at
it) and somebody is signed in, what they create is recorded in MySQL against their account. When it is
not - opened as a file, or from the static host - the page keeps the same thing in that browser's
`localStorage` and nothing leaves the machine. A few things are browser-only either way, and they are
the ones in bold below.

| What a person does | On the server | Also in the browser | Reload | Restart | Different machine |
| --- | --- | --- | --- | --- | --- |
| Sign in | `accounts`, `app_sessions` | `hyt_token`, `hyt_session_user` | yes | yes | yes, sign in again |
| Save a course, internship or job | `saved_items` (`POST /saves`) | `hyt_saved_bookmarks` | yes | yes | yes, when signed in |
| Build a roadmap | `user_roadmaps` (`PUT /roadmap`) | `hyt_roadmap::<user>::<track>` | yes | yes | yes, when signed in |
| Apply to an opportunity | `opportunity_applications` | - | yes | yes | yes |
| Report a course | `reports`, `moderation_queue` (`POST /reports`) | `hyt_course_reports_v1` | yes | yes | yes, when signed in |
| Theme, language, dock and rail settings | **nothing** | `hyt_theme`, `hyt_lang`, `hyt_ui_prefs_v1`, `hyt_dock_mode`, `hyt_dock_labels`, `hyt_rail_pinned` | yes | yes | **no** |
| A CV uploaded for ATS checking | **nothing**: the file never leaves the browser | `hyt_cv_file_name` | yes | yes | **no** |
| Recent searches, support chats, admin hidden rows | **nothing** | `hyt_recent_searches_v1`, `hyt_support_chats_v1`, `hyt_admin_*` | yes | yes | **no** |
| Everything, with no database at all (lite mode) | `.data/lite-state.json` on the machine serving the site | the keys above | yes | yes | yes, if that file moves with it |

The page decides which of the two it is in `frontend/js/api-config.js`: `HYT_API_CONFIG.useServer` is
true only when the page came from a server that answered `/api/v1/health` on its own origin, or when
`?api=` named one. `frontend/js/server-mode.js` is the only place a page then talks to the API, and
`frontend/js/roadmap-graph.js` shows the choice on screen: the badge under the roadmap reads "Saved to
your account" when the server took the write and "Saved in this browser" when it did not.

Measured on the local full stack, 2026-12-10, MySQL 8.0.44 and MongoDB 7.0.21, app on 127.0.0.1:3000
at fca1c924: `PUT /api/v1/roadmap` as the demo student wrote `user_roadmaps`, the app was restarted, and
`GET /api/v1/roadmap` returned the same payload with the same `updatedAt`; `POST /api/v1/saves` then
`GET /api/v1/saves` returned the row it had written.

The one to remember for a demo on another machine: a roadmap moves with the account, and the per-course
done ticks that used to sit beside it do not. They were `hyt_roadmap_done_<trackId>` in the browser,
written by a script no page loaded, and that script has since been deleted: nothing reads or writes that
key now, so a demo shows the roadmap record and nothing else.
