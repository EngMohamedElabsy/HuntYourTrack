# The API contract

What the backend accepts, what it answers, and what it refuses. Written from the code on
`main` (85a8f98) during the backend audit and re-checked against `main` (68db0045) afterwards, so a
frontend lane can read one page instead of six routers. Paths are relative to `/api/v1`. Every
response is JSON. A statement here about a limit or a guard is a claim about the code: if it stops
being true, it is a defect in this file, not a change of policy.

Two data layers answer these paths with the same shapes: **full** (MySQL + MongoDB) and **lite**
(the shipped dataset in `frontend/data`, which is what the demo and the GitHub Pages build run).
Where the two disagree, §6 says so and says which one this page treats as the contract.

## 1. Calling it

- **Base:** `/api/v1` on the same origin that serves the site (`frontend/js/api-config.js` decides
  whether the page calls the server at all).
- **Auth:** `Authorization: Bearer <token>` from `POST /auth/register` or `POST /auth/login`.
  There is no cookie session; every frontend call sends `credentials: 'omit'`.
- **Body:** JSON, `Content-Type: application/json`. The limit is **1 MB**; a larger body is a 413.
  The only other accepted bodies are `multipart/form-data` on `POST /cv/analyze` (one file, 5 MB)
  and `application/json` on `PUT /roadmap` (which refuses anything else with 415).
- **CORS:** an origin is allowed when its host is the host the request arrived on (the site this
  process serves, including behind a proxy that sets `X-Forwarded-Host`), or when it is named in
  `ALLOWED_ORIGINS`. Anything else gets no `Access-Control-Allow-Origin` at all. With
  `ALLOWED_ORIGINS=*` any origin is reflected and no `Access-Control-Allow-Credentials` header is
  sent, because this API has no cookie to send; a reflected origin gets it.
- **Paging:** `?page=` (1-based) and `?limit=` (1-200, default 20) on the lists that paginate:
  `/courses`, `/providers`, `/internships`, `/jobs`, `/follows/feed`, `/reports`,
  `/moderation/queue`, `/admin/users`, `/admin/courses`, `/admin/providers`, `/admin/connectors`,
  `/admin/applications`. A paged answer is
  `{ success, page, limit, total, totalPages, count, <collection>: [] }`, and `totalPages` is the
  page count (`ceil(total / limit)`, never less than 1), not a row count. The other lists -
  `/saves`, `/notifications`, `/follows`, `/applications`, `/threads`, `/saved-searches`,
  `/approvals`, `/admin/reports`, `/admin/verifications`, `/admin/sources` - are not paginated in
  either mode: they answer every row with a `count` and no `totalPages`, so a client reading
  `totalPages` there reads `undefined`. `?all=1` returns every
  row in one page (`page` is 1 and `limit` is the row count) on `/courses` and `/providers`. The
  other lists refuse it with 400 `PARAM_NOT_SUPPORTED` and say to page instead: an unbounded answer
  from those lists has no size anybody reasoned about, and a list that silently answered a normal
  page would leave a client believing it had every row.

## 2. Refusals — one shape, one code per failure

Every refusal from every layer of the server has the same keys. What differs is the content: the
code says which failure it is, the sentence says what happened, and `fix` says what to do about it.

```json
{
  "success": false,
  "status": 404,
  "code": "NOT_FOUND",
  "error": "Course not found.",
  "message": "Course not found.",
  "fix": "Read the collection first (the list endpoint, or /api/v1/search) and use an id from it. A row that was deleted answers this code for good; nothing about the request is wrong.",
  "source": "backend/routes/catalog.api.routes.js",
  "path": "/api/v1/courses/x"
}
```

| Key | What it is |
| --- | --- |
| `success` | always `false`. |
| `status` | the HTTP status, repeated in the body. |
| `code` | the stable machine code. Branch on this, never on the sentence. |
| `error`, `message` | the same sentence under both names (`message` is the older one). |
| `fix` | how to repair it: the caller's action for a 4xx, the operator's or developer's action for a 5xx. |
| `source` | the module that raised it, repo-relative, without a line number. |
| `path` | the request path that failed. |

A failure adds keys when it has more to say: `retryAfter` (and a `Retry-After` header) on a 429,
`schema` and `hint` on a schema that is behind, `driver` with the database driver's own `code` and
`errno`, `mode` on a lite 501, `runId` on a sync 409, and the verdict on a 422. Those are additions,
never replacements.

