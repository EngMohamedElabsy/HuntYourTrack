# Structural problems, ranked by what they cost the person using the product

Nine problems, each with the file that shows it and the cost in the user's terms. The order is the
cost, not the difficulty: the first one is the reason a student on a phone waits, and the last one
is a maintenance tax that has not yet reached a user.

Nothing here is a bug report. Every item is a shape the code has, and every item has a reason it
was built that way.

A note on method: the console findings in item 7 were checked twice. The first pass measured ten
paths as 404 in lite mode and called that a broken console. That was wrong: five of those paths are
called by no page, and the five panels that do call a full-mode path each handle the answer and say
so. What is left is in item 7, and it is much smaller than the first pass claimed.

---

## 1. The front door downloads about 20 MB of data to draw nine cards and a globe

**What.** Measured on the deployed Pages build on 13 December 2026: a cold visit to `/` makes 149
requests, 3.85 MB over the wire and 22.56 MB decoded, and 20.0 MB of that is the JSON under
`frontend/data`. What each file is for:

| File | Decoded | Fetched by | What the landing page does with it |
|------|---------|------------|------------------------------------|
| `courses-catalog.json` | 10.9 MB | `catalog-store.js:675` | draws a row of nine course cards (`index.html:964-968`) |
| `jobs-live.json` | 2.85 MB | `galaxy.js:1428` | a level of the globe |
| `providers.json` | 2.08 MB | `catalog-store.js:2896` | a strip of provider logos |
| `manual-postings.json` | 0.9 MB, twice | `manual-postings.js:27` and `hero-galaxy.js:818` | merges hand-added rows into the course and internship lists |
| `courses-arabic.json` | 0.77 MB | `galaxy.js:1424` | a level of the globe |
| `provider-courses.json` | 0.55 MB | `catalog-store.js:4496` | nothing on this page; it belongs to the provider page and the follow feed |
| `opportunities.json` | 0.40 MB | `opportunities.js:351` | the internships row |
| `provider-logos.json` | 0.34 MB | `logo-kind.js:40` | the logo strip |
| `course-instructors.json` | 0.31 MB | `catalog-store.js` | nothing on this page; it belongs to the detail page |

The catalogue request starts 573 ms after navigation in one origin's dump and 1.07 s in another,
and finishes within 1.5 s; in code it waits for the globe's first paint (`catalog-store.js:689`).
`VERIFIED_CORE_SEED` (`catalog-store.js:352`) is the placeholder before it lands, not a permanent
state.

Two origins measuring this page agreed within five per cent on decoded bytes (22.56 MB here,
23.73 MB there) while their compressed totals did not (3.85 MB and 22.84 MB). That is what
identified the earlier disagreement as a harness that summed response bodies and dropped one when a
read failed, not as a different page.

**Cost.** A student in Egypt on a phone pays 3.85 MB over the wire and 22.56 MB of parsing before
the landing page is finished. The nine cards they came for cost about 350 KB of it; the rest is
files fetched by shared modules for pages they are not on.

**Why it is like this.** The landing page loads 38 modules, and each fetches what its own page
needs: the globe wants jobs and the Arabic catalogue, the logo strip wants every provider, the
catalogue store wants every course. Nothing on the page asks whether the landing page itself needs
it, and the duplicate `manual-postings.json` shows there is no single owner of a data file either.

## 2. The recommendation profile lives in one browser

