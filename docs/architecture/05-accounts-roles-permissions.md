# 5. Accounts, roles and permissions

Four account types, one session mechanism, seven admin scopes.

## The four roles

| Role | What it is | Its page |
| --- | --- | --- |
| `student` | the person the product is for: browse, save, plan, apply | `pages/student.html` |
| `employer` | publishes postings, screens applicants | `pages/employer.html` |
| `admin` | the console, behind seven named permissions | `pages/admin.html` |
| `provider` | a course provider's own seat, bound to one provider slug | `pages/provider.html` |

`accounts.role` is an ENUM of those four. The `provider` value came with
`database/mysql/provider/030_provider_accounts.sql`, which also added `accounts.provider_slug` and extended
`messages.sender_role`. That migration leaves provider rows out of the legacy `users` view on purpose: the
view maps role with `CASE admin 3, employer 2, ELSE 1`, and a provider would have read as a student.

## How a session is decided

A sign-in returns an opaque bearer token. The server stores `sha256(token)` in `app_sessions` with
`expires_at` and `revoked_at`, and `backend/middleware/auth.js` resolves each request in this order:

1. no `Bearer` header, or a token starting `simulated-token-`, is not a session at all;
2. the token must match a row that is neither revoked nor expired;
3. the account's `status` must be exactly `active`; an unreadable status is refused rather than assumed;
4. the account's `admin_scopes` rows are loaded onto the request.

Then `requireAuth` answers 401 without a session, `requireRole(...)` answers 403 for the wrong role, and
`requireScope(scope)` answers 403 for an admin without that grant. An admin holding no scopes holds no
permissions: the empty list is refused, never read as "all of them".

The seven scopes (`backend/lib/admin-scopes.js`): `approve_posts`, `moderate_reports`, `answer_support`,
`manage_users`, `manage_catalogue`, `view_numbers`, `manage_settings`. The console has thirteen sections,
each mapped to one of them, and hides every section the account does not hold.

## What is gated, and how

The API is the only real gate. Every account route reads the user id from the token, never from the body or
the query.

The page gate is client-side. `guard.js` is the first script on three pages, with `data-allowed-roles`
(`student.html`, `employer.html`, `admin.html`). Every other page, `provider.html` included, has no guard,
so the markup of the admin console is served to anybody who asks for it. The data behind it is refused by
the API; the structure is not. `backend/middleware/page-gate.js` exists for the server-side version of that
gate, and `docs/project/server-page-gating-spec.md` is the spec for finishing it.

## The matrix, as measured against a running lite server

| Path | anon | student | employer | admin | provider |
| --- | --- | --- | --- | --- | --- |
| `/admin/stats`, `/admin/users`, `/admin/pipeline` | 401 | 403 | 403 | 200 | 403 |
| `/approvals` (needs `approve_posts`) | 401 | 403 | 403 | 200 | 403 |
| `/provider/me` | 401 | 403 | 403 | 403 | 200 |
| `/employer/applicants`, `/employers/me/followers` | 401 | 403 | 200 | 200 | 403 |
| `/roadmap`, `/saves`, `/follows`, `/notifications`, `/achievements`, `/applications`, `/threads` | 401 | 200 | 200 | 200 | 200 |
| `/courses`, `/providers`, `/jobs`, `/internships`, `/search`, `/tracks`, `/meta/facets`, `/stats`, `/health` | 200 | 200 | 200 | 200 | 200 |

Two readings of that table. The account surfaces are not role-gated on purpose: a roadmap, a saved list, a
follow, an achievement and a thread belong to an account rather than to a role, and the row is scoped by the
token. And an administrator is allowed the employer's applicant list, which is the intended reading of an
administrator account and worth knowing when a new scope is added.

## Where a role is decided

Five files, and two of them do not know the provider role:

| File | What it decides | Knows `provider`? |
| --- | --- | --- |
| `backend/middleware/auth.js` | what the API allows | yes, through `role` |
| `frontend/js/guard.js` | which page opens | no |
| `frontend/js/dock-model.js` | which destinations a role's dock shows | no |
| `frontend/js/topbar-account.js` | the account menu's portal link and rows | yes |
| `frontend/js/auth.js` | where a sign-in lands and which pages it may return to | yes |

Adding a role means editing five files and remembering all five. There is no single table that says "a
provider has these destinations and may open these pages".

## The inconsistencies the repository already names

`docs/architecture/roles-and-permissions.md` records them, and they are still true at `503607a7`:

1. `auth.js` says an admin may return to `student.html`, while `student.html` says only `student` may open
   it. An administrator who follows that link gets the wrong-workspace card.
2. `guard.js` maps every role that is not admin or employer to the student dashboard, so a provider is told
   they are a student and offered a button to a page they cannot use.
3. `pages/provider.html` has no page-level guard. It reads `/provider/me` and refuses a page that names a
   different provider, which is the right check for the data and not a statement that the page belongs to a
   provider seat.
4. `dock-model.js` has no provider entry, so a signed-in provider gets the public destinations and no route
   to their own page.
