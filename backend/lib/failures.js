'use strict';
/**
 * Every failure this API can produce, and what each one says.
 *
 * WHY A CATALOGUE AND NOT A PILE OF THROW SITES. A refusal used to be whatever the handler
 * happened to write: `{ error }` here, `{ success: false, message }` there, a bare 500 with a
 * driver string from MySQL, and an empty body where the route forgot. A client could not tell a
 * wrong password from an expired session, and the person reading the answer could not tell which
 * file to open. So each refusal is now a code in this table: the status, one sentence a person
 * can read, what causes it, which module raises it, and how to repair it. The response carries
 * the code, the sentence, the fix and the module (see envelope() below), and
 * docs/reference/failures.md is generated from this table, so the documentation cannot drift from
 * the code - tests/failure-catalogue.test.js fails when either side gains an entry the other does
 * not have.
 *
 * WHAT IS CONSISTENT, AND WHAT IS NOT. The envelope is the same everywhere - the same keys, in the
 * same meaning - because that is what a client parses. The sentences are NOT the same: a 401 says
 * which credential is missing or spent and how to get a new one, a 403 names the role or the
 * console scope that would work, a 503 names what is unavailable. Two failures that end up
 * saying the same sentence are a bug in this file, and the test says so.
 *
 * ONE CODE PER MEANING, NOT ONE CODE PER STATUS. `AUTH_REQUIRED` (nothing was sent) and
 * `AUTH_SESSION_EXPIRED` (something was sent and it is past its expiry) are both 401 and are not
 * the same failure; a client that retries the first with a fresh sign-in and the second with the
 * token it already has would be wrong. The same holds for role and console scope, for a missing
 * row and a missing route, and for a database that is down and a database that is behind.
 *
 * NO LINE NUMBERS, ANYWHERE. A line number in a message or in the docs is wrong the week after it
 * is written, so a failure names its module and its function and nothing finer. The module comes
 * from the raise site itself (lib/http.js reads it off the stack and keeps only the path), which
 * is why a route that throws an ApiError needs no wiring to be described here.
 */

/* The catalogue. Keyed by the machine code a client branches on; the order is the order
 * docs/reference/failures.md prints. */