Each status keeps its own meaning, and a status that means two different things answers two codes:

| Status | Codes | Means |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED`, `BODY_NOT_JSON`, `PARAM_NOT_SUPPORTED` | the request is wrong: a missing field, a field of the wrong type, a body that did not parse, a parameter this list does not implement |
| 401 | `AUTH_REQUIRED`, `AUTH_SESSION_EXPIRED`, `AUTH_SESSION_REVOKED`, `AUTH_SESSION_UNKNOWN`, `AUTH_ACCOUNT_INACTIVE`, `AUTH_BAD_CREDENTIALS` | no token was sent, or the one sent is spent, ended, unknown, belongs to an account that is not active, or was a sign-in attempt that did not match |
| 402 | `ALLOWANCE_EXHAUSTED` | a metered allowance this deployment uses (the GitHub API, the mail provider) is spent. Not this product's own rate limit: that is 429 |
| 403 | `FORBIDDEN`, `FORBIDDEN_ROLE`, `FORBIDDEN_SCOPE`, `FORBIDDEN_OTHER_ACCOUNT` | signed in, not permitted: the wrong role, an administrator without that console scope, or a row that belongs to somebody else |
| 404 | `NOT_FOUND`, `NO_ROUTE` | there is no row at that id, or no route for that method and path |
| 409 | `CONFLICT` | the row's state refuses: an address already registered, a sync already running, the only owner, a course with nothing to quiz |
| 410 | `QUIZ_EXPIRED` | the quiz behind a completion claim has expired |
| 413 | `BODY_TOO_LARGE` | the body passed the limit on that route (1 MB generally, 4 MB on `/achievements`) |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | the route reads JSON and the request declared something else |
| 422 | `VERIFICATION_FAILED` | the evidence did not verify; the body carries the verdict |
| 429 | `RATE_LIMITED` | too many attempts in this window; `retryAfter` says when to try again |
| 500 | `INTERNAL` | this server hit an error it did not plan for. The sentence is the catalogue's, never the driver's, and the stack stays in the log |
| 501 | `MODE_UNSUPPORTED` | the route needs the full stack and this server is lite (`mode: "lite"` is in the body) |
| 502 | `UPSTREAM_FAILED` | a service this deployment reads from failed |
| 503 | `SCHEMA_BEHIND`, `DB_UNREACHABLE`, `DEPENDENCY_DOWN` | the schema is behind this build (the sentence names the migration and `npm run migrate`), a database did not answer, or `/health` found a dependency down and says which |

The full catalogue - what each code means, what causes it, which module raises it, how to fix it, and
one real request that produces it - is [failures.md](../failures.md). It is generated from
`backend/lib/failures.js`, and `tests/failure-catalogue.test.js` fails if the two disagree, so a code
in the API and a code in that file cannot drift apart.

An answer never carries a stack, a line number, an absolute path, a SQL statement or another
account's row.

## 3. Public reads

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | lite answers 200 always; full answers 200 when MySQL and MongoDB answer, 503 otherwise. |
| GET | `/stats` | Public totals, computed per request, `no-store`. |
| GET | `/courses` | Filters: `q, track, faculty, level, language, region, provider, free=1, minRating, skill, sort=rating\|popular\|newest\|title`, `all=1`. Hidden and removed courses and blocked providers never appear. |
| GET | `/courses/:id` | Numeric id or `external_id`. 404 when not visible. |
| GET | `/providers`, `/providers/:slug` | |
| GET | `/tracks`, `/meta/facets` | |
| GET | `/search?q=` | 400 without `q`. Full mode honours `limit` (1-50, default 10); lite returns up to 20 per kind and ignores `limit`. |
| GET | `/internships` (alias `/opportunities`) | Approved employer postings are merged into this list. |
| GET | `/internships/:id`, `/jobs`, `/jobs/:id` | |
| GET | `/data/:file` | The dataset mirrors. `[a-z0-9._-]+\.json` only. |
| GET | `/cv/sample`, `/cv/sample.txt`, `/cv/ats-keywords` | |
| POST | `/cv/analyze`, `/cv/parse-keywords`, `/cv/generate` | No session: these are analysis on the text you send. |

## 4. Account

| Method | Path | Auth | Body | Success |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | — | `email, password (8+), name, role? (student\|employer), faculty?, department?, country?` | 201 `{success, token, sessionId, expiresIn, user}` |
| POST | `/auth/login` | — | `email, password` | 200 same body as register |
| POST | `/auth/logout` | session | — | 200 `{loggedOut:true}`. GET also answers, for old links. |
| GET | `/auth/me` | session | — | 200 `{user}` |
| GET | `/auth/session` | session | — | 200 `{user, session}` |
| PATCH | `/auth/profile` | session | any of `name, fullName, faculty, department, avatarUrl, bio, country` | 200 `{user}`. A blank name is 400, and so is a save that supplies no name while the stored one is blank; `avatarUrl` must be `https://…` or `data:image/(png\|jpeg\|webp);base64,…` under 200 000 characters. |
| GET | `/auth/sessions` | session | — | 200 `{sessions:[{id, current, ip, signedInAt, expiresAt, browser, os, device}]}` |
| POST | `/auth/sessions/revoke` | session | `id` | 200 `{revoked:id}`. Another account's id is 404; the current session is 400. |
| POST | `/auth/password` | session | `currentPassword, newPassword (8+)` | 200 `{changed:true}` |
| GET | `/auth/mail-status` | — | — | 200 `{configured, transport}` — whether a message can leave this build at all (`transport` is `http` or `development`). Names no account, address or message: the sign-in card reads it to write a sentence about the reset that is true of the build it is running. |
| POST | `/auth/forgot` | — | `email` | 200. With a mail transport: `{success, sent:true, emailConfigured:true}` — the same answer whether or not the address exists — or 429 once the account or client limit is reached (§6). With the development transport, which cannot send anything: `{success, sent:false, emailConfigured:false}`, plus `devResetUrl` when that address has an account and a link could be built, or `linkUnavailable:true` when the server has no `PUBLIC_ORIGIN` to build one from. The card shows that link, because a build with no transport has no inbox anyone can open. |
| POST | `/auth/reset` | — | `token, newPassword (8+)` | 200 `{reset:true}`; every session of that account ends. |
| GET | `/auth/dev-mailbox` | admin + `manage_settings` | — | 200 `{transport, messages}` — the development outbox, which holds reset links. |
| POST | `/auth/admin/provision` | admin + `manage_users` | `email, password (8+), name, scopes[]` | 201 `{user}`. Unknown scope names are 400 before any row is written. |