**What.** `for-you.js:16` keeps the match profile (target role, skills, level, country, remote
preference, the CV's words) in `localStorage` under `hyt.profile.<userId>`. Nothing about it is
uploaded. Meanwhile the account's own facts are on `accounts`, the onboarding answers are on
`student_profiles`, and the published profile is a snapshot in `profile_publications`.

**Cost.** The second thing the product promises, "a course in front of you because of who you
are", does not survive a new device or a cleared browser. A student who signs in on a phone sees an
empty For you until they retype what the account already knows. And because the published profile
is a fourth record, a company can open a profile that says one thing while the engine matched on
another.

**Why it is like this.** Reading a CV in the page and never uploading it is a deliberate privacy
choice (`for-you.js:1-4`). The choice is right; the consequence, that the profile is not an account
fact, was never designed, it accumulated.

## 3. The provider role has no route and no page gate

**What.** Four roles exist. `dock-model.js:33` maps three of them to a page, so a signed-in provider
gets the five public destinations and nothing else. `guard.js:247-252` maps every role that is not
admin or employer to the student dashboard and calls them "a student", so a provider who reaches a
student page is told they are a student and offered a button back to the page that refused them.
`pages/provider.html` has no `data-allowed-roles` at all.

**Cost.** A provider is a partner account with its own page, and on a phone that page has no route
to it. On a desktop it is one row in the account menu. The one card designed to help a person who
landed on the wrong page tells a provider the wrong thing about themselves.

**Why it is like this.** The provider role was added late (`030_provider_accounts.sql`) and the
surfaces that know about roles were each updated separately. Four of the five learned about
provider; the dock and the guard did not.

## 4. Three navigation lists, and they disagree

**What.** The top bar has seven destinations (`shared-shell.js:166-174`), the dock has five
(`dock-model.js:25`), and `mobile-nav.js:24` still holds six with a builder that returns early
whenever the dock exists (`mobile-nav.js:42`). Students is in the top bar and in no dock, so a phone
cannot reach it. Providers was deliberately removed from the dock. "Roadmap" is a page in the top
bar and a section of the dashboard in a student's dock (`dock-model.js:30` against `:49`).

**Cost.** The same person sees a different product on a phone and on a desktop, and one destination
they can reach on a laptop does not exist on a phone. When a destination has to change, it changes
in one of three places.

**Why it is like this.** The dock was written to replace the two older lists, and it replaced them
for drawing without removing them. `mobile-nav.js` says so in its own header comment and still
ships its list.

## 5. Page gating is client-side, so the console's markup is public

**What.** `guard.js` is the first script on three pages and hides the body until it has resolved
`/auth/me`. Measured with no session: `GET /pages/admin.html` returns 200 with 343 KB of console
markup, and every `/data/*.json` mirror file returns 200. The API behind those pages is properly
gated; the HTML is not.

**Cost.** Not a data leak: no account row is served without a token. But the shape of the console,
its section names and its empty tables are public, and a visitor on a slow connection downloads and
parses 84 KB of gzipped console markup before the guard hides it.

**Why it is like this.** The site is static files served by the same process as the API. Serving
one HTML file differently by session is possible in that process (it already does for `/`) and was
never done, because the guard was enough for the pages it protects.

## 6. Search runs in the browser over a catalogue the server can search

**What.** `catalog.api.routes.js` has `GET /api/v1/search` with a MySQL full-text match over title
and description. No page calls it. `pages/search.html:363` filters `store.getAllCourses()` in the
browser. Filters on the catalogue pages do the same.

**Cost.** This is the mechanism behind problem 1: the browser needs every row because it is the
search engine. It also means a paged catalogue silently searches only the part it loaded, which the
pages disclose through `HYT_MIRROR_PARTIAL` but cannot fix.

**Why it is like this.** The static host has no server to search, so the browser had to. The server
route was written later, for the API, and the pages were never moved onto it.

## 7. Lite mode has no answer for five console panels, and three of them still ask first

**What.** Measured as an administrator on a lite server, ten paths answer 404. Five of them are
called by no page at all: `GET /admin/courses` (the Course records section reads the shipped
catalogue files, `admin.html:760`), `GET /admin/providers` (the catalog panel reads `/providers`),
`GET /reports` (only `POST /reports` is used), `GET /moderation/queue` (the console uses
`/admin/reports` and `PATCH /reports/:id`) and `GET /health/schema`.

The other five are called, all of them from the "Catalog & Providers" section, and each already
says what it cannot do:

| Path | In lite mode the panel shows |
|------|------------------------------|
| `/admin/services` | nothing: the block is hidden (`admin-services.js:141-168`) |
| `/health/report` | "This server runs in lite mode, which has no health report to read" (`admin-health-report.js:155-175`) |
| `/admin/connectors` | "This build runs on the shipped dataset... the live table is on the full stack" (`admin.html:2602-2612`) |
| `/admin/sources` | "The source terms are read from the full stack, which this build does not run on." (`admin.html:2528-2535`) |
| `/admin/verifications` | "The last check is read from the full stack..." (`admin.html:2458-2460`) |

**Cost.** Two costs, both small and both real. In the demo, the console's catalog section is four
sentences and one shipped CSV, so the panel that explains where the catalogue comes from is the
emptiest one on the page. And three of those panels still make a request they could know will fail:
the mode is already on `window.HYT_ADMIN_SERVER_MODE` (`admin.html:1309`), and the two modules that
were fixed check it before asking. The three that were not leave a 404 and a `console.warn` in the
log on every console load, which is the exact argument those two fixes were made for.

**Why it is like this.** The console grew data-plumbing panels that only mean something against a
real stack, and each was handled by the person who wrote it: two chose to ask the mode first, three
chose to explain the failure after it. Both are honest; only one of them is quiet.

## 8. A plan stores ids, so the catalogue is part of the student's data

**What.** A roadmap box is an id and a position (`roadmap-graph.js:480`, `state.ids`, `state.pos`).
No title, provider or skill is copied onto the plan. Resolution goes through the catalogue array and
the alias map in `course-ids.js` (`HYT_COURSE_ALIASES`, `hytResolveCourseId`), which exists because a
merge once renumbered rows and a plan drawn before it lost names, links and course lists
(`roadmap-graph.js:487-495`).

**Cost.** A catalogue edit is a plan-editing event. The alias map is the only thing that keeps a
student's boxes readable, and it is a file somebody has to remember to update.

**Why it is like this.** Storing an id is the right call for a catalogue that updates: the plan
follows the course's current title and price instead of freezing an old copy. The price is that the
catalogue is now a dependency of data the student owns.

## 9. Two identity views and a bridge that still answers

**What.** `accounts` is the table; `users` and `app_users` are views over it
(`016_accounts.sql`). The legacy routers are still mounted behind the new API
(`legacy.bridge.js`), and the legacy `users` view maps role to 1/2/3 and leaves provider rows out
(`030_provider_accounts.sql:24-28`).

**Cost.** A provider calling a legacy path is not found at all. Two implementations of register and
login exist, and the migration that merged them says why: an account created on one endpoint could
not sign in on the other. That class of defect is one bridge away from returning.

**Why it is like this.** The merge to `accounts` was done without breaking either caller, which is
the correct order, and the bridge is what is left of the old surface.

---

## What this list is not

- It is not the bug list. The bugs are being fixed page by page by the lanes that own those files,
  and several of them are already merged today.
- It is not a redesign. Every item above can be answered without changing what the product is.
- It is not ordered by effort. Problem 3 is four small edits. Problem 1 is a change of read path.
