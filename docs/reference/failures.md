# Failures

Every failure this API can produce: what it means, what causes it, which module raises it, and how to fix it.

This file is generated from `backend/lib/failures.js` by `scripts/ci/render-failures-doc.js`, and `tests/failure-catalogue.test.js` fails when the two disagree. Do not edit it by hand: change the catalogue, run `node scripts/ci/render-failures-doc.js`, and the document follows.

## The envelope

Every refusal, from every layer of the server, answers with the same keys. What differs is the content: the code says which failure it is, the sentence says what happened in words a person can act on, and `fix` says what to do about it.

| key | what it is |
| --- | --- |
| `success` | always `false`. Present so a client can test one thing before reading anything else. |
| `status` | the HTTP status, repeated in the body so a log line or a cached body still carries it. |
| `code` | the stable machine code. This is what a client branches on, and it never changes meaning. |
| `error`, `message` | the same sentence under both names. `message` is the older name, kept because the frontend reads it. |
| `fix` | how to repair it: the caller's action for a 4xx, the operator's or developer's action for a 5xx. |
| `source` | the module that raised it, repo-relative and without a line number, so the fix can be found. |
| `path` | the request path that failed. |

A failure may carry more keys when it has more to say: `retryAfter` on a 429, `schema` and `hint` on a schema that is behind, `driver` with the database driver's own code and errno, `field` where a single field is at fault. Those are additions, never replacements.

An answer never carries a stack, a line number, an absolute path, a SQL statement, another account's row, or a driver's own sentence. The stack goes to the server log; the answer says which failure it is and where in the code it lives.

```json
{
  "success": false,
  "status": 401,
  "code": "AUTH_SESSION_EXPIRED",
  "error": "That session has expired. Sign in again to get a new one.",
  "message": "That session has expired. Sign in again to get a new one.",
  "fix": "Sign in again: POST /api/v1/auth/login issues a new token and the browser replaces the stored one. A client that gets this code should clear the token it holds rather than retry with it.",
  "source": "backend/middleware/auth.js",
  "path": "/api/v1/saves"
}
```

## One code per meaning

The envelope is consistent; the failures are not collapsed into it. `AUTH_REQUIRED` (nothing was sent) and `AUTH_SESSION_EXPIRED` (a token was sent and it is past its expiry) are both 401 and are different failures with different repairs. A role refusal names the role that would work; a console-scope refusal names the scope. No two codes in this catalogue share a sentence, and the test asserts it.

## The codes