A registration that asks for `role:"admin"` is **403** `Admin accounts can only be provisioned by an
existing admin.` An unknown role is **400** `Invalid role specified.` A caller that leaves `role` out
gets a student.

A registration for an address that already has an account is **409** `An account with this email
already exists.` This is the one place the API tells a caller that an address is taken, and it is a
known gap on the record, not an oversight. Answering 401 there the way `/auth/login` does does not
close it: a new address answers 201 with a session, so an existing one answering 401 hands a script
the same fact in a different status. Closing it needs a confirmation step, not a status code -
register answers the same either way, the account is usable only after the address confirms, and
the session is issued then. That is a product change with a mail transport behind it.

## 5. Student, employer, admin

**Student** (session unless noted)

| Method | Path | Notes |
| --- | --- | --- |
| GET / PUT | `/roadmap?track=` | `PUT` needs `application/json` and `{track, roadmap}`; the payload is a JSON object, at most 64 KB and at most 12 levels deep counting the document itself as level one (a deeper one is 400 with the limit in the sentence); one row per account per track. |
| GET | `/applications` | Your own rows, newest first. |
| POST | `/applications` | `{targetType: course\|internship\|job, id}`. The target must exist (an approved employer posting counts as an internship target). A second application to the same target answers 200 `{alreadyApplied:true}` with the existing row. |
| PATCH | `/applications/:id/status` | full only. `status` in `draft, submitted, in_review, accepted, rejected, withdrawn`; your own row or an admin. |
| GET / POST | `/follows` | `{targetType\|entityType: provider\|company\|employer\|track, targetId\|id\|target\|providerName\|providerSlug\|trackSlug}`. `employer` and `company` are the same target and both layers accept the same names (`backend/lib/follows.js`). A company that has no provider row is still followable: full mode keeps it under its slug. |
| DELETE | `/follows/:id` (full) / `/follows/:targetType/:targetId` (lite) | 404 when it is not yours. |
| GET / POST | `/saves` | `{itemType: course\|internship\|job\|provider, id, note?}`. The target must exist. |
| DELETE | `/saves/:id`, and `/saves/:targetType/:targetId` (lite) | 404 when it is not yours. |
| GET | `/saved-searches` | full: your saved payloads; lite: always `{count:0}`. |
| GET | `/notifications`, POST `/notifications/read-all` | Your own rows only. |
| POST | `/reports` | `{entityType: course\|provider\|internship\|job\|message\|user, entityId, reason?, details?}` |
| GET / POST | `/threads` | `{subject?, category?, participantEmail?, participantId?, message?}` |
| GET | `/threads/:id`, `/threads/:id/messages` | 403 unless you are a participant or an admin. A thread that does not exist is 404 on both. |
| POST | `/messages` | `{threadId, text}` (also `body`/`message`). 403 unless you are a participant or an admin. |
| POST | `/threads/:id/read` | Marks the other side's messages read. |
| GET | `/courses/:id/quiz` | Issues a signed quiz for the signed-in account. |
| POST | `/courses/:id/verify` | `{verificationType, answers\|evidenceUrl}`; 200 verified, 422 not. |