const CODES = {
  /* ---------------------------------------------------------------- 400 - the request */
  VALIDATION_FAILED: {
    status: 400,
    title: 'A field did not pass validation',
    means: 'A field in the request is missing, the wrong type, or longer than the column it is written to.',
    cause: 'The caller sent a value the route\'s own validation refuses: a number where an address belongs, a blank required field, a subject past 200 characters. lib/validate.js does the checking and names the field and the limit.',
    raisedBy: 'backend/lib/validate.js (text, email, password, profileName, plainObject), and every route that validates a body',
    fix: 'Send the field the sentence names, as the type it states and inside the limit it states. The limits are the MAX table in backend/lib/validate.js, and they match the columns in database/sql.',
    message: 'The request was refused: a field is missing, the wrong type, or past the limit its column allows.',
    example: 'POST /api/v1/auth/register with {"email":"not-an-address"}',
  },
  BODY_NOT_JSON: {
    status: 400,
    title: 'The body is not JSON',
    means: 'A body arrived and it did not parse as JSON, so no field could be read at all.',
    cause: 'express.json() raised entity.parse.failed: a truncated body, single quotes, a trailing comma, or a form-encoded post aimed at a JSON route.',
    raisedBy: 'backend/app.js (errorHandler), on the parser\'s own error',
    fix: 'Send a valid JSON body with Content-Type: application/json. A client that builds the body by hand should JSON.stringify an object rather than paste it; a form post belongs on the urlencoded parser that app.js mounts after the JSON one.',
    message: 'That request body did not parse as JSON, so nothing in it could be read.',
    example: 'POST /api/v1/auth/login with the body {"email": "a@b.co",}',
  },
  PARAM_NOT_SUPPORTED: {
    status: 400,
    title: 'A query parameter this endpoint does not implement',
    means: 'The request asked for a shape of answer this list does not produce.',
    cause: '?all=1 was sent to a list that pages. Only /courses and /providers answer every row in one page; every other list would answer a normal page and the caller would not be able to tell.',
    raisedBy: 'backend/app.js (the ?all=1 gate in front of the routers)',
    fix: 'Page the list with ?page= and ?limit= (1-200, default 20) and read totalPages from the answer. If a client really needs every row of another list, add it to ALL_SUPPORTED in backend/app.js and give the route a reasoned size.',
    message: '?all=1 is not supported on this list. Page it with ?page= and ?limit=.',
    example: 'GET /api/v1/jobs?all=1',
  },
  URL_REQUIRED: {
    status: 400,
    title: 'A link preview needs a link',
    means: 'The request asked for a preview of a link and did not say which link.',
    cause: 'The client called /link-preview with no url parameter, or with one that is only spaces. The chat sends the link a person typed, so this code means a card was asked for before a link was chosen.',
    raisedBy: 'backend/routes/link-preview.api.routes.js (GET /link-preview) and backend/lite/routes.js, the same route in the demo build',
    fix: 'Send the link with the request: GET /api/v1/link-preview?url=<the link>. From a page, the card was asked for before a link was picked; pick one and it asks again.',
    message: 'A link preview needs a link to preview.',
    example: 'GET /api/v1/link-preview with no url parameter',
  },

  PROFILE_FIELD_NOT_PUBLIC: {
    status: 400,
    title: 'A published profile carried a field a reader is not shown',
    means: 'The payload being published names a field outside the list a published profile carries.',
    cause: 'The payload was built by a browser or by hand rather than from the fields the share page shows. The server decides what a published profile exposes, so a field outside that list is refused instead of being dropped: dropping it would tell the student their profile carries something it does not.',
    raisedBy: 'backend/routes/profiles.api.routes.js (accepted()), reading the raw payload before the decoder, which would have dropped the field and hidden the fault',
    fix: 'Publish only the fields the share page shows. The list is PUBLIC_FIELDS in backend/routes/profiles.api.routes.js; remove the field the message names and publish again.',
    message: 'That published profile carries a field a reader is never shown. Remove it and publish again.',
    example: 'PUT /api/v1/profiles/me/share with a payload carrying "email"',
  },

  /* ---------------------------------------------------------------- 401 - who is asking */
  AUTH_REQUIRED: {
    status: 401,
    title: 'No credential on the request',
    means: 'The request carried no session token, so the server does not know who is asking.',
    cause: 'No Authorization header, or one that is not "Bearer <token>". A page calling the API before sign-in, or a fetch that dropped the header, does this.',
    raisedBy: 'backend/middleware/auth.js (requireAuth, requireRole, requireScope), and the same guard in backend/lite/routes.js',
    fix: 'Send Authorization: Bearer <session token>. The token comes from POST /api/v1/auth/login; the browser keeps it after sign-in (frontend/js/api.js) and sends it on every call.',
    message: 'This request needs a signed-in account: send Authorization: Bearer <session token>.',
    example: 'GET /api/v1/saves with no Authorization header',
  },
  AUTH_SESSION_EXPIRED: {
    status: 401,
    title: 'The session token has expired',
    means: 'A token was presented and it is past the expiry the server wrote when it issued it.',
    cause: 'app_sessions.expires_at has passed. A tab left open past the session lifetime, or a token kept in storage across days, reaches this.',
    raisedBy: 'backend/middleware/auth.js (explainToken, from requireAuth)',
    fix: 'Sign in again: POST /api/v1/auth/login issues a new token and the browser replaces the stored one. A client that gets this code should clear the token it holds rather than retry with it.',
    message: 'That session has expired. Sign in again to get a new one.',
    example: 'GET /api/v1/saves with a token whose expires_at has passed',
  },
  AUTH_SESSION_REVOKED: {
    status: 401,
    title: 'The session was ended',
    means: 'The token was a real session and it has been revoked: signed out, or ended by a password change or reset.',
    cause: 'app_sessions.revoked_at is set. Sign-out sets it, and so do the password change and password reset handlers, because a password change that leaves old sessions alive is not a password change.',
    raisedBy: 'backend/middleware/auth.js (explainToken, from requireAuth)',
    fix: 'Sign in again with the current password. Nothing is wrong with the request; the session it used was deliberately ended.',
    message: 'That session was signed out or ended by a password change, so it no longer authenticates. Sign in again.',
    example: 'POST /api/v1/auth/logout, then GET /api/v1/saves with the same token',
  },
  AUTH_SESSION_UNKNOWN: {
    status: 401,
    title: 'The token is not a session this server issued',
    means: 'A token was presented, and no row in the session table hashes to it.',
    cause: 'A token from another deployment, a hand-made string, a client-side "simulated-token-*" session, or a token whose row was removed when the database was rebuilt.',
    raisedBy: 'backend/middleware/auth.js (explainToken, from requireAuth), backend/routes/auth.api.routes.js (/auth/session), backend/lite/routes.js',
    fix: 'Sign in again to get a token this server issued. If the session table was rebuilt, every browser needs to sign in once more.',
    message: 'That token is not a session this server issued. Sign in again to get one.',
    example: 'GET /api/v1/saves with Authorization: Bearer simulated-token-abc',
  },
  AUTH_ACCOUNT_INACTIVE: {
    status: 401,
    title: 'The account behind the session is not active',
    means: 'The session row is live, and the account it belongs to is suspended or deleted, so it authenticates nothing.',
    cause: 'app_users.status is not "active". The status is read on every request, and a status this server cannot read is refused rather than assumed, so a missing column also lands here.',
    raisedBy: 'backend/middleware/auth.js (explainToken, from requireAuth)',
    fix: 'An administrator re-activates the account in the users console (PATCH /api/v1/admin/users/:id/status). Until then every token for it is refused, by design.',
    message: 'This account is not active, so its sessions do not authenticate. An administrator re-activates it in the console.',
    example: 'Sign in, suspend the account in the admin console, then GET /api/v1/saves with the token',
  },
  AUTH_NO_ACCOUNTS: {
    status: 401,
    title: 'The database has no accounts in it',
    means: 'A sign-in was attempted against a database whose account table is empty, so no address and no password can be right.',
    cause: 'The schema was migrated and the seed never ran, which is what a fresh checkout reaches by running npm run migrate and npm start. It is not about the address that was typed, and it is not a wrong password.',
    raisedBy: 'backend/routes/auth.api.routes.js (/auth/login), and the start-up line in backend/server.js that says the same thing before the first attempt',
    fix: 'Run npm run seed to create the demo accounts, then sign in again. For the administrator as well, put SEED_DEMO_ADMIN=true and ADMIN_PASSWORD of at least 8 characters in .env before running it; npm run create-admin creates only the administrator.',
    message: 'This database has no accounts in it yet, so no password can work, including the demo ones. Run npm run seed to create them.',
    example: 'POST /api/v1/auth/login on a database that has been migrated and not seeded',
  },
  AUTH_BAD_CREDENTIALS: {
    status: 401,
    title: 'The address and password do not match',
    means: 'A sign-in was attempted and the pair is wrong, or the address has no account.',
    cause: 'POST /auth/login with a password that does not verify against the stored hash, or an address with no row. Both answer the same way on purpose: an answer that differed would say which addresses are registered.',
    raisedBy: 'backend/routes/auth.api.routes.js (/auth/login), backend/lite/routes.js (/auth/login)',
    fix: 'Sign in with the right password, or ask for a reset link (POST /api/v1/auth/forgot). An administrator can also set the password in the users console.',
    message: 'That address and password do not match an active account.',
    example: 'POST /api/v1/auth/login with a wrong password',
  },

  /* ---------------------------------------------------------------- 402 - the allowance */
  ALLOWANCE_EXHAUSTED: {
    status: 402,
    title: 'A metered allowance is used up',
    means: 'The request needs a metered allowance this deployment does not own outright, and that allowance is spent for now. The caller did nothing wrong, and retrying before the allowance refills will fail the same way.',
    cause: 'A metered service refused because the count is used up: the GitHub API refused a read because the hourly request allowance for this token is spent, or the mail provider refused a message because its plan is exhausted. This product meters nothing per account - there is no plan, no credit and no paid tier - so this code is only ever a third-party allowance. A server with no GitHub token does not reach this code: when its anonymous allowance is spent the runner answers that it has no credential, which is a state the console renders rather than a bill.',
    raisedBy: 'backend/lib/pipeline-github.js (ask), reported by backend/routes/admin.api.routes.js (/admin/pipeline/github, /github/jobs, /github/log); backend/lib/mail.js logs it for a refused reset message',
    fix: 'Wait for the allowance to refill, or give the deployment its own: set GITHUB_TOKEN in the server environment so the GitHub reads come from a token\'s 5,000-an-hour allowance instead of the 60-an-hour anonymous one, and give the mail transport (MAIL_HTTP_URL, MAIL_HTTP_TOKEN) an account with allowance left. GitHub reports its own reset time in the answer it refused.',
    message: 'A metered allowance this deployment uses is spent, so the request could not be served. The sentence above the code names which one.',
    example: 'GET /api/v1/admin/pipeline/github after the GitHub API allowance for the token is spent',
  },
  UPSTREAM_FAILED: {
    status: 502,
    title: 'A service this deployment depends on failed',
    means: 'The request was well formed, this server was healthy, and a service it reads from answered with a failure that is not about allowance.',
    cause: 'GitHub answered 5xx or an unreadable body to a pipeline read, or the mail provider answered a failure that is not a quota. Nothing in this product\'s own database or code is implicated.',
    raisedBy: 'backend/lib/pipeline-github.js (ask), reported by backend/routes/admin.api.routes.js (/admin/pipeline/github, /github/jobs, /github/log); backend/lib/mail.js logs it for a refused reset message',
    fix: 'Read the upstream status and body in the log line: it is the other service\'s failure, not this one\'s. Check that service\'s status page, then retry. If it persists, the fix belongs in the module named in source - GITHUB_TOKEN and GITHUB_API_TIMEOUT_MS for GitHub, MAIL_HTTP_URL and MAIL_HTTP_TOKEN for the mail provider.',
    message: 'A service this deployment reads from failed, so the request could not be answered from it.',
    example: 'GET /api/v1/admin/pipeline/github while api.github.com answers 500',
  },

  /* ---------------------------------------------------------------- 403 - not permitted */
  FORBIDDEN: {
    status: 403,
    title: 'This account may not do this',
    means: 'The account is signed in and the action is not one its role, seat or ownership allows.',
    cause: 'The route\'s own ownership or role check refused: a student reading an employer surface, a company member editing another company\'s posting, a person opening a conversation that is not theirs.',
    raisedBy: 'the route that owns the check: backend/routes/*.api.routes.js, backend/lib/provider-scope.js, backend/lib/employer-membership.js',
    fix: 'The sentence names what would be allowed. Sign in as an account that holds it, or have an administrator grant it (console scopes, company seat, provider binding).',
    message: 'This account is signed in and is not permitted to do this.',
    example: 'GET /api/v1/employers/me/followers as a student',
  },
  FORBIDDEN_ROLE: {
    status: 403,
    title: 'The wrong role',
    means: 'The action belongs to a role this account does not hold. The sentence names the role that would work.',
    cause: 'requireRole(...) in backend/middleware/auth.js was given a role list that does not include this account\'s role.',
    raisedBy: 'backend/middleware/auth.js (requireRole), and the hand-written role checks in backend/lite/routes.js',
    fix: 'Use an account of the named role. Roles are set when an account is provisioned (POST /api/v1/auth/register for a student, the admin console for an admin), so a wrong role is an account problem, not a request problem.',
    message: 'This action belongs to a role this account does not hold. The sentence names the role that would.',
    example: 'POST /api/v1/opportunities as a student',
  },
  FORBIDDEN_SCOPE: {
    status: 403,
    title: 'An administrator without that console scope',
    means: 'The account is an administrator and its seat does not include the scope this action needs.',
    cause: 'requireScope(scope) found the scope absent from admin_scopes for this account. An administrator holding no scopes holds no permission: the empty list is refused, never read as "all of them".',
    raisedBy: 'backend/middleware/auth.js (requireScope), the adminScope wrapper in backend/routes/admin.api.routes.js, backend/lite/routes.js',
    fix: 'The head administrator adds the scope to that seat in the console (PATCH /api/v1/admin/users/:id/permissions). The seven scopes are defined in backend/lib/admin-scopes.js.',
    message: 'This administrator seat does not include the scope this action needs.',
    example: 'POST /api/v1/admin/notifications as a sub-admin without answer_support',
  },
  FORBIDDEN_OTHER_ACCOUNT: {
    status: 403,
    title: 'The row belongs to somebody else',
    means: 'The row exists and it belongs to another account, so this session may not read or change it.',
    cause: 'An ownership check compared the row\'s owner with the signed-in account and refused. Answering 404 instead would hide that the row exists; this product answers 403 and says whose it is.',
    raisedBy: 'backend/routes/messages.api.routes.js, backend/routes/opportunities.api.routes.js, backend/lib/provider-scope.js, backend/lib/completion-verification.js',
    fix: 'Use the account that owns the row. A message thread belongs to its two participants; an application belongs to the student who sent it; a provider page belongs to the provider the account is bound to.',
    message: 'That row belongs to another account, so this session may not read or change it.',
    example: 'GET /api/v1/threads/<another account\'s thread>',
  },

  /* ---------------------------------------------------------------- 404 - not there */
  NOT_FOUND: {
    status: 404,
    title: 'No such row, page or file',
    means: 'The address is one this API answers, and there is nothing at the id it names.',
    cause: 'A lookup by id, slug or file name returned no row: a deleted posting, a provider slug that no longer exists, a dataset file that is not shipped.',
    raisedBy: 'the route that did the lookup: backend/routes/*.api.routes.js, backend/lib/*.js',
    fix: 'Read the collection first (the list endpoint, or /api/v1/search) and use an id from it. A row that was deleted answers this code for good; nothing about the request is wrong.',
    message: 'There is nothing at the id this request names.',
    example: 'GET /api/v1/courses/99999999',
  },
  NO_ROUTE: {
    status: 404,
    title: 'No route for this method and path',
    means: 'The path is not one this API serves at all, or not for this method.',
    cause: 'The request reached the end of the router chain under /api without matching a route: a typo in the path, a wrong method (PATCH where the route is POST), or a client built against a different version.',
    raisedBy: 'backend/app.js (the last API handler)',
    fix: 'Check the method and the path against docs/README.md and the route files in backend/routes. The answer names the method and path it could not find, which is the string to compare.',
    message: 'This API has no route for that method and path.',
    example: 'GET /api/v1/does-not-exist',
  },

  /* ---------------------------------------------------------------- 409 - the state */
  DELETE_WOULD_ORPHAN: {
    status: 409,
    title: 'Deleting this account would leave work nobody can answer',
    means: 'The delete names an employer account that still holds postings, seats or waiting applications, and the request did not say what should happen to them.',
    cause: 'An administrator deleted an employer account without revokePostings: true while the account still had postings, a team, or applications waiting on an answer. backend/lib/account-deletion.js refuses rather than deleting the account and leaving postings that nobody can take down and applications nobody can answer.',
    raisedBy: 'backend/lib/account-deletion.js, reached from the admin account delete route',
    fix: 'Send the delete again with revokePostings: true. That takes the postings down and closes the waiting applications in the same step, which is what the refusal is asking you to agree to.',
    message: 'This account still holds work other people are waiting on. Send the delete again with revokePostings: true to take the postings down and close the waiting applications in the same step.',
    example: 'DELETE an admin account row for an employer that still has postings',
  },

  CONFLICT: {
    status: 409,
    title: 'The row is not in a state that allows this',
    means: 'The request is well formed and conflicts with the row as it stands: a duplicate, a second owner, a job already running, a course with nothing to quiz.',
    cause: 'A uniqueness check, a state check or a "last one" check refused: the address is already registered, this is the only owner of the company, a sync run is already in progress, the track is already enrolled.',
    raisedBy: 'the route that owns the check: backend/routes/*.api.routes.js, backend/lib/employer-membership.js, backend/lib/completion-verification.js',
    fix: 'Read the current state and change the request to match it: sign in instead of registering, hand the owner role to somebody else first, wait for the running job, drop the duplicate.',
    message: 'This request conflicts with the row as it stands right now.',
    example: 'POST /api/v1/auth/register with an address that already has an account',
  },

  /* ---------------------------------------------------------------- 410 - gone */
  /* The status answers "this existed and is not available any more", and the sentence says which
   * way. It is the default for a 410 that names no code, so it has to be true of every one of them:
   * a used invitation, a retired endpoint, a row removed in a way that keeps its id answering. The
   * codes below it are the ones worth naming, and a route that can say something more precise than
   * this one should name it. */
  GONE: {
    status: 410,
    title: 'The thing this request named is gone',
    means: 'The address is one this API answers, and the row, link or endpoint it names is not available to anybody any more.',
    cause: 'A one-time link that was used, cancelled or expired; an endpoint the product retired; a row removed in a way that leaves its id answering rather than 404. Which of those it was is in the sentence, because the status alone cannot say it.',
    raisedBy: 'the route that owns the one-time thing: backend/routes/employers.api.routes.js, backend/routes/opportunities.api.routes.js, backend/lite/routes.js',
    fix: 'Act on the state the sentence names: ask for a fresh link, sign in instead of reusing a link, or use the endpoint the sentence points at. Sending the same request again cannot succeed.',
    message: 'What this request named is no longer available.',
    example: 'DELETE of a posting that an administrator already removed',
  },

  QUIZ_EXPIRED: {
    status: 410,
    title: 'The quiz has expired',
    means: 'A completion quiz was issued and its sitting window has passed, so the answers cannot be accepted.',
    cause: 'The signed quizId carries its own expiry (backend/lib/completion-verification.js). A page left open past it, or an answer sent after the window closed, reaches this.',
    raisedBy: 'backend/lib/completion-verification.js (verifyQuiz)',
    fix: 'Ask for a new quiz (GET /api/v1/courses/:id/quiz) and answer it in one sitting. The old quizId is spent; nothing else about the request was wrong.',
    message: 'This quiz has expired. Request a new one and answer it in one sitting.',
    example: 'POST /api/v1/completions with a quizId older than its window',
  },


  /* The invitation's own code. Without it the three refusals below inherited the quiz entry by
   * omission - the status was 410 and BY_STATUS answered QUIZ_EXPIRED - so a person whose company
   * had cancelled their link read "Ask for a new quiz (GET /api/v1/courses/:id/quiz)". The status
   * was right and the instruction was for a different product surface. */
  INVITATION_GONE: {
    status: 410,
    title: 'The company invitation is not open',
    means: 'The invitation behind this link was used already, was cancelled by the company, or has passed its expiry, so there is no seat to join with it.',
    cause: 'A team invitation is one link with one use (database/sql/employer/056_employer_memberships.sql). A second visit after it was accepted, a link the company revoked when it sent a newer one, or one left past its seven days reaches this.',
    raisedBy: 'the invitation reads in backend/routes/employers.api.routes.js and backend/lite/routes.js',
    fix: 'Ask the company to send a new invitation from its Team section. If you already joined, sign in instead: the seat is on your account, not on the link.',
    message: 'This invitation is not open any more.',
    example: 'GET /api/v1/invitations/open with a link the company replaced',
  },

  /* ---------------------------------------------------------------- 413 - too big */
  BODY_TOO_LARGE: {
    status: 413,
    title: 'The body is larger than this route accepts',
    means: 'The bytes arrived and were refused before any field was read.',
    cause: 'The body exceeded the limit on the route: 1 MB generally, 4 MB on /api/v1/achievements because a certificate arrives as a base64 image. A picture posted to a route that takes JSON does this.',
    raisedBy: 'backend/app.js (express.json limits), on the parser\'s entity.too.large',
    fix: 'Send less: a certificate image under 2 MB (the account media store refuses more), a roadmap under 64 KB, a profile picture under 200,000 base64 characters. The limits are named in the sentence each route writes.',
    message: 'That request body is larger than the limit this route accepts.',
    example: 'POST /api/v1/achievements with a 6 MB certificate data URL',
  },

  /* ---------------------------------------------------------------- 415 - wrong type */
  UNSUPPORTED_MEDIA_TYPE: {
    status: 415,
    title: 'The request is not the content type the route takes',
    means: 'The route reads JSON and the request declared something else.',
    cause: 'req.is(\'application/json\') was false: a form post, a text/plain body, or a fetch that set no Content-Type at all.',
    raisedBy: 'backend/routes/roadmap.api.routes.js, backend/lite/routes.js (the roadmap save)',
    fix: 'Send Content-Type: application/json with a JSON body. A fetch that passes a string body should pass an object and let JSON.stringify set the type.',
    message: 'This route reads JSON and the request declared another content type.',
    example: 'PUT /api/v1/roadmap with Content-Type: text/plain',
  },

  /* ---------------------------------------------------------------- 422 - did not verify */
  VERIFICATION_FAILED: {
    status: 422,
    title: 'The evidence did not verify',
    means: 'The request was valid and the thing it asked the server to check did not check out.',
    cause: 'A completion claim whose evidence did not match (a certificate that does not name the course, a quiz score below the pass mark). The body carries the verdict, the score and the reason, because the caller needs them to fix the claim.',
    raisedBy: 'backend/lib/completion-verification.js, backend/lite/routes.js (POST /completions)',
    fix: 'Send evidence for the course being claimed: the certificate URL the course page lists, or a quiz answered at or above the pass mark. The body says which check failed.',
    message: 'The evidence sent did not verify, so the completion was not recorded.',
    example: 'POST /api/v1/completions with a certificate for a different course',
  },

  /* ---------------------------------------------------------------- 429 - too often */
  RATE_LIMITED: {
    status: 429,
    title: 'Too many attempts in this window',
    means: 'The caller has spent the allowance for this endpoint and the next token has not refilled yet.',
    cause: 'A token bucket in backend/lib/rate-limit.js is empty: the sign-in, register and forgot routes spend per address-and-identity and per client address, and every other API path spends from the 120-a-minute window in backend/middleware/rate-limit.middleware.js.',
    raisedBy: 'backend/app.js (the account limiter), backend/middleware/rate-limit.middleware.js',
    fix: 'Wait the number of seconds in retryAfter (also in the Retry-After header) and retry once. A correct password is never refused by somebody else\'s guessing: the buckets are checked before the password is verified and spent only when an attempt fails.',
    message: 'Too many attempts. Wait for retryAfter seconds, then try again.',
    example: 'Six wrong passwords for one address inside a minute',
  },

  /* ---------------------------------------------------------------- 500 - ours */
  INTERNAL: {
    status: 500,
    title: 'An error this server did not plan for',
    means: 'The request was well formed and the handler failed in a way it does not know how to describe.',
    cause: 'An exception no route caught: a null where a row was expected, a shape the code did not anticipate, a bug in a handler. The full error, with its stack, is on the server log and never in the answer.',
    raisedBy: 'whatever threw; the answer names the module it came from',
    fix: 'Read the log line for this request: it carries the error and the stack. The answer\'s source field names the module to open. This is a bug, so the fix belongs in that module, not in the caller\'s request.',
    message: 'This server hit an error it did not plan for while answering the request. Nothing about the request was wrong.',
    example: 'any handler that throws a plain Error',
  },

  /* ---------------------------------------------------------------- 501 - not in this build */
  MODE_UNSUPPORTED: {
    status: 501,
    title: 'This build does not implement that',
    means: 'The route exists and the process is running in lite mode, where it answers from the shipped dataset and cannot write.',
    cause: 'DATABASE_MODE=lite (backend/mode.js). Lite mode serves frontend/data with no MySQL and no MongoDB, so a write that needs the full stack is refused rather than half-done.',
    raisedBy: 'backend/lite/routes.js (notInLite and the provider delete route)',
    fix: 'Run the full stack: DATABASE_MODE=full with MySQL and MongoDB up (npm run migrate, then npm start). The demo build is the only place this code appears.',
    message: 'This build runs in lite mode over the shipped dataset, and this action needs the full stack.',
    example: 'DELETE /api/v1/providers/12 against a lite-mode server',
  },

  /* ---------------------------------------------------------------- 503 - the deployment */
  SCHEMA_BEHIND: {
    status: 503,
    title: 'The database has not applied a migration this build needs',
    means: 'The migrator\'s ledger is behind the manifest this build expects, so a table or column it reads does not exist yet.',
    cause: 'A deploy shipped code before running the migrations, or a migration failed and the ledger recorded nothing. Every route that touches the new column would fail on its own with a driver error; the schema gate answers first, and names the files.',
    raisedBy: 'backend/middleware/schema-gate.js (in front of every router except /health), and backend/app.js (errorHandler) for a driver error that got through',
    fix: 'Run npm run migrate against the database this process is pointed at. The sentence lists the missing migration files; the schema object in the body carries expected, applied and missing, and /api/v1/health/schema reports the same ledger on its own.',
    message: 'The database schema is behind this build: a migration this version needs has not been applied.',
    example: 'Run a build that needs a new migration against a database that has not had npm run migrate',
  },
  DB_UNREACHABLE: {
    status: 503,
    title: 'A database this server depends on did not answer',
    means: 'The process is up and the request could not be answered because MySQL or MongoDB refused the connection or dropped it.',
    cause: 'The driver raised ECONNREFUSED, ETIMEDOUT, ENOTFOUND, EHOSTUNREACH, ENETUNREACH, PROTOCOL_CONNECTION_LOST, PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR or POOL_CLOSED. The database is stopped, restarting, or the host or port in the environment is wrong.',
    raisedBy: 'backend/app.js (errorHandler), on a driver error from backend/db/mysql.js or backend/db/mongo.js',
    fix: 'Start the database and check the connection settings in .env (DB_HOST, DB_PORT, MONGO_URI). GET /api/v1/health reports each dependency with the error it produced, and /api/v1/ping answers without touching a database, so a page can tell "no server" from "server, no database".',
    message: 'A database this server depends on is not reachable, so the request could not be answered.',
    example: 'Stop MySQL and GET /api/v1/courses',
  },
  DEPENDENCY_DOWN: {
    status: 503,
    title: 'This deployment is degraded',
    means: 'The health report found at least one dependency down or behind, and says which.',
    cause: 'MySQL or MongoDB did not answer, or the schema is behind this build. The body carries each dependency with its own error, the schema ledger, and one problem sentence that names all of them.',
    raisedBy: 'backend/routes/health.api.routes.js (/health, /health/schema)',
    fix: 'Read the problem line in the body: it names each dependency and its error. Start what is down, or run npm run migrate for a schema that is behind. This endpoint is exempt from the schema gate on purpose: a probe that 503s because the answer is "behind" cannot be read.',
    message: 'This deployment is degraded: a dependency is down or behind. The body names which.',
    example: 'GET /api/v1/health with MongoDB stopped',
  },
};

