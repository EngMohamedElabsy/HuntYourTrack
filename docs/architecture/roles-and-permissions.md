# Roles and permissions, as they actually behave

There are four account types and five places that know about them. That is the whole story, and
most of what goes wrong here comes from the fifth place.

Measured against a running `lite` server: every role signed in, then every interesting path called
as each role and as nobody. The table in section 4 is that run, not a reading of the code.

---

## 1. The four roles

| Role | What it is | Where its page is |
|------|------------|-------------------|
| `student` | The person the product is for: browse, save, plan, apply | `pages/student.html` |
| `employer` | Publishes postings, screens applicants | `pages/employer.html` |
| `admin` | The console, behind seven named permissions | `pages/admin.html` |
| `provider` | A course provider's own seat, bound to one provider slug | `pages/provider.html` |

`accounts.role` is an ENUM of those four. The `provider` value was added by
`database/mysql/provider/030_provider_accounts.sql`, which also added `accounts.provider_slug` and
extended `messages.sender_role`. The same migration deliberately leaves provider rows out of the
legacy `users` view, because that view maps role with `CASE admin 3, employer 2, ELSE 1` and a
provider would have read as a student through it.

## 2. How a session is decided

A sign-in returns an opaque bearer token. The server stores `sha256(token)` in `app_sessions` with
`expires_at` and `revoked_at`. `backend/middleware/auth.js` resolves a request in this order:

1. no `Bearer` header, or a token starting `simulated-token-`, is not a session at all;
2. the token must match a row that is not revoked and not expired;
3. the account's `status` must be exactly `active`; an unreadable status is refused rather than
   assumed;
4. the account's `admin_scopes` rows are loaded onto the request.

Then `requireAuth` (401 without a session), `requireRole(...)` (403 for the wrong role) and
`requireScope(scope)` (403 for an admin without that grant). An admin holding no scopes holds no
permissions: the empty list is refused, never read as "all of them" (`auth.js:62`).

The seven scopes are `approve_posts`, `moderate_reports`, `answer_support`, `manage_users`,
`manage_catalogue`, `view_numbers`, `manage_settings` (`backend/lib/admin-scopes.js`).

## 3. What is gated, and how

**The API is the only real gate.** Every account route reads the user id from the token, never
from the body or the query.

**The page gate is client-side.** `guard.js` is the first script on three pages, with
`data-allowed-roles`:

| Page | Guard attribute |
|------|-----------------|
| `pages/student.html:48` | `data-allowed-roles="student"` |
| `pages/employer.html:47` | `data-allowed-roles="employer"` |
| `pages/admin.html:103` | `data-allowed-roles="admin"` |

Every other page, `pages/provider.html` included, has no guard. Measured: `GET /pages/admin.html`
answers 200 with no session at all, and so does every `/data/*.json` mirror file. What a visitor
gets is 343 KB of console markup, hidden by the guard's own stylesheet once it decides. The data
behind it is refused by the API; the structure of the console is not.

The guard resolves `/auth/me` with a 10-second timeout and then does exactly one of four things:

- **reveals the page** when the role is allowed;
- **the signed-out card** when there is no session but this browser has had an account;
- **the wrong-workspace card** when the session is valid and the role is not allowed;
- **a redirect to `auth.html`** only when the session itself cannot be used (401, expired) or
  cannot be verified at all (`auth_error`).

While it decides, it also holds every `/api/v1/` call and every `/data/*.json` read on a refused
page, so a page that is not for you does not quietly fetch its own data and log three 403s.

## 4. The matrix, measured

`anon` is no session. Everything is `/api/v1`.