| status | code | when |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED` | A field did not pass validation |
| 400 | `BODY_NOT_JSON` | The body is not JSON |
| 400 | `PARAM_NOT_SUPPORTED` | A query parameter this endpoint does not implement |
| 400 | `URL_REQUIRED` | A link preview needs a link |
| 400 | `PROFILE_FIELD_NOT_PUBLIC` | A published profile carried a field a reader is not shown |
| 401 | `AUTH_REQUIRED` | No credential on the request |
| 401 | `AUTH_SESSION_EXPIRED` | The session token has expired |
| 401 | `AUTH_SESSION_REVOKED` | The session was ended |
| 401 | `AUTH_SESSION_UNKNOWN` | The token is not a session this server issued |
| 401 | `AUTH_ACCOUNT_INACTIVE` | The account behind the session is not active |
| 401 | `AUTH_NO_ACCOUNTS` | The database has no accounts in it |
| 401 | `AUTH_BAD_CREDENTIALS` | The address and password do not match |
| 402 | `ALLOWANCE_EXHAUSTED` | A metered allowance is used up |
| 502 | `UPSTREAM_FAILED` | A service this deployment depends on failed |
| 403 | `FORBIDDEN` | This account may not do this |
| 403 | `FORBIDDEN_ROLE` | The wrong role |
| 403 | `FORBIDDEN_SCOPE` | An administrator without that console scope |
| 403 | `FORBIDDEN_OTHER_ACCOUNT` | The row belongs to somebody else |
| 404 | `NOT_FOUND` | No such row, page or file |
| 404 | `NO_ROUTE` | No route for this method and path |
| 409 | `DELETE_WOULD_ORPHAN` | Deleting this account would leave work nobody can answer |
| 409 | `CONFLICT` | The row is not in a state that allows this |
| 410 | `GONE` | The thing this request named is gone |
| 410 | `QUIZ_EXPIRED` | The quiz has expired |
| 410 | `INVITATION_GONE` | The company invitation is not open |
| 413 | `BODY_TOO_LARGE` | The body is larger than this route accepts |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | The request is not the content type the route takes |
| 422 | `VERIFICATION_FAILED` | The evidence did not verify |
| 429 | `RATE_LIMITED` | Too many attempts in this window |
| 500 | `INTERNAL` | An error this server did not plan for |
| 501 | `MODE_UNSUPPORTED` | This build does not implement that |
| 503 | `SCHEMA_BEHIND` | The database has not applied a migration this build needs |
| 503 | `DB_UNREACHABLE` | A database this server depends on did not answer |
| 503 | `DEPENDENCY_DOWN` | This deployment is degraded |

### `VALIDATION_FAILED` — 400

**A field did not pass validation.** A field in the request is missing, the wrong type, or longer than the column it is written to.

- **Caused by.** The caller sent a value the route's own validation refuses: a number where an address belongs, a blank required field, a subject past 200 characters. lib/validate.js does the checking and names the field and the limit.
- **Raised by.** backend/lib/validate.js (text, email, password, profileName, plainObject), and every route that validates a body
- **Fix.** Send the field the sentence names, as the type it states and inside the limit it states. The limits are the MAX table in backend/lib/validate.js, and they match the columns in database/sql.
- **The sentence a caller sees.** "The request was refused: a field is missing, the wrong type, or past the limit its column allows."

```json
{
  "success": false,
  "status": 400,
  "code": "VALIDATION_FAILED",
  "error": "The request was refused: a field is missing, the wrong type, or past the limit its column allows.",
  "message": "The request was refused: a field is missing, the wrong type, or past the limit its column allows.",
  "fix": "Send the field the sentence names, as the type it states and inside the limit it states. The limits are the MAX table in backend/lib/validate.js, and they match the columns in database/sql.",
  "source": "backend/lib/validate.js",
  "path": "/api/v1/auth/register"
}
```

### `BODY_NOT_JSON` — 400

**The body is not JSON.** A body arrived and it did not parse as JSON, so no field could be read at all.

- **Caused by.** express.json() raised entity.parse.failed: a truncated body, single quotes, a trailing comma, or a form-encoded post aimed at a JSON route.
- **Raised by.** backend/app.js (errorHandler), on the parser's own error
- **Fix.** Send a valid JSON body with Content-Type: application/json. A client that builds the body by hand should JSON.stringify an object rather than paste it; a form post belongs on the urlencoded parser that app.js mounts after the JSON one.
- **The sentence a caller sees.** "That request body did not parse as JSON, so nothing in it could be read."

```json
{
  "success": false,
  "status": 400,
  "code": "BODY_NOT_JSON",
  "error": "That request body did not parse as JSON, so nothing in it could be read.",
  "message": "That request body did not parse as JSON, so nothing in it could be read.",
  "fix": "Send a valid JSON body with Content-Type: application/json. A client that builds the body by hand should JSON.stringify an object rather than paste it; a form post belongs on the urlencoded parser that app.js mounts after the JSON one.",
  "source": "backend/app.js",
  "path": "/api/v1/auth/login"
}
```

### `PARAM_NOT_SUPPORTED` — 400

**A query parameter this endpoint does not implement.** The request asked for a shape of answer this list does not produce.

- **Caused by.** ?all=1 was sent to a list that pages. Only /courses and /providers answer every row in one page; every other list would answer a normal page and the caller would not be able to tell.
- **Raised by.** backend/app.js (the ?all=1 gate in front of the routers)
- **Fix.** Page the list with ?page= and ?limit= (1-200, default 20) and read totalPages from the answer. If a client really needs every row of another list, add it to ALL_SUPPORTED in backend/app.js and give the route a reasoned size.
- **The sentence a caller sees.** "?all=1 is not supported on this list. Page it with ?page= and ?limit=."

```json
{
  "success": false,
  "status": 400,
  "code": "PARAM_NOT_SUPPORTED",
  "error": "?all=1 is not supported on this list. Page it with ?page= and ?limit=.",
  "message": "?all=1 is not supported on this list. Page it with ?page= and ?limit=.",
  "fix": "Page the list with ?page= and ?limit= (1-200, default 20) and read totalPages from the answer. If a client really needs every row of another list, add it to ALL_SUPPORTED in backend/app.js and give the route a reasoned size.",
  "source": "backend/app.js",
  "path": "/api/v1/jobs?all=1"
}
```

### `URL_REQUIRED` — 400

**A link preview needs a link.** The request asked for a preview of a link and did not say which link.

- **Caused by.** The client called /link-preview with no url parameter, or with one that is only spaces. The chat sends the link a person typed, so this code means a card was asked for before a link was chosen.
- **Raised by.** backend/routes/link-preview.api.routes.js (GET /link-preview) and backend/lite/routes.js, the same route in the demo build
- **Fix.** Send the link with the request: GET /api/v1/link-preview?url=<the link>. From a page, the card was asked for before a link was picked; pick one and it asks again.
- **The sentence a caller sees.** "A link preview needs a link to preview."

```json
{
  "success": false,
  "status": 400,
  "code": "URL_REQUIRED",
  "error": "A link preview needs a link to preview.",
  "message": "A link preview needs a link to preview.",
  "fix": "Send the link with the request: GET /api/v1/link-preview?url=<the link>. From a page, the card was asked for before a link was picked; pick one and it asks again.",
  "source": "backend/routes/link-preview.api.routes.js",
  "path": "/api/v1/link-preview"
}
```

### `PROFILE_FIELD_NOT_PUBLIC` — 400

**A published profile carried a field a reader is not shown.** The payload being published names a field outside the list a published profile carries.

- **Caused by.** The payload was built by a browser or by hand rather than from the fields the share page shows. The server decides what a published profile exposes, so a field outside that list is refused instead of being dropped: dropping it would tell the student their profile carries something it does not.
- **Raised by.** backend/routes/profiles.api.routes.js (accepted()), reading the raw payload before the decoder, which would have dropped the field and hidden the fault
- **Fix.** Publish only the fields the share page shows. The list is PUBLIC_FIELDS in backend/routes/profiles.api.routes.js; remove the field the message names and publish again.
- **The sentence a caller sees.** "That published profile carries a field a reader is never shown. Remove it and publish again."

```json
{
  "success": false,
  "status": 400,
  "code": "PROFILE_FIELD_NOT_PUBLIC",
  "error": "That published profile carries a field a reader is never shown. Remove it and publish again.",
  "message": "That published profile carries a field a reader is never shown. Remove it and publish again.",
  "fix": "Publish only the fields the share page shows. The list is PUBLIC_FIELDS in backend/routes/profiles.api.routes.js; remove the field the message names and publish again.",
  "source": "backend/routes/profiles.api.routes.js",
  "path": "/api/v1/profiles/me/share"
}
```

### `AUTH_REQUIRED` — 401

**No credential on the request.** The request carried no session token, so the server does not know who is asking.

- **Caused by.** No Authorization header, or one that is not "Bearer <token>". A page calling the API before sign-in, or a fetch that dropped the header, does this.
- **Raised by.** backend/middleware/auth.js (requireAuth, requireRole, requireScope), and the same guard in backend/lite/routes.js
- **Fix.** Send Authorization: Bearer <session token>. The token comes from POST /api/v1/auth/login; the browser keeps it after sign-in (frontend/js/api.js) and sends it on every call.
- **The sentence a caller sees.** "This request needs a signed-in account: send Authorization: Bearer <session token>."

```json
{
  "success": false,
  "status": 401,
  "code": "AUTH_REQUIRED",
  "error": "This request needs a signed-in account: send Authorization: Bearer <session token>.",
  "message": "This request needs a signed-in account: send Authorization: Bearer <session token>.",
  "fix": "Send Authorization: Bearer <session token>. The token comes from POST /api/v1/auth/login; the browser keeps it after sign-in (frontend/js/api.js) and sends it on every call.",
  "source": "backend/middleware/auth.js",
  "path": "/api/v1/saves"
}
```

### `AUTH_SESSION_EXPIRED` — 401

**The session token has expired.** A token was presented and it is past the expiry the server wrote when it issued it.

- **Caused by.** app_sessions.expires_at has passed. A tab left open past the session lifetime, or a token kept in storage across days, reaches this.
- **Raised by.** backend/middleware/auth.js (explainToken, from requireAuth)
- **Fix.** Sign in again: POST /api/v1/auth/login issues a new token and the browser replaces the stored one. A client that gets this code should clear the token it holds rather than retry with it.
- **The sentence a caller sees.** "That session has expired. Sign in again to get a new one."

```json
{
  "success": false,
  "status": 401,
  "code": "AUTH_SESSION_EXPIRED",
  "error": "That session has expired. Sign in again to get a new one.",
  "message": "That session has expired. Sign in again to get a new one.",
  "fix": "Sign in again: POST /api/v1/auth/login issues a new token and the browser replaces the stored one. A client that gets this code should clear the token it holds rather than retry with it.",
  "source": "backend/middleware/auth.js",
  "path": "/api/v1/saves"
}
```

### `AUTH_SESSION_REVOKED` — 401

**The session was ended.** The token was a real session and it has been revoked: signed out, or ended by a password change or reset.

- **Caused by.** app_sessions.revoked_at is set. Sign-out sets it, and so do the password change and password reset handlers, because a password change that leaves old sessions alive is not a password change.
- **Raised by.** backend/middleware/auth.js (explainToken, from requireAuth)
- **Fix.** Sign in again with the current password. Nothing is wrong with the request; the session it used was deliberately ended.
- **The sentence a caller sees.** "That session was signed out or ended by a password change, so it no longer authenticates. Sign in again."

```json
{
  "success": false,
  "status": 401,
  "code": "AUTH_SESSION_REVOKED",
  "error": "That session was signed out or ended by a password change, so it no longer authenticates. Sign in again.",
  "message": "That session was signed out or ended by a password change, so it no longer authenticates. Sign in again.",
  "fix": "Sign in again with the current password. Nothing is wrong with the request; the session it used was deliberately ended.",
  "source": "backend/middleware/auth.js",
  "path": "/api/v1/auth/logout"
}
```

### `AUTH_SESSION_UNKNOWN` — 401

**The token is not a session this server issued.** A token was presented, and no row in the session table hashes to it.

- **Caused by.** A token from another deployment, a hand-made string, a client-side "simulated-token-*" session, or a token whose row was removed when the database was rebuilt.
- **Raised by.** backend/middleware/auth.js (explainToken, from requireAuth), backend/routes/auth.api.routes.js (/auth/session), backend/lite/routes.js
- **Fix.** Sign in again to get a token this server issued. If the session table was rebuilt, every browser needs to sign in once more.
- **The sentence a caller sees.** "That token is not a session this server issued. Sign in again to get one."

```json
{
  "success": false,
  "status": 401,
  "code": "AUTH_SESSION_UNKNOWN",
  "error": "That token is not a session this server issued. Sign in again to get one.",
  "message": "That token is not a session this server issued. Sign in again to get one.",
  "fix": "Sign in again to get a token this server issued. If the session table was rebuilt, every browser needs to sign in once more.",
  "source": "backend/middleware/auth.js",
  "path": "/api/v1/saves"
}
```

### `AUTH_ACCOUNT_INACTIVE` — 401

**The account behind the session is not active.** The session row is live, and the account it belongs to is suspended or deleted, so it authenticates nothing.

- **Caused by.** app_users.status is not "active". The status is read on every request, and a status this server cannot read is refused rather than assumed, so a missing column also lands here.
- **Raised by.** backend/middleware/auth.js (explainToken, from requireAuth)
- **Fix.** An administrator re-activates the account in the users console (PATCH /api/v1/admin/users/:id/status). Until then every token for it is refused, by design.
- **The sentence a caller sees.** "This account is not active, so its sessions do not authenticate. An administrator re-activates it in the console."

```json
{
  "success": false,
  "status": 401,
  "code": "AUTH_ACCOUNT_INACTIVE",
  "error": "This account is not active, so its sessions do not authenticate. An administrator re-activates it in the console.",
  "message": "This account is not active, so its sessions do not authenticate. An administrator re-activates it in the console.",
  "fix": "An administrator re-activates the account in the users console (PATCH /api/v1/admin/users/:id/status). Until then every token for it is refused, by design.",
  "source": "backend/middleware/auth.js",
  "path": "/api/v1/…"
}
```

### `AUTH_NO_ACCOUNTS` — 401

**The database has no accounts in it.** A sign-in was attempted against a database whose account table is empty, so no address and no password can be right.

- **Caused by.** The schema was migrated and the seed never ran, which is what a fresh checkout reaches by running npm run migrate and npm start. It is not about the address that was typed, and it is not a wrong password.
- **Raised by.** backend/routes/auth.api.routes.js (/auth/login), and the start-up line in backend/server.js that says the same thing before the first attempt
- **Fix.** Run npm run seed to create the demo accounts, then sign in again. For the administrator as well, put SEED_DEMO_ADMIN=true and ADMIN_PASSWORD of at least 8 characters in .env before running it; npm run create-admin creates only the administrator.
- **The sentence a caller sees.** "This database has no accounts in it yet, so no password can work, including the demo ones. Run npm run seed to create them."

```json
{
  "success": false,
  "status": 401,
  "code": "AUTH_NO_ACCOUNTS",
  "error": "This database has no accounts in it yet, so no password can work, including the demo ones. Run npm run seed to create them.",
  "message": "This database has no accounts in it yet, so no password can work, including the demo ones. Run npm run seed to create them.",
  "fix": "Run npm run seed to create the demo accounts, then sign in again. For the administrator as well, put SEED_DEMO_ADMIN=true and ADMIN_PASSWORD of at least 8 characters in .env before running it; npm run create-admin creates only the administrator.",
  "source": "backend/routes/auth.api.routes.js",
  "path": "/api/v1/auth/login"
}
```

### `AUTH_BAD_CREDENTIALS` — 401

**The address and password do not match.** A sign-in was attempted and the pair is wrong, or the address has no account.

- **Caused by.** POST /auth/login with a password that does not verify against the stored hash, or an address with no row. Both answer the same way on purpose: an answer that differed would say which addresses are registered.
- **Raised by.** backend/routes/auth.api.routes.js (/auth/login), backend/lite/routes.js (/auth/login)
- **Fix.** Sign in with the right password, or ask for a reset link (POST /api/v1/auth/forgot). An administrator can also set the password in the users console.
- **The sentence a caller sees.** "That address and password do not match an active account."

```json
{
  "success": false,
  "status": 401,
  "code": "AUTH_BAD_CREDENTIALS",
  "error": "That address and password do not match an active account.",
  "message": "That address and password do not match an active account.",
  "fix": "Sign in with the right password, or ask for a reset link (POST /api/v1/auth/forgot). An administrator can also set the password in the users console.",
  "source": "backend/routes/auth.api.routes.js",
  "path": "/api/v1/auth/login"
}
```

### `ALLOWANCE_EXHAUSTED` — 402

**A metered allowance is used up.** The request needs a metered allowance this deployment does not own outright, and that allowance is spent for now. The caller did nothing wrong, and retrying before the allowance refills will fail the same way.

- **Caused by.** A metered service refused because the count is used up: the GitHub API refused a read because the hourly request allowance for this token is spent, or the mail provider refused a message because its plan is exhausted. This product meters nothing per account - there is no plan, no credit and no paid tier - so this code is only ever a third-party allowance. A server with no GitHub token does not reach this code: when its anonymous allowance is spent the runner answers that it has no credential, which is a state the console renders rather than a bill.
- **Raised by.** backend/lib/pipeline-github.js (ask), reported by backend/routes/admin.api.routes.js (/admin/pipeline/github, /github/jobs, /github/log); backend/lib/mail.js logs it for a refused reset message
- **Fix.** Wait for the allowance to refill, or give the deployment its own: set GITHUB_TOKEN in the server environment so the GitHub reads come from a token's 5,000-an-hour allowance instead of the 60-an-hour anonymous one, and give the mail transport (MAIL_HTTP_URL, MAIL_HTTP_TOKEN) an account with allowance left. GitHub reports its own reset time in the answer it refused.
- **The sentence a caller sees.** "A metered allowance this deployment uses is spent, so the request could not be served. The sentence above the code names which one."

```json
{
  "success": false,
  "status": 402,
  "code": "ALLOWANCE_EXHAUSTED",
  "error": "A metered allowance this deployment uses is spent, so the request could not be served. The sentence above the code names which one.",
  "message": "A metered allowance this deployment uses is spent, so the request could not be served. The sentence above the code names which one.",
  "fix": "Wait for the allowance to refill, or give the deployment its own: set GITHUB_TOKEN in the server environment so the GitHub reads come from a token's 5,000-an-hour allowance instead of the 60-an-hour anonymous one, and give the mail transport (MAIL_HTTP_URL, MAIL_HTTP_TOKEN) an account with allowance left. GitHub reports its own reset time in the answer it refused.",
  "source": "backend/lib/pipeline-github.js",
  "path": "/api/v1/admin/pipeline/github"
}
```

### `UPSTREAM_FAILED` — 502

**A service this deployment depends on failed.** The request was well formed, this server was healthy, and a service it reads from answered with a failure that is not about allowance.

- **Caused by.** GitHub answered 5xx or an unreadable body to a pipeline read, or the mail provider answered a failure that is not a quota. Nothing in this product's own database or code is implicated.
- **Raised by.** backend/lib/pipeline-github.js (ask), reported by backend/routes/admin.api.routes.js (/admin/pipeline/github, /github/jobs, /github/log); backend/lib/mail.js logs it for a refused reset message
- **Fix.** Read the upstream status and body in the log line: it is the other service's failure, not this one's. Check that service's status page, then retry. If it persists, the fix belongs in the module named in source - GITHUB_TOKEN and GITHUB_API_TIMEOUT_MS for GitHub, MAIL_HTTP_URL and MAIL_HTTP_TOKEN for the mail provider.
- **The sentence a caller sees.** "A service this deployment reads from failed, so the request could not be answered from it."

```json
{
  "success": false,
  "status": 502,
  "code": "UPSTREAM_FAILED",
  "error": "A service this deployment reads from failed, so the request could not be answered from it.",
  "message": "A service this deployment reads from failed, so the request could not be answered from it.",
  "fix": "Read the upstream status and body in the log line: it is the other service's failure, not this one's. Check that service's status page, then retry. If it persists, the fix belongs in the module named in source - GITHUB_TOKEN and GITHUB_API_TIMEOUT_MS for GitHub, MAIL_HTTP_URL and MAIL_HTTP_TOKEN for the mail provider.",
  "source": "backend/lib/pipeline-github.js",
  "path": "/api/v1/admin/pipeline/github"
}
```

### `FORBIDDEN` — 403

**This account may not do this.** The account is signed in and the action is not one its role, seat or ownership allows.

- **Caused by.** The route's own ownership or role check refused: a student reading an employer surface, a company member editing another company's posting, a person opening a conversation that is not theirs.
- **Raised by.** the route that owns the check: backend/routes/*.api.routes.js, backend/lib/provider-scope.js, backend/lib/employer-membership.js
- **Fix.** The sentence names what would be allowed. Sign in as an account that holds it, or have an administrator grant it (console scopes, company seat, provider binding).
- **The sentence a caller sees.** "This account is signed in and is not permitted to do this."

```json
{
  "success": false,
  "status": 403,
  "code": "FORBIDDEN",
  "error": "This account is signed in and is not permitted to do this.",
  "message": "This account is signed in and is not permitted to do this.",
  "fix": "The sentence names what would be allowed. Sign in as an account that holds it, or have an administrator grant it (console scopes, company seat, provider binding).",
  "source": "backend/lib/provider-scope.js",
  "path": "/api/v1/employers/me/followers"
}
```

### `FORBIDDEN_ROLE` — 403

**The wrong role.** The action belongs to a role this account does not hold. The sentence names the role that would work.

- **Caused by.** requireRole(...) in backend/middleware/auth.js was given a role list that does not include this account's role.
- **Raised by.** backend/middleware/auth.js (requireRole), and the hand-written role checks in backend/lite/routes.js
- **Fix.** Use an account of the named role. Roles are set when an account is provisioned (POST /api/v1/auth/register for a student, the admin console for an admin), so a wrong role is an account problem, not a request problem.
- **The sentence a caller sees.** "This action belongs to a role this account does not hold. The sentence names the role that would."

```json
{
  "success": false,
  "status": 403,
  "code": "FORBIDDEN_ROLE",
  "error": "This action belongs to a role this account does not hold. The sentence names the role that would.",
  "message": "This action belongs to a role this account does not hold. The sentence names the role that would.",
  "fix": "Use an account of the named role. Roles are set when an account is provisioned (POST /api/v1/auth/register for a student, the admin console for an admin), so a wrong role is an account problem, not a request problem.",
  "source": "backend/middleware/auth.js",
  "path": "/api/v1/opportunities"
}
```

### `FORBIDDEN_SCOPE` — 403

**An administrator without that console scope.** The account is an administrator and its seat does not include the scope this action needs.

- **Caused by.** requireScope(scope) found the scope absent from admin_scopes for this account. An administrator holding no scopes holds no permission: the empty list is refused, never read as "all of them".
- **Raised by.** backend/middleware/auth.js (requireScope), the adminScope wrapper in backend/routes/admin.api.routes.js, backend/lite/routes.js
- **Fix.** The head administrator adds the scope to that seat in the console (PATCH /api/v1/admin/users/:id/permissions). The seven scopes are defined in backend/lib/admin-scopes.js.
- **The sentence a caller sees.** "This administrator seat does not include the scope this action needs."

```json
{
  "success": false,
  "status": 403,
  "code": "FORBIDDEN_SCOPE",
  "error": "This administrator seat does not include the scope this action needs.",
  "message": "This administrator seat does not include the scope this action needs.",
  "fix": "The head administrator adds the scope to that seat in the console (PATCH /api/v1/admin/users/:id/permissions). The seven scopes are defined in backend/lib/admin-scopes.js.",
  "source": "backend/middleware/auth.js",
  "path": "/api/v1/admin/notifications"
}
```

### `FORBIDDEN_OTHER_ACCOUNT` — 403

**The row belongs to somebody else.** The row exists and it belongs to another account, so this session may not read or change it.

- **Caused by.** An ownership check compared the row's owner with the signed-in account and refused. Answering 404 instead would hide that the row exists; this product answers 403 and says whose it is.
- **Raised by.** backend/routes/messages.api.routes.js, backend/routes/opportunities.api.routes.js, backend/lib/provider-scope.js, backend/lib/completion-verification.js
- **Fix.** Use the account that owns the row. A message thread belongs to its two participants; an application belongs to the student who sent it; a provider page belongs to the provider the account is bound to.
- **The sentence a caller sees.** "That row belongs to another account, so this session may not read or change it."

```json
{
  "success": false,
  "status": 403,
  "code": "FORBIDDEN_OTHER_ACCOUNT",
  "error": "That row belongs to another account, so this session may not read or change it.",
  "message": "That row belongs to another account, so this session may not read or change it.",
  "fix": "Use the account that owns the row. A message thread belongs to its two participants; an application belongs to the student who sent it; a provider page belongs to the provider the account is bound to.",
  "source": "backend/routes/messages.api.routes.js",
  "path": "/api/v1/threads/<another"
}
```

### `NOT_FOUND` — 404

**No such row, page or file.** The address is one this API answers, and there is nothing at the id it names.

- **Caused by.** A lookup by id, slug or file name returned no row: a deleted posting, a provider slug that no longer exists, a dataset file that is not shipped.
- **Raised by.** the route that did the lookup: backend/routes/*.api.routes.js, backend/lib/*.js
- **Fix.** Read the collection first (the list endpoint, or /api/v1/search) and use an id from it. A row that was deleted answers this code for good; nothing about the request is wrong.
- **The sentence a caller sees.** "There is nothing at the id this request names."

```json
{
  "success": false,
  "status": 404,
  "code": "NOT_FOUND",
  "error": "There is nothing at the id this request names.",
  "message": "There is nothing at the id this request names.",
  "fix": "Read the collection first (the list endpoint, or /api/v1/search) and use an id from it. A row that was deleted answers this code for good; nothing about the request is wrong.",
  "source": "backend/lib/failures.js",
  "path": "/api/v1/courses/99999999"
}
```

### `NO_ROUTE` — 404

**No route for this method and path.** The path is not one this API serves at all, or not for this method.

- **Caused by.** The request reached the end of the router chain under /api without matching a route: a typo in the path, a wrong method (PATCH where the route is POST), or a client built against a different version.
- **Raised by.** backend/app.js (the last API handler)
- **Fix.** Check the method and the path against docs/README.md and the route files in backend/routes. The answer names the method and path it could not find, which is the string to compare.
- **The sentence a caller sees.** "This API has no route for that method and path."

```json
{
  "success": false,
  "status": 404,
  "code": "NO_ROUTE",
  "error": "This API has no route for that method and path.",
  "message": "This API has no route for that method and path.",
  "fix": "Check the method and the path against docs/README.md and the route files in backend/routes. The answer names the method and path it could not find, which is the string to compare.",
  "source": "backend/app.js",
  "path": "/api/v1/does-not-exist"
}
```

### `DELETE_WOULD_ORPHAN` — 409

**Deleting this account would leave work nobody can answer.** The delete names an employer account that still holds postings, seats or waiting applications, and the request did not say what should happen to them.

- **Caused by.** An administrator deleted an employer account without revokePostings: true while the account still had postings, a team, or applications waiting on an answer. backend/lib/account-deletion.js refuses rather than deleting the account and leaving postings that nobody can take down and applications nobody can answer.
- **Raised by.** backend/lib/account-deletion.js, reached from the admin account delete route
- **Fix.** Send the delete again with revokePostings: true. That takes the postings down and closes the waiting applications in the same step, which is what the refusal is asking you to agree to.
- **The sentence a caller sees.** "This account still holds work other people are waiting on. Send the delete again with revokePostings: true to take the postings down and close the waiting applications in the same step."

```json
{
  "success": false,
  "status": 409,
  "code": "DELETE_WOULD_ORPHAN",
  "error": "This account still holds work other people are waiting on. Send the delete again with revokePostings: true to take the postings down and close the waiting applications in the same step.",
  "message": "This account still holds work other people are waiting on. Send the delete again with revokePostings: true to take the postings down and close the waiting applications in the same step.",
  "fix": "Send the delete again with revokePostings: true. That takes the postings down and closes the waiting applications in the same step, which is what the refusal is asking you to agree to.",
  "source": "backend/lib/account-deletion.js",
  "path": "/api/v1/…"
}
```

### `CONFLICT` — 409

**The row is not in a state that allows this.** The request is well formed and conflicts with the row as it stands: a duplicate, a second owner, a job already running, a course with nothing to quiz.

- **Caused by.** A uniqueness check, a state check or a "last one" check refused: the address is already registered, this is the only owner of the company, a sync run is already in progress, the track is already enrolled.
- **Raised by.** the route that owns the check: backend/routes/*.api.routes.js, backend/lib/employer-membership.js, backend/lib/completion-verification.js
- **Fix.** Read the current state and change the request to match it: sign in instead of registering, hand the owner role to somebody else first, wait for the running job, drop the duplicate.
- **The sentence a caller sees.** "This request conflicts with the row as it stands right now."

```json
{
  "success": false,
  "status": 409,
  "code": "CONFLICT",
  "error": "This request conflicts with the row as it stands right now.",
  "message": "This request conflicts with the row as it stands right now.",
  "fix": "Read the current state and change the request to match it: sign in instead of registering, hand the owner role to somebody else first, wait for the running job, drop the duplicate.",
  "source": "backend/lib/employer-membership.js",
  "path": "/api/v1/auth/register"
}
```

### `GONE` — 410

**The thing this request named is gone.** The address is one this API answers, and the row, link or endpoint it names is not available to anybody any more.

- **Caused by.** A one-time link that was used, cancelled or expired; an endpoint the product retired; a row removed in a way that leaves its id answering rather than 404. Which of those it was is in the sentence, because the status alone cannot say it.
- **Raised by.** the route that owns the one-time thing: backend/routes/employers.api.routes.js, backend/routes/opportunities.api.routes.js, backend/lite/routes.js
- **Fix.** Act on the state the sentence names: ask for a fresh link, sign in instead of reusing a link, or use the endpoint the sentence points at. Sending the same request again cannot succeed.
- **The sentence a caller sees.** "What this request named is no longer available."

```json
{
  "success": false,
  "status": 410,
  "code": "GONE",
  "error": "What this request named is no longer available.",
  "message": "What this request named is no longer available.",
  "fix": "Act on the state the sentence names: ask for a fresh link, sign in instead of reusing a link, or use the endpoint the sentence points at. Sending the same request again cannot succeed.",
  "source": "backend/routes/employers.api.routes.js",
  "path": "/api/v1/…"
}
```

### `QUIZ_EXPIRED` — 410

**The quiz has expired.** A completion quiz was issued and its sitting window has passed, so the answers cannot be accepted.

- **Caused by.** The signed quizId carries its own expiry (backend/lib/completion-verification.js). A page left open past it, or an answer sent after the window closed, reaches this.
- **Raised by.** backend/lib/completion-verification.js (verifyQuiz)
- **Fix.** Ask for a new quiz (GET /api/v1/courses/:id/quiz) and answer it in one sitting. The old quizId is spent; nothing else about the request was wrong.
- **The sentence a caller sees.** "This quiz has expired. Request a new one and answer it in one sitting."

```json
{
  "success": false,
  "status": 410,
  "code": "QUIZ_EXPIRED",
  "error": "This quiz has expired. Request a new one and answer it in one sitting.",
  "message": "This quiz has expired. Request a new one and answer it in one sitting.",
  "fix": "Ask for a new quiz (GET /api/v1/courses/:id/quiz) and answer it in one sitting. The old quizId is spent; nothing else about the request was wrong.",
  "source": "backend/lib/completion-verification.js",
  "path": "/api/v1/completions"
}
```

### `INVITATION_GONE` — 410

**The company invitation is not open.** The invitation behind this link was used already, was cancelled by the company, or has passed its expiry, so there is no seat to join with it.

- **Caused by.** A team invitation is one link with one use (database/sql/employer/056_employer_memberships.sql). A second visit after it was accepted, a link the company revoked when it sent a newer one, or one left past its seven days reaches this.
- **Raised by.** the invitation reads in backend/routes/employers.api.routes.js and backend/lite/routes.js
- **Fix.** Ask the company to send a new invitation from its Team section. If you already joined, sign in instead: the seat is on your account, not on the link.
- **The sentence a caller sees.** "This invitation is not open any more."

```json
{
  "success": false,
  "status": 410,
  "code": "INVITATION_GONE",
  "error": "This invitation is not open any more.",
  "message": "This invitation is not open any more.",
  "fix": "Ask the company to send a new invitation from its Team section. If you already joined, sign in instead: the seat is on your account, not on the link.",
  "source": "backend/routes/employers.api.routes.js",
  "path": "/api/v1/invitations/open"
}
```

### `BODY_TOO_LARGE` — 413

**The body is larger than this route accepts.** The bytes arrived and were refused before any field was read.

- **Caused by.** The body exceeded the limit on the route: 1 MB generally, 4 MB on /api/v1/achievements because a certificate arrives as a base64 image. A picture posted to a route that takes JSON does this.
- **Raised by.** backend/app.js (express.json limits), on the parser's entity.too.large
- **Fix.** Send less: a certificate image under 2 MB (the account media store refuses more), a roadmap under 64 KB, a profile picture under 200,000 base64 characters. The limits are named in the sentence each route writes.
- **The sentence a caller sees.** "That request body is larger than the limit this route accepts."

```json
{
  "success": false,
  "status": 413,
  "code": "BODY_TOO_LARGE",
  "error": "That request body is larger than the limit this route accepts.",
  "message": "That request body is larger than the limit this route accepts.",
  "fix": "Send less: a certificate image under 2 MB (the account media store refuses more), a roadmap under 64 KB, a profile picture under 200,000 base64 characters. The limits are named in the sentence each route writes.",
  "source": "backend/app.js",
  "path": "/api/v1/achievements"
}
```

### `UNSUPPORTED_MEDIA_TYPE` — 415

**The request is not the content type the route takes.** The route reads JSON and the request declared something else.

- **Caused by.** req.is('application/json') was false: a form post, a text/plain body, or a fetch that set no Content-Type at all.
- **Raised by.** backend/routes/roadmap.api.routes.js, backend/lite/routes.js (the roadmap save)
- **Fix.** Send Content-Type: application/json with a JSON body. A fetch that passes a string body should pass an object and let JSON.stringify set the type.
- **The sentence a caller sees.** "This route reads JSON and the request declared another content type."

```json
{
  "success": false,
  "status": 415,
  "code": "UNSUPPORTED_MEDIA_TYPE",
  "error": "This route reads JSON and the request declared another content type.",
  "message": "This route reads JSON and the request declared another content type.",
  "fix": "Send Content-Type: application/json with a JSON body. A fetch that passes a string body should pass an object and let JSON.stringify set the type.",
  "source": "backend/routes/roadmap.api.routes.js",
  "path": "/api/v1/roadmap"
}
```

### `VERIFICATION_FAILED` — 422

**The evidence did not verify.** The request was valid and the thing it asked the server to check did not check out.

- **Caused by.** A completion claim whose evidence did not match (a certificate that does not name the course, a quiz score below the pass mark). The body carries the verdict, the score and the reason, because the caller needs them to fix the claim.
- **Raised by.** backend/lib/completion-verification.js, backend/lite/routes.js (POST /completions)
- **Fix.** Send evidence for the course being claimed: the certificate URL the course page lists, or a quiz answered at or above the pass mark. The body says which check failed.
- **The sentence a caller sees.** "The evidence sent did not verify, so the completion was not recorded."

```json
{
  "success": false,
  "status": 422,
  "code": "VERIFICATION_FAILED",
  "error": "The evidence sent did not verify, so the completion was not recorded.",
  "message": "The evidence sent did not verify, so the completion was not recorded.",
  "fix": "Send evidence for the course being claimed: the certificate URL the course page lists, or a quiz answered at or above the pass mark. The body says which check failed.",
  "source": "backend/lib/completion-verification.js",
  "path": "/api/v1/completions"
}
```

### `RATE_LIMITED` — 429

**Too many attempts in this window.** The caller has spent the allowance for this endpoint and the next token has not refilled yet.

- **Caused by.** A token bucket in backend/lib/rate-limit.js is empty: the sign-in, register and forgot routes spend per address-and-identity and per client address, and every other API path spends from the 120-a-minute window in backend/middleware/rate-limit.middleware.js.
- **Raised by.** backend/app.js (the account limiter), backend/middleware/rate-limit.middleware.js
- **Fix.** Wait the number of seconds in retryAfter (also in the Retry-After header) and retry once. A correct password is never refused by somebody else's guessing: the buckets are checked before the password is verified and spent only when an attempt fails.
- **The sentence a caller sees.** "Too many attempts. Wait for retryAfter seconds, then try again."

```json
{
  "success": false,
  "status": 429,
  "code": "RATE_LIMITED",
  "error": "Too many attempts. Wait for retryAfter seconds, then try again.",
  "message": "Too many attempts. Wait for retryAfter seconds, then try again.",
  "fix": "Wait the number of seconds in retryAfter (also in the Retry-After header) and retry once. A correct password is never refused by somebody else's guessing: the buckets are checked before the password is verified and spent only when an attempt fails.",
  "source": "backend/app.js",
  "path": "/api/v1/…"
}
```

### `INTERNAL` — 500

**An error this server did not plan for.** The request was well formed and the handler failed in a way it does not know how to describe.

- **Caused by.** An exception no route caught: a null where a row was expected, a shape the code did not anticipate, a bug in a handler. The full error, with its stack, is on the server log and never in the answer.
- **Raised by.** whatever threw; the answer names the module it came from
- **Fix.** Read the log line for this request: it carries the error and the stack. The answer's source field names the module to open. This is a bug, so the fix belongs in that module, not in the caller's request.
- **The sentence a caller sees.** "This server hit an error it did not plan for while answering the request. Nothing about the request was wrong."

```json
{
  "success": false,
  "status": 500,
  "code": "INTERNAL",
  "error": "This server hit an error it did not plan for while answering the request. Nothing about the request was wrong.",
  "message": "This server hit an error it did not plan for while answering the request. Nothing about the request was wrong.",
  "fix": "Read the log line for this request: it carries the error and the stack. The answer's source field names the module to open. This is a bug, so the fix belongs in that module, not in the caller's request.",
  "source": "backend/lib/failures.js",
  "path": "/api/v1/…"
}
```

### `MODE_UNSUPPORTED` — 501

**This build does not implement that.** The route exists and the process is running in lite mode, where it answers from the shipped dataset and cannot write.

- **Caused by.** DATABASE_MODE=lite (backend/mode.js). Lite mode serves frontend/data with no MySQL and no MongoDB, so a write that needs the full stack is refused rather than half-done.
- **Raised by.** backend/lite/routes.js (notInLite and the provider delete route)
- **Fix.** Run the full stack: DATABASE_MODE=full with MySQL and MongoDB up (npm run migrate, then npm start). The demo build is the only place this code appears.
- **The sentence a caller sees.** "This build runs in lite mode over the shipped dataset, and this action needs the full stack."

```json
{
  "success": false,
  "status": 501,
  "code": "MODE_UNSUPPORTED",
  "error": "This build runs in lite mode over the shipped dataset, and this action needs the full stack.",
  "message": "This build runs in lite mode over the shipped dataset, and this action needs the full stack.",
  "fix": "Run the full stack: DATABASE_MODE=full with MySQL and MongoDB up (npm run migrate, then npm start). The demo build is the only place this code appears.",
  "source": "backend/lite/routes.js",
  "path": "/api/v1/providers/12"
}
```

### `SCHEMA_BEHIND` — 503

**The database has not applied a migration this build needs.** The migrator's ledger is behind the manifest this build expects, so a table or column it reads does not exist yet.

- **Caused by.** A deploy shipped code before running the migrations, or a migration failed and the ledger recorded nothing. Every route that touches the new column would fail on its own with a driver error; the schema gate answers first, and names the files.
- **Raised by.** backend/middleware/schema-gate.js (in front of every router except /health), and backend/app.js (errorHandler) for a driver error that got through
- **Fix.** Run npm run migrate against the database this process is pointed at. The sentence lists the missing migration files; the schema object in the body carries expected, applied and missing, and /api/v1/health/schema reports the same ledger on its own.
- **The sentence a caller sees.** "The database schema is behind this build: a migration this version needs has not been applied."

```json
{
  "success": false,
  "status": 503,
  "code": "SCHEMA_BEHIND",
  "error": "The database schema is behind this build: a migration this version needs has not been applied.",
  "message": "The database schema is behind this build: a migration this version needs has not been applied.",
  "fix": "Run npm run migrate against the database this process is pointed at. The sentence lists the missing migration files; the schema object in the body carries expected, applied and missing, and /api/v1/health/schema reports the same ledger on its own.",
  "source": "backend/middleware/schema-gate.js",
  "path": "/api/v1/…"
}
```

### `DB_UNREACHABLE` — 503

**A database this server depends on did not answer.** The process is up and the request could not be answered because MySQL or MongoDB refused the connection or dropped it.

- **Caused by.** The driver raised ECONNREFUSED, ETIMEDOUT, ENOTFOUND, EHOSTUNREACH, ENETUNREACH, PROTOCOL_CONNECTION_LOST, PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR or POOL_CLOSED. The database is stopped, restarting, or the host or port in the environment is wrong.
- **Raised by.** backend/app.js (errorHandler), on a driver error from backend/db/mysql.js or backend/db/mongo.js
- **Fix.** Start the database and check the connection settings in .env (DB_HOST, DB_PORT, MONGO_URI). GET /api/v1/health reports each dependency with the error it produced, and /api/v1/ping answers without touching a database, so a page can tell "no server" from "server, no database".
- **The sentence a caller sees.** "A database this server depends on is not reachable, so the request could not be answered."

```json
{
  "success": false,
  "status": 503,
  "code": "DB_UNREACHABLE",
  "error": "A database this server depends on is not reachable, so the request could not be answered.",
  "message": "A database this server depends on is not reachable, so the request could not be answered.",
  "fix": "Start the database and check the connection settings in .env (DB_HOST, DB_PORT, MONGO_URI). GET /api/v1/health reports each dependency with the error it produced, and /api/v1/ping answers without touching a database, so a page can tell \"no server\" from \"server, no database\".",
  "source": "backend/app.js",
  "path": "/api/v1/…"
}
```

### `DEPENDENCY_DOWN` — 503

**This deployment is degraded.** The health report found at least one dependency down or behind, and says which.

- **Caused by.** MySQL or MongoDB did not answer, or the schema is behind this build. The body carries each dependency with its own error, the schema ledger, and one problem sentence that names all of them.
- **Raised by.** backend/routes/health.api.routes.js (/health, /health/schema)
- **Fix.** Read the problem line in the body: it names each dependency and its error. Start what is down, or run npm run migrate for a schema that is behind. This endpoint is exempt from the schema gate on purpose: a probe that 503s because the answer is "behind" cannot be read.
- **The sentence a caller sees.** "This deployment is degraded: a dependency is down or behind. The body names which."

```json
{
  "success": false,
  "status": 503,
  "code": "DEPENDENCY_DOWN",
  "error": "This deployment is degraded: a dependency is down or behind. The body names which.",
  "message": "This deployment is degraded: a dependency is down or behind. The body names which.",
  "fix": "Read the problem line in the body: it names each dependency and its error. Start what is down, or run npm run migrate for a schema that is behind. This endpoint is exempt from the schema gate on purpose: a probe that 503s because the answer is \"behind\" cannot be read.",
  "source": "backend/routes/health.api.routes.js",
  "path": "/api/v1/health"
}
```

## Proven requests

One request per status, and the code it must answer with. `tests/failure-shapes.test.js` sends every one of them to a real server and checks the status, the code and the envelope, so a status this document claims is reachable is a status a test reached.

| status | code | request | how it is produced |
| --- | --- | --- | --- |
| 400 | `VALIDATION_FAILED` | POST /api/v1/auth/register with an address that is not an address | the lite server, the real route |
| 400 | `BODY_NOT_JSON` | POST /api/v1/auth/login with a body that does not parse | the lite server, the JSON parser in front of every route |
| 400 | `PARAM_NOT_SUPPORTED` | GET /api/v1/jobs?all=1 | the lite server, the ?all=1 gate in backend/app.js |
| 401 | `AUTH_REQUIRED` | GET /api/v1/saves with no Authorization header | the lite server, the real route guard |
| 401 | `AUTH_SESSION_UNKNOWN` | GET /api/v1/saves with a token this server never issued | the lite server, the real route guard |
| 401 | `AUTH_BAD_CREDENTIALS` | POST /api/v1/auth/login with the wrong password | the lite server, the real sign-in route |
| 402 | `ALLOWANCE_EXHAUSTED` | GET /api/v1/admin/pipeline/github while the GitHub API allowance for the token is spent | the real admin router over the real GitHub reader, with GitHub answering 403 "API rate limit exceeded" |
| 403 | `FORBIDDEN_ROLE` | GET /api/v1/admin/sync/status signed in as a student | the lite server, the real admin guard |
| 404 | `NOT_FOUND` | GET /api/v1/profiles/aaaaaaaaaaaaaaaaaaaaaa | the lite server, the real public profile route |
| 404 | `NO_ROUTE` | GET /api/v1/does-not-exist | the lite server, the last handler under /api |
| 409 | `CONFLICT` | POST /api/v1/auth/register twice with the same address | the lite server, the real register route |
| 410 | `QUIZ_EXPIRED` | POST /api/v1/completions with a quizId whose sitting window has passed | the real quiz grader behind a route, with a correctly signed but expired quizId |
| 413 | `BODY_TOO_LARGE` | POST /api/v1/auth/login with a 2 MB body | the lite server, the 1 MB JSON limit in backend/app.js |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | PUT /api/v1/roadmap signed in as a student, with Content-Type: text/plain | the lite server, the real roadmap route |
| 422 | `VERIFICATION_FAILED` | POST /api/v1/courses/:id/verify signed in as a student, with a certificate that does not verify | the lite server, the real completion route |
| 429 | `RATE_LIMITED` | POST /api/v1/auth/login six times with the wrong password for one address | the lite server, the account limiter in backend/app.js |
| 500 | `INTERNAL` | any route whose handler throws a plain Error | the real error handler behind a route that throws |
| 501 | `MODE_UNSUPPORTED` | DELETE /api/v1/providers/1 signed in as an administrator, against a lite-mode server | the lite server, the real provider route |
| 502 | `UPSTREAM_FAILED` | GET /api/v1/admin/pipeline/github while api.github.com answers 500 | the real admin router over the real GitHub reader, with GitHub answering 500 |
| 503 | `SCHEMA_BEHIND` | any /api/v1 route on a database one migration behind this build | the real schema gate in front of a route, with the ledger injected |
| 503 | `DB_UNREACHABLE` | any /api/v1 route with MySQL stopped | the real error handler behind a route whose driver refused the connection |
| 503 | `DEPENDENCY_DOWN` | GET /api/v1/health with a dependency down | the real health router with the two database probes answering down |

## What is deliberately not in this envelope

- **A page, not the API.** `backend/middleware/page-gate.js` answers a document request with a redirect to the sign-in page or an HTML page saying the workspace belongs to another role. A person reads those in a browser, so they are HTML; every `/api` answer uses the envelope above.
- **A verdict, not a refusal.** A completion check that does not verify answers 422 with the verdict it reached - the score, the reason, the evidence it read - plus this envelope's `code`, `fix` and `source`. The verdict is the useful part; the envelope is how it is labelled.
- **A report, not a refusal.** `GET /api/v1/health` answers 503 with the whole health report when a dependency is down, because that report is the answer to the question it was asked. It carries `code: DEPENDENCY_DOWN`, `fix` and `source` alongside the report, and its own `status` field keeps meaning ok or degraded.