/* The code a status answers when the raise site did not name one. Every one of these is a code in
 * CODES above, so a route that throws `new ApiError(400, 'email is required.')` still answers with a
 * code a client can branch on, and the sentence the route wrote is the one a person reads. */
const BY_STATUS = {
  400: 'VALIDATION_FAILED',
  401: 'AUTH_REQUIRED',
  402: 'ALLOWANCE_EXHAUSTED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  410: 'GONE',
  413: 'BODY_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'VERIFICATION_FAILED',
  429: 'RATE_LIMITED',
  500: 'INTERNAL',
  501: 'MODE_UNSUPPORTED',
  502: 'UPSTREAM_FAILED',
  503: 'DB_UNREACHABLE',
};

/* Why a session did not resolve. Named here so the two guards that answer for a dead session -
 * backend/middleware/auth.js in the full stack and backend/lite/routes.js in the demo build - choose
 * from one list, and so the catalogue test can see every code they can produce. */
const SESSION_REASONS = {
  required: 'AUTH_REQUIRED',
  expired: 'AUTH_SESSION_EXPIRED',
  revoked: 'AUTH_SESSION_REVOKED',
  unknown: 'AUTH_SESSION_UNKNOWN',
  inactive: 'AUTH_ACCOUNT_INACTIVE',
};