| Path | anon | student | employer | admin | provider |
|------|------|---------|----------|-------|----------|
| `/admin/stats`, `/admin/users`, `/admin/pipeline` | 401 | 403 | 403 | **200** | 403 |
| `/approvals` (needs `approve_posts`) | 401 | 403 | 403 | **200** | 403 |
| `/provider/me` | 401 | 403 | 403 | 403 | **200** |
| `/employer/applicants` | 401 | 403 | **200** | **200** | 403 |
| `/employers/me/followers` | 401 | 403 | **200** | **200** | 403 |
| `/roadmap`, `/saves`, `/follows`, `/notifications`, `/achievements`, `/applications`, `/threads` | 401 | 200 | 200 | 200 | 200 |
| `/profile/publish` | 401 | 200 | 200 | 200 | 200 |
| `/profiles`, `/courses`, `/providers`, `/jobs`, `/internships`, `/search`, `/tracks`, `/meta/facets`, `/stats`, `/health`, `/data/*` | 200 | 200 | 200 | 200 | 200 |
| `/people`, `/saved-searches` | 401 | 200 | 200 | 200 | 200 |

Two things to read out of that table.

**The account surfaces are not role-gated, on purpose.** A roadmap, a saved list, a follow, an
achievement and a thread belong to an account, not to a student role, and the row is scoped by the
token. So an employer can hold a roadmap and it is theirs alone. That is a defensible model, but
it means nothing in the API says "this is a student surface". Only the client decides not to draw
it.

**The admin is allowed the employer's applicant list.** `GET /employer/applicants` answers 200 for
an admin as well as an employer (`postings.api.routes.js`). That is the intended reading of an
administrator account, and it is worth knowing when a scope is added.

## 5. The defect: a signed-in admin shown a sign-in form

This is the one that was reported from the top. A head administrator opened a student page while
signed in, and got a sign-in form. Every such person reads that as being logged out, and it was
reported as "the console is unreachable".

The cause was in `guard.js`: a session on a page for another role was bounced to
`auth.html?error=unauthorized`, and that page paints a sign-in form. Nothing was wrong with the
session, so the fix was to stop treating "wrong page" as "no session":

- `showWrongWorkspace(user)` (guard.js:226-292) draws a card instead: which workspace this page is,
  which account they hold, one press to the workspace they do hold, and the way back to the site;
- the session is not cleared, and the page's own reads are answered with a 403 instead of being
  sent;
- the card names the role from the verified session, not from storage.

The code in `main` today is the fixed version. `guard.js:226` carries the reason in a comment, and
`guard.js:135` carries the same lesson for the signed-out case: a browser that has signed in
before is not a first-time visitor, so it gets a signed-out card and not the demo preview.

### What is still inconsistent

The fix removed the sign-in form. It did not make the five places that know about roles agree.

1. **`auth.js:330-335` says an admin may return to `student.html`, `employer.html` and
   `onboarding.html`.** `pages/student.html:48` says only `student` may open it. So an
   administrator who follows a link to a student page, or a student page that redirects back after
   sign-in, lands on the wrong-workspace card with "Open the admin console". The session survives
   and the card is honest, but the two files disagree about a fact both of them state.
2. **`guard.js:247-252` maps every role that is not admin or employer to the student dashboard**,
   and calls them "a student". A provider is not a student. A provider who reaches
   `student.html` is told they are a student and offered a button to `student.html`.
3. **`pages/provider.html` has no guard at all.** It reads `/provider/me` and refuses a page that
   names a different provider, which is the right check for the data, but there is no page-level
   statement that the page belongs to a provider seat.
4. **The dock model does not know the provider role.** `dock-model.js:33` maps student, employer
   and admin to their pages; provider is absent, so a signed-in provider gets the five public
   destinations and no route to their own page (see the navigation audit).

## 6. Where a role is decided

Five files, and four of them have a provider entry:

| File | What it decides | Knows provider? |
|------|-----------------|-----------------|
| `backend/middleware/auth.js` | what the API allows | yes, through `role` |
| `frontend/js/guard.js` | which page opens | no |
| `frontend/js/dock-model.js` | which destinations a role's dock shows | **no** |
| `frontend/js/topbar-account.js:18` | the account menu's portal link and its rows | yes |
| `frontend/js/auth.js:263-269, 330-335` | where a sign-in lands, and which pages it may return to | yes |

Adding a fifth role means editing five files and remembering all five. There is no single table
that says "a provider has these destinations and may open these pages".