**Employer** (session + role `employer` or `admin`)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/opportunities` | `{title (required), org, kind, faculty, location, deadline (YYYY-MM-DD), url, description, seat}`. Stored `pending`. |
| GET | `/opportunities/mine` | Your own postings, any status. |
| PATCH / DELETE | `/opportunities/:id` | Your own posting (or an admin). An edit returns it to `pending`. |
| GET | `/employer/approvals` | Your own postings with the decision and who made it. |
| GET | `/employer/applicants` | Who applied to your postings, with counts. `score` is always null. |
| PATCH | `/employer/applicants/:id` | `status` in `submitted, in_review, accepted, rejected`. 404 unless the application is to your posting. |

**Admin.** The role is not the permission: each route names one of the seven scopes
(`approve_posts, moderate_reports, answer_support, manage_users, manage_catalogue, view_numbers,
manage_settings`). An admin holding none is refused everywhere.

| Method | Path | Scope |
| --- | --- | --- |
| GET | `/admin/stats` | view_numbers |
| GET | `/admin/users`, `/admin/applications` | manage_users |
| PATCH | `/admin/users/:id/role` | manage_users — `student\|employer\|admin` |
| PATCH | `/admin/users/:id/status`, `/admin/users/:id/scopes` | manage_users |
| DELETE | `/admin/users/:id` | manage_users (permanent: the row and its data go; refused while the account heads sub-admins, and refused if it is the last administrator holding manage_users) |
| POST | `/admin/users/:id/head` | manage_users (promotes a sub-admin to head over the rest) |
| GET | `/admin/team` | manage_users (which administrator answers to which) |
| GET | `/admin/reports`, PATCH `/reports/:id` | moderate_reports |
| GET | `/moderation/queue`, POST `/moderation/:id/decision` | moderate_reports (full only) |
| GET | `/admin/courses`, `/admin/providers`, `/admin/connectors`, `/admin/verifications`, `/admin/sources` | manage_catalogue |
| PATCH | `/providers/:id/status` (active\|paused\|blocked), DELETE `/providers/:id` | manage_catalogue |
| POST | `/admin/sync`, GET `/admin/sync/status`, `/admin/sync/latest` | manage_catalogue |
| GET | `/admin/services`, POST `/admin/services/:service/ping\|restart\|stop` | manage_catalogue (full only) |
| GET | `/admin/pipeline`, `/admin/pipeline/steps`, `/guards`, `/connections`, `/github*`, `/source?path=` | manage_catalogue |
| POST | `/admin/pipeline/verify`, `/admin/pipeline/run` | manage_catalogue |
| GET | `/approvals`, PATCH `/approvals/:id` | approve_posts — `approved_permanent\|approved_once\|revoked` |
| POST | `/admin/notifications` | answer_support — `{title (120), body (500), recipient: 'all'\|email}` |

## 6. Where the two layers differ

These are real differences on 85a8f98. The first group was fixed by this audit; the second is
left alone because the fix would change a shape a page already sends.

Fixed: registration validation (email format, 8-character password, 120-character name) in lite;
the application and save target must exist in lite; `PATCH /admin/users/:id/role` accepts only the
three roles in lite; `GET /threads/:id/messages` 404s for a missing thread in lite; every refusal
has the one shape; the wildcard CORS answer no longer advertises credentials; a registration that
asks for an admin is refused rather than downgraded.

Fixed after the audit, both layers now agreeing:

- `POST /follows` — one vocabulary (`backend/lib/follows.js`). `frontend/js/catalog-store.js` sends
  `targetType` **and** `entityType`; either is read, `employer` normalises to `company`, and a
  company with no provider row is followable in full mode instead of a 404.
- `GET /auth/dev-mailbox` — full mode now requires `manage_settings`, the scope lite already asked
  for. The outbox holds every password-reset link.
- `POST /threads/:id/read` — full mode now makes the same ownership check as `GET /threads/:id`.
- `GET /employer/approvals` — full mode read `SELECT id, name, email FROM users`; the `users` view
  (`database/mysql/core/016_accounts.sql`) has `full_name`, so the decider name errored whenever a
  decision existed. It reads `full_name` now.
- The legacy registry bridge (`backend/routes/registry.routes.js`) no longer answers the
  unauthenticated writes and private reads it used to hold — `PATCH|DELETE /providers/:id`,
  `POST /reports`, `PATCH /reports/:id`, `POST /messages`, `GET|POST /follows`,
  `GET /notifications`, `POST /notifications/read-all`, `POST /admin/sync`. The API answers every
  one of those paths with a session and the scope it names; the second copy is gone rather than
  guarded twice.

Open, and what a frontend lane should assume:

- `POST /opportunities/apply` (legacy) — the applicant is the session now, not `applicantEmail` in
  the body: 401 without a token, 501 in lite (no application store), 410 for a posting id. The write
  the pages use is `POST /applications`.
- `PATCH /applications/:id/status`, `GET /saved-searches` POST, `/moderation/*`, `/admin/services/*`,
  `/admin/applications`, `/admin/reports` in full mode — no lite counterpart, or the other way
  round. A page that needs one of these is full-stack only.
- `GET /search?limit=` — honoured in full mode, ignored in lite.
- No rate limit on `/auth/login`, `/auth/register` or `/auth/forgot`. The only limiter in the tree
  (`backend/middleware/rate-limit.middleware.js`, 120/min) runs inside the legacy bridge and keys on
  the client-supplied `X-Forwarded-For`.
- A refusal from the browser demo session carries two keys, not four. `fail()` in
  `frontend/js/local-api.js` (line 302 today) answers `{ success: false, error }`; the server's error
  handler (`backend/app.js`, lines 128-144 today) answers `{ success, error, message, path }`. A
  caller that reads `.message` or `.path` works against the server and reads `undefined` in the
  static build. This is every refusal the demo makes, not only registration, so each page that reads
  a refusal body needs a look at the same time as the function changes.

## 7. Checking it

```bash
DATABASE_MODE=lite PORT=4399 SEED_DEMO_ADMIN=true LITE_ADMIN_PASSWORD='<8+ chars>' node backend/server.js
node tests/backend-modular-api.test.js
node --test --test-force-exit tests/lite.test.js tests/admin-scopes.test.js tests/guards.test.js tests/roadmap.test.js tests/follows-vocabulary.test.js
```

`tests/auth-security-test.js` was red on `main` for a while and is green again since the suite was
rewritten against what the server actually answers: §1 asserts the admin refusal as the 403 the API
gives (not the 400 lite used to give), §2 adds the 409 for a taken address, §5 tests the 1 MB body
limit instead of the pre-rewrite 16 KB, §6 sets `ALLOWED_ORIGINS` (the variable the server reads)
and asserts the missing `access-control-allow-origin` header rather than a 403 preflight, and §8
matches the `admin.html` guard tag with its attributes. Run it as `node tests/auth-security-test.js`;
it is not part of `npm test`, so nothing runs it for you.

`tests/register-refusals.test.js` is the table of registration refusals that the API router, the
lite router and the demo session all have to answer the same way, word for word; the cases live in
`tests/fixtures/register-refusal-cases.js` so the demo can be checked against the same file.