/* The codes nothing names at a raise site, and why each is still reachable.
 *
 * A route that throws `new ApiError(403, 'Not yours.')` answers FORBIDDEN because 403 has a default
 * code (BY_STATUS below). Naming the code at every such site would be a chance to name the wrong one
 * at each, so the default stays and the code is declared here instead: reachable by its status, not
 * by name. Only three codes need it, which is the point - the rest are named somewhere, and the test
 * says so rather than assuming it.
 *
 * THE DECLARATION IS A CLAIM THE TEST CHECKS. For each code here, the test requires that it really is
 * the default for its status and that something in backend/ really produces that status; and it
 * fails when a code listed here has a named raise site anyway, so this list cannot be used to silence
 * a code that stopped being reachable. A code that is neither named nor here nor in a classifier map
 * below is unreachable, and the suite says so.
 *
 * MODE_UNSUPPORTED is deliberately not here: backend/lite/routes.js names it through refuse(). It
 * used to look unreachable only because the test's scanner did not know that raise form.
 */
const REACHED_BY_STATUS = new Set([
  'FORBIDDEN',              // 403, the default for a refusal with no finer code
  'GONE',                   // 410, the default for a thing that has been taken away
  'UNSUPPORTED_MEDIA_TYPE', // 415, the default for the wrong content type
]);

