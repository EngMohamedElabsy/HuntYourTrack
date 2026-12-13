# Server-side page gating: the spec

The console's markup is served to anyone who asks for the file. This closes that, at the server, and
nothing else. It is a spec: no fix is written here and `backend/app.js` and `frontend/js/guard.js`
are not touched.

Measured on `main` at `90ace46`, on a lite-mode server, by requesting each page with no credential,
with a student's token and with an administrator's token.

**Implemented** as shape A below, in `backend/middleware/page-gate.js` and
`backend/lib/session-cookie.js`, with `tests/page-gate.test.js` holding it. Section 7 (what the
static host can and cannot do) is still the owner's decision and is unchanged.

---

## 1. The pages whose content is role-specific

Three. Everything else on the site is public by design. (This said four, and listed `pages/provider.html`; see the correction in the table below. A page is a role document when its own markup says `data-allowed-roles`, not when its name matches a seat.)

| Page | What is role-specific about it | anon | student token | admin token | Bytes served |
|------|-------------------------------|------|---------------|-------------|--------------|
| `pages/admin.html` | The console: eleven sections, every admin table, the queues, the pipeline panels | 200 | 200 | 200 | 350,922 |
| `pages/student.html` | The student's workspace: eight sections, the plan, saved, applications | 200 | 200 | 200 | 174,368 |
| `pages/employer.html` | The employer's workspace: postings, applicants, approvals | 200 | 200 | 200 | 147,959 |
| `pages/provider.html` | ~~A provider's own page and its courses~~ **Corrected: this page is public.** It is the catalogue's provider detail page, linked from the top bar's results and from `providers.html` with `?id=<slug>`, and `provider-account.js` hides the account band for visitors and for every other role. It belongs in the public list below, not in this table, and the first implementation gated it anyway because its name matches the provider seat: a student got a 403 and a visitor was bounced to sign-in, which broke provider discovery for everyone except the provider. Fixed in `backend/middleware/page-gate.js`, which now holds three pages, and `tests/page-gate.test.js` asserts both directions. | 200 | 200 | 200 | 14,734 |

All four answer 200 to all three callers with `Content-Type: text/html` and
`Cache-Control: public, max-age=0`. The server never looks at the `Authorization` header for these:
`express.static` (`backend/app.js:291`) serves the file and the header is ignored.

**The near-misses, and why they are not on the list**

| Page | Why it stays public |
|------|---------------------|
| `pages/profile.html` | It is the public profile, opened by a company with no account through a share link; the page is the point |
| `pages/roadmap.html` | A visitor can draw a plan with no account (the guest store), so the page has a legitimate anonymous use |
| `pages/cv-match.html` | The analysis runs in the page over a file the reader chose; the server holds nothing |
| `pages/onboarding.html` | The wizard's content is not secret; what it writes is gated by `/auth/onboarding` |
| `pages/students.html` | The directory of published profiles, public by design |
| `pages/courses.html`, `internships`, `jobs`, `providers`, `details`, `search` | The catalogue |

## 2. What the server knows when it serves one of those files

Nothing that identifies the reader. That is the whole problem, and it is worth being precise about
why.

- **There is no cookie.** `backend/` contains no `Set-Cookie`, no cookie parser and no `req.cookies`
  anywhere. Nothing the browser holds is sent with a document request.
- **The session is a bearer token in `localStorage`.** `api.js:22-40` reads it from storage and adds
  it to `fetch` calls. A browser navigation to `/pages/admin.html` is not a fetch, so it carries no
  `Authorization` header. The static handler could read that header if it were there; it never is.
- **The API is already gated.** Measured: `GET /api/v1/admin/stats` is 401 with no token, 403 for a
  student and 200 for an admin. So no account row is served without a session. Only the document is
  open.

**What a gate would have to look up**, in order: a token (from somewhere the request actually
carries), then `app_sessions` by `token_hash` joined to the account for its role and status
(`backend/middleware/auth.js:14-29`), which is one indexed query on a unique key. `admin_scopes` is a
second query in `resolveUser` and a page gate does not need it: the role decides which document is
served, and the console's per-section permissions are already enforced per endpoint.

## 3. Three shapes of the fix, with the trade-offs named

### A. A session cookie, and a gate in front of the static handler (recommended)

The sign-in sets one more thing: an `httpOnly`, `SameSite=Lax`, `Secure`, `Path=/` cookie carrying
the same token the API already returns. Sign-out clears it. The API keeps accepting **only** the
`Bearer` header and never the cookie, so a cross-site request that carries the cookie gains nothing.

Then, before `express.static` (`app.js:291`), a middleware for exactly four paths:

- no session → `302` to `pages/auth.html?redirect=<the page>`;
- a session with the wrong role → `403` and a small server-rendered document that names the account
  type the page is for, names the account the reader holds, and offers the one press to their own
  page. It is the guard's wrong-workspace card, served by the server;
- the right role → `next()`, and the response is marked `Cache-Control: private, no-store` with
  `Vary: Cookie`.

