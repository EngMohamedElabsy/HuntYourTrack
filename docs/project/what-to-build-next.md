# What to build next

Six items, in order. Each one names what it fixes in the student's terms, the file set, and the lane
that should take it. The first is small enough to start today.

The product is a roadmap and verified opportunity matching for Egyptian university students. That
is the test every item below is held to: does it make a student's plan or a student's match better,
sooner, on the device they actually have.

The lane column is a proposal, made from who already holds the files today (`catalog-store.js`,
`screens.css` and the guard are in other lanes' hands right now). If the owner routes an item
elsewhere, the file set is what matters.

| # | Item | Lane | Files |
|---|------|------|-------|
| 1 | Make the front door ask for what it draws | catalog data lane | `scripts/export/frontend-data.js`, a new `frontend/data/home.json`, `frontend/index.html`, `frontend/js/galaxy.js` |
| 2 | Put the match profile on the account | student dashboard lane, with one migration | `frontend/js/for-you.js`, `database/mysql/student/`, `backend/routes/` (one new pair of routes), `backend/lite/routes.js` |
| 3 | Give the provider its route | UI/shell lane | `frontend/js/dock-model.js`, `frontend/js/guard.js`, `frontend/pages/provider.html` |
| 4 | One navigation list | UI/shell lane, after 3 | `frontend/js/mobile-nav.js`, `frontend/js/dock-model.js` |
| 5 | Three catalog panels ask the mode first | admin/support lane, with the deployment lane | `frontend/pages/admin.html` (three renderers), `docs/reference/run-locally.md` |
| 6 | Move search onto the server, then page the catalogue | catalog data lane, with the catalog page lane | `frontend/pages/search.html`, `frontend/js/catalog-store.js`, `backend/routes/catalog.api.routes.js` |

---

## 1. Make the front door ask for what it draws

**What.** Measured on the deployed build: a cold visit to `/` moves 3.85 MB over the wire and parses
22.56 MB, of which 20.0 MB is JSON. The page draws a globe, nine course cards, nine internship
cards, a strip of provider logos and a totals strip. Everything else is fetched because a shared
module wants it for a page the reader is not on: the whole catalogue for nine cards
(`catalog-store.js:675`), 2.85 MB of jobs and 0.77 MB of Arabic courses for the globe's levels
(`galaxy.js:1424-1428`), 2.08 MB of providers for a logo strip, and `manual-postings.json` twice.

**Build.** One file, `frontend/data/home.json`, written by `scripts/export/frontend-data.js`, with
exactly what the front door draws: nine course rows and nine internship rows in the card shape, the
provider names and logo files the strip uses, the counts, and the globe's pins. `index.html`'s
modules read it. `galaxy.js` takes the job level from `counts.json`, which already carries
`jobsByCountry`, instead of loading `jobs-live.json`. `manual-postings.json` gets one fetch, through
the shared cache the store already has.

**Why first.** It is the largest measured cost on the page that decides whether a student stays, and
it is a read-path change, not a redesign: the catalogue pages keep `catalog-store.js` and the
provider and detail pages keep their own files.

**One file name.** The slice of this that another lane is building lands as the first half of the
same idea, and there must not be two payload files. Use `frontend/data/home.json` for both: the
slice's course rows are the `courses` array in it, and the internship rows, the provider logo
entries, the counts and the globe pins join them. If the slice ships first under another name, it is
renamed into this one rather than a second file added.

**Done when.** A cold visit to `/` requests none of `courses-catalog.json`, `jobs-live.json`,
`courses-arabic.json` or `provider-courses.json`, and the transferred bytes drop by roughly 3 MB
with the same rows, the same globe and the same logo strip on screen.

## 2. Put the match profile on the account

**What.** `for-you.js` keeps target role, skills, level, country and the CV's words in
`localStorage['hyt.profile.<userId>']`. Nothing uploads it, so For you is a feature of one browser.

**Build.** Add the match profile to `student_profiles` (one JSON column beside
`detected_skills_json`) with `GET` and `PUT /profile/match` on the account, scoped by the token.
`for-you.js` reads the server first, falls back to the local copy, and uploads the local copy once
when the account has none. The CV stays analysed in the page; only the words it found are stored,
which is what the section already computes.

**Why second.** "A course in front of you because of who you are" is half the product, and today it
is true only on the device where the student typed it. A student who signs in on a phone gets an
empty section while their account, onboarding answers and published profile are all already there.

**Done when.** Signing in on a second device shows the same For you list, with the same reasons on
the cards, without retyping anything.

## 3. Give the provider its route

**What.** A provider is a fourth role with its own page, and two of the five files that know about
roles do not know it: `dock-model.js:33` has no provider entry, and `guard.js:247-252` calls a
provider "a student" and points it at the student dashboard.

**Build.** Add provider to `ROLE_PAGE` in the dock model with `pages/provider.html`; add the
provider case to the guard's home map and to its role nouns; put
`data-allowed-roles="provider"` on `pages/provider.html`. Four edits in three files.

**Why third.** It is the smallest of these by far, and it fixes a card that tells a partner account
something false about itself, plus a phone with no route to the page that account exists to use.

**Done when.** A provider signing in on a phone has a dock tile to their own page, and any page they
are not allowed shows a card naming them a provider with a button to `provider.html`.

## 4. One navigation list

**What.** Three lists answer "what are the destinations": the top bar (seven), the dock (five), and
`mobile-nav.js` (six, dead since the dock landed). Students is unreachable on a phone.

**Build.** Delete the list and the builder in `mobile-nav.js`, or reduce the file to the phone bar's
frame and let `dock-model.js` supply the entries. Then decide, once, whether Students belongs in the
public dock. The Providers exclusion is already argued in the model's own comment and can stand.

**Why fourth.** It is a maintenance tax with one user-visible symptom (Students on a phone), and
every later navigation change pays it. It sits after 3 because both edit the dock model.

**Done when.** One file decides a destination, and the phone and the desktop offer the same set.

## 5. Three catalog panels ask the mode first

**What.** In lite mode, `/admin/connectors`, `/admin/sources` and `/admin/verifications` are called
on every console load and answer 404; each panel then explains that it needs the full stack
(`admin.html:2425`, `:2375`, `:2555`). The console already knows the mode at `admin.html:1309`, and
`admin-services.js:146` and `admin-health-report.js:160` already check it before asking.

**Build.** Check `window.HYT_ADMIN_SERVER_MODE` before those three reads, the way the other two do,
and render the same sentence without the failed request. Then write the list down: one table of
which paths exist only in full mode, in `docs/reference/run-locally.md` or as a test, so the next person does
not have to measure it again.

**Why fifth.** The console is not broken in lite mode and this is not a demo emergency: every panel
says what it cannot do. What is wrong is a 404 and a warning in the log on every load, which teaches
the next reader to ignore the log. Cheap, and it stops a wrong story about the console spreading.

**Done when.** A lite console load makes no request it knows will fail, and the full-mode-only paths
are written down in one place.

## 6. Move search onto the server, then page the catalogue

**What.** `GET /api/v1/search` exists with a MySQL full-text match and no page calls it. Search and
filters run in the browser over the loaded array, which is why the catalogue has to be whole.

**Build.** Point `pages/search.html` at `/api/v1/search` with paging, render the answer, and keep
the local filter as the no-server fallback. Once search no longer needs every row, the catalogue
pages can page too, and problem 1 stops applying to them as well.

**Why last of these.** It is the largest change, it depends on the API being present, and it is
only worth doing after 1 has taken the landing page off the critical path.

**Done when.** A search on the deployed site answers from the API when one is configured, and a
student can find a course that is not in the first page of the catalogue.

---

## Not now

- **A fifth role.** There is no product reason for one, and every role costs five files.
- **Rebuilding the dock.** The model is sound; it is the two older lists that are the problem.
- **Restyling the console.** It works; it needs to be quiet about what it cannot do.
- **Storing course content on the plan.** Copying a title onto a box would fix id churn by freezing
  old data. The alias map is the better trade until a plan is shared between people.