/* The codes a refusal from another service can produce. They are named here, and chosen by
 * upstreamCode() below, rather than written as a literal at each call site: the classification is
 * one rule, and the catalogue test can see every code it can produce. */
const UPSTREAM_CODES = { allowance: 'ALLOWANCE_EXHAUSTED', failed: 'UPSTREAM_FAILED' };

/**
 * Which failure another service's refusal is.
 *
 * 402 and 429 are that service's allowance, and so is a 403 whose body says the rate limit was
 * exceeded - GitHub uses 403 for its primary limit and 429 for the secondary one. Everything else
 * the service answers is the service failing. The two used to arrive as one sentence with a number
 * in it, which left the reader unable to tell "wait an hour" from "that service is broken".
 */
function upstreamCode(status, body) {
  const asked = Number(status);
  if (asked === 402 || asked === 429) return UPSTREAM_CODES.allowance;
  if (asked === 403 && /rate limit|abuse/i.test(String(body || ''))) return UPSTREAM_CODES.allowance;
  return UPSTREAM_CODES.failed;
}

/** The keys a refusal body always carries, and nothing else may claim. */
const RESERVED_KEYS = ['success', 'status', 'code', 'error', 'message', 'fix', 'source'];

function isCode(value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(CODES, value);
}

/* The module a code is raised in, as a path a reader can open: the first repository path its
 * raisedBy names. `source` in an answer is this, because a client and a log line want one value they
 * can compare; the sentence around it belongs in the document, not in the answer. */