| Trade-off | What it does |
|-----------|--------------|
| The demo | The static build has no server, so nothing changes there. The API-served demo is fine: its administrator is a real server account created by `POST /auth/admin/provision` (`api.js:484`), not the browser-only demo seat |
| A bookmarked deep link | `302` to sign-in with `?redirect=`, and `auth.js:292-335` already enforces which page a role may return to (`admin.html` is in the admin's set), so the return works |
| The 404 page | Untouched: the gate is a list of four paths, and `app.js:302` still serves `404.html` for everything else |
| The static host | **It cannot gate.** GitHub Pages serves files and runs no code. The Pages build stays exactly as public as it is today |
| A new secret to keep straight | The cookie must be set at sign-in, cleared at sign-out and on a revoked session, and never accepted by `/api/*` |

### B. Move the markup behind the API

Delete the four files and serve them from an authenticated route, with a small shell page that
fetches the markup with the existing bearer token and injects it.

| Trade-off | What it does |
|-----------|--------------|
| The requirement | Met completely: a request for the file answers 404, and the markup is only served to a session that asks for it |
| No cookie | Nothing new to keep in sync |
| The cost | The page is blank until JS runs; the four pages stop being plain HTML, which is the property the rest of the site is built on; `ci.yml:30-50` requires `admin.html`, `student.html` and `employer.html` to exist, so that check changes too |
| The static host | The four pages cannot exist there at all, so the demo loses its console and its workspace |

### C. A signed short-lived link (`?t=`)

Rejected. The token would land in history, in server logs and in `Referer` headers, a bookmark would
expire, and the file would still be readable by anyone who is given the link.

**Recommendation: A.** It is the only shape that keeps the pages as plain HTML, keeps the static demo
working, and still refuses the file to a request that is not the reader's.

## 4. What breaks if one side is gated and the other is not

- **Page gated, API not.** The gate hides structure and nothing else: anyone with a token can read
  the data the page would have shown. Today this is hypothetical, because the API is gated. It
  becomes real the moment a new admin route forgets `requireScope`, so the gate is not a substitute
  for the route checks.
- **API gated, page not (today).** The data is safe and the markup is public: the console's eleven
  section names, its table headers, its empty-state sentences and 350,922 bytes of HTML. A person
  who is refused still downloads the page and then sees a card.
- **The two role sets must agree.** The client gate's sets live in the page attributes
  (`student.html:48`, `employer.html:47`, `admin.html:103`), and the server's would live in a
  constant. If they disagree, a person gets a 403 document where the guard used to show a card. The
  navigation brief changes `employer.html` to `employer,admin`; the server's table has to carry the
  same change in the same PR, and a test should compare the constant against the attributes so the
  next role change cannot land in one place only.
- **A gated page and the client guard both running.** That is the target state: the server decides
  whether the document is served, and the guard still decides what the page does when it is served
  (read-only without a server, the card for a cross-role visit the server allowed). Neither replaces
  the other.

## 5. The one hole a naive fix leaves

`express.static` is mounted with `extensions: ['html']` (`app.js:291`), so **`/pages/admin` and
`/pages/admin.html` are the same file** and both answer today. A gate keyed on the URL string
`'/pages/admin.html'` leaves `/pages/admin` downloadable. The same applies to `HEAD` and to a path
with a trailing dot or a query string.

The gate must either be keyed on the path the static handler would resolve (strip the query, append
`.html` when the last segment has no extension) or list both forms for all four pages. This is the
detail that decides whether the fix actually closes the hole, and it is the first thing to test.

## 6. What to measure before and after

Recorded before, on `main` at `90ace46`, lite mode:

| Request | Result |
|---------|--------|
| `GET /pages/admin.html`, no credential | 200, 350,922 bytes |
| `GET /pages/admin.html`, student token | 200, 350,922 bytes |
| `GET /pages/admin.html`, admin token | 200, 350,922 bytes |
| `GET /pages/student.html`, admin token | 200, 174,368 bytes |
| `GET /pages/employer.html`, student token | 200, 147,959 bytes |
| `GET /pages/provider.html`, student token | 200, 14,734 bytes |
| `Cache-Control` on all four | `public, max-age=0` |

After, for each of the four:

1. no credential → `302` to `pages/auth.html?redirect=<page>`, and the body contains none of the
   page's markup;
2. the wrong role → `403`, and the body contains none of the page's markup (grep for a string that
   only the console has, such as its section ids);
3. the right role → `200` and the same byte count as before;
4. `/pages/admin` (no extension) and `HEAD /pages/admin.html` → the same status as the gated form;
5. `Cache-Control` is `private, no-store` and `Vary` includes `Cookie`;
6. a signed-in person who opens a bookmarked page returns to it after signing in;
7. the static build (no server) still serves the four pages, because that is the demo;
8. a `curl` with a valid bearer token and no cookie is refused: the gate reads the cookie only, so
   the two credential paths stay separate.

## 7. What this spec does not decide

- Whether the cookie is set by the existing login response or by a separate call. Either is fine;
  the cookie's name, flags and lifetime are the implementing lane's.
- Whether the 403 document is a static file served with a 403 or generated. It needs the reader's
  role, so it is generated or templated.
- What happens on the static host. Nothing can: the Pages build has no server. If the requirement
  has to hold for the demo, the demo has to be served by the API, or the four pages have to be
  removed from the published build and replaced by option B. That is a decision for the owner, and
  it is the one thing this spec cannot decide for him.
- The console's per-section permissions. They are enforced per endpoint and are not part of this.

## 8. Caveats

- The measurements are from a lite-mode server on a development machine, not from the deployed site.
  The static handler is the same code in both modes, so the status codes and byte counts should hold,
  but the deployed build has not been measured.
- No browser was driven. The claim that a navigation carries no `Authorization` header is from the
  code (`api.js` attaches it to `fetch` only) and from the absence of any cookie in the backend, not
  from a captured request.
- The byte counts include the page's own inline markup only; they are what the server sends, before
  compression.