function moduleOf(entry) {
  const match = /(?:backend|scripts|tests)\/[A-Za-z0-9_./-]+\.js/.exec(String((entry && entry.raisedBy) || ''));
  return match ? match[0] : 'backend/lib/failures.js';
}

/** The catalogue entry for a code, or null. */
function entryOf(code) {
  return isCode(code) ? CODES[code] : null;
}

/** The status a code answers with. A code that is not in the catalogue is a bug, not a 500. */
function statusOf(code) {
  const entry = entryOf(code);
  if (!entry) throw new Error(`failures: "${code}" is not in the catalogue`);
  return entry.status;
}

/**
 * The code a status answers when no site named one.
 * An unmapped status keeps its own number and is described as the nearest thing this catalogue
 * knows: a 5xx is ours, anything else is the request's.
 */
function codeForStatus(status) {
  const asked = Number(status);
  if (BY_STATUS[asked]) return BY_STATUS[asked];
  return asked >= 500 ? 'INTERNAL' : 'VALIDATION_FAILED';
}

/**
 * The one refusal body. Same keys everywhere, different content per failure.
 *
 * @param {object} input
 * @param {string} input.code a code from CODES
 * @param {string} [input.message] the sentence this raise site wrote; the catalogue's own when absent
 * @param {string} [input.source] the module that raised it, repo-relative, no line numbers
 * @param {string} [input.path] the request path
 * @param {object} [input.extra] fields this failure carries (schema, retryAfter, driver, hint, field)
 * @returns {object} the body to send
 */
function envelope(input = {}) {
  const code = isCode(input.code) ? input.code : codeForStatus(input.status);
  const entry = CODES[code];
  const extra = {};
  const given = input.extra && typeof input.extra === 'object' ? input.extra : {};
  for (const [key, value] of Object.entries(given)) {
    if (RESERVED_KEYS.includes(key)) continue;
    if (value === undefined) continue;
    extra[key] = value;
  }
  const message = typeof input.message === 'string' && input.message.trim()
    ? input.message
    : entry.message;
  const body = {
    success: false,
    status: entry.status,
    code,
    error: message,
    message,
    fix: entry.fix,
    source: input.source || moduleOf(entry),
  };
  Object.assign(body, extra);
  if (input.path) body.path = String(input.path);
  return body;
}

/** Every code, in catalogue order. */
function codes() {
  return Object.keys(CODES);
}

/** The codes nothing raises yet, with the reason each is here anyway. */
function reserved() {
  return Object.keys(CODES).filter((code) => CODES[code].reserved === true);
}

module.exports = {
  REACHED_BY_STATUS,
  CODES,
  BY_STATUS,
  UPSTREAM_CODES,
  upstreamCode,
  SESSION_REASONS,
  RESERVED_KEYS,
  isCode,
  entryOf,
  moduleOf,
  statusOf,
  codeForStatus,
  envelope,
  codes,
  reserved,
};
