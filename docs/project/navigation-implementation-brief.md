# Implementation brief: the target navigation

For the shell lane. Written so it can be executed without reading the six documents behind it: read
`target-navigation.md` (the design and the reasons) and section 4 of `navigation-audit.md` (what is
wrong today), then work the steps in order.

Line numbers are from `main` at `90ace46`. If a file has moved, the anchor text in each step is what
to search for.

## The one rule everything serves

One ordered row per audience, five tiles on a phone, everything else in the sheet behind All. The
model owns the order; the renderer owns nothing but drawing it.

Nothing in this brief changes a page's contents, an API route, or a table.

---

## Step 1. The model: `frontend/js/dock-model.js`

**What changes**

1. `ROLE_PAGE` (lines 33-37): add `provider: 'pages/provider.html'`. Today it maps student, employer
   and admin only, which is why a signed-in provider gets the public five.
2. `ROLES` (lines 39-125): reorder each role's array to the target order below. Order is what the
   row shows, so this is the whole change for four of the five audiences.

   | Role | Order |
   |------|-------|
   | student | Overview, For you, Saved, My Roadmap, CV & ATS, Achievements, Support Chat, Profile Settings |
   | employer | Hiring Overview, Manage Postings, Applicant Screening, Publish Opportunity, Approvals, Messages, Organization Settings |
   | admin | Post Approvals, Reported Courses, Dashboard Overview, Catalog & Providers, People & Access, Charts, Data Pipeline, Course records, Support Messages, Admin Profile & Settings |
   | provider | (new) My page (`href: 'pages/provider.html'`), Courses (`href: 'pages/courses.html'`), Providers (`href: 'pages/providers.html'`), Home (`href: 'index.html'`) |

3. Add the row itself: `var ROW = { student: [...], employer: [...], admin: [...], provider: [...] }`
   where each entry is `{ site: 'internships' }` or `{ role: 'overview' }`, naming the five tiles in
   order:

   - student: `role overview`, `role for-you`, `site internships`, `role roadmap`, `role saved`
   - employer: `role overview`, `role postings`, `role applicants`, `role post`, `role messages`
   - admin: `role approvals`, `role reports`, `role overview`, `role catalog`, `role people`
   - provider: `role provider`, `role courses`, `role providers`, `role home`

   Export it as `rowFor(role)` beside `items(role)`. A role with no entry gets the public five.
4. `SHORT` (lines 127-171): add the names the new tiles need. "My page" stays "My page"; "Reported
   Courses" → "Reports" (already there); "Post Approvals" → "Approvals" (already); "Applicant
   Screening" → "Applicants" (already); "Hiring Overview" → "Overview" (already).
5. `LEAD` (lines 173-176): empty it, or leave only `admin: ['approvals']`. The order in `ROLES` now
   carries the lead, and `dock.js` applies `LEAD` before it slices, so a stale lead would reorder the
   row behind the model.

**Must not break**

- `items()`, `role()`, `pageOf()`, `signedIn()`, `shortOf()`, `leadFor()` keep their signatures.
  `dock.js` calls all of them.
- The student's `My Roadmap` item keeps **no `href`** for now. Step 9 moves it to the page; doing it
  here would leave the dashboard's roadmap section with no tile and no preview.
- `railHidden` on the student's `jobs` item stays until step 2 removes the item.

**Done when** `HYT_DOCK_MODEL.rowFor('provider')` returns four entries and each role's `items()`
returns the order in the table.

---

## Step 2. The renderer: `frontend/js/dock.js`

**What changes**

1. `defaultsFor(r)` (lines 156-192) becomes: if `r` and the model has a row, resolve each entry
   against the model's own lists and return those items in that order; otherwise return the public
   five. Delete both branches it has today: the page-dependent branch (`onRolePage`) and the
   "public five plus up to four role items, skipping names already taken" heuristic. That heuristic
   is why the same person gets two different rows on two pages.
2. `publicItemsFor(r)` (lines 109-112): return the public list unchanged for every role. The
   student-only Jobs filter is now the row's job (the student's row does not name Jobs), and the
   sheet should list Jobs for a student again.
3. Delete `onRolePage()` (lines 143-151) if nothing else calls it after step 1. Search for
   `onRolePage` first.
4. `allFor()` (line 191) and the sheet (lines 416-460) stay as they are: the sheet is the whole list
   per audience, grouped, with pins. Check that its group order matches the model's array order.
5. `dockItems()` (line 197) and the pin logic stay untouched. Pins are appended after the row, and
   that is intended.

**Must not break**

- The active tile. `is-active` is set from the current section or page; it must still land on the
  right tile when the row is no longer page-dependent.
- The All control (line 441) stays the last control in the row, and the sheet still opens with
  everything.
- The 18 px peek: with an explicit All control the row already says it carries more, so the peek is
  optional. If you keep it, keep it deliberate; if you remove it, say so in the commit.

**Done when** on each of the three workspace pages, at 390 and 1280, the row is the five in the
target order and the sheet lists every destination in the model.

---

## Step 3. The top bar on a phone: `frontend/css/screens.css`

**What changes.** One rule, near the existing one at line 3206 that hides the search form below
1023 px:

```css
@media (max-width: 899px) {
  .hyt-ws-topbar-inner .hyt-ws-nav-links { display: none; }
}
```

Today the seven links are drawn at every width as icons whose labels become tooltips below 1240 px
(`screens.css:3200-3204` and the note above it), and a phone cannot hover, so a phone currently has
two navigation rows and one of them is unlabelled.

**Must not break**

- The brand, the bell and the account chip at 390. They are the whole bar once the links are gone.
- `nav-pending.css:42-52`, which styles a pending link. With the links hidden below 900 px it simply
  does not apply there.
- The bar's height, which the dock and the pages offset against.

**Done when** at 390 the bar shows brand, bell and account, and nothing else; at 900 and above the
seven links are back.

---

## Step 4. The guard: `frontend/js/guard.js` and two page attributes

**What changes**

1. `showWrongWorkspace`'s home map (lines 247-252): add the provider case.
   `role === 'provider'` → `{ href: prefix + 'provider.html', label: 'Open your provider page' }`, and
   the noun map (line 252) gains `'provider' → 'a provider'` for both `held` and `needs`. Today every
   role that is not admin or employer is called "a student" and sent to `student.html`, which is the
   card that tells a provider something false.
2. `frontend/pages/employer.html:47`: `data-allowed-roles="employer,admin"`. The API already answers
   `GET /employer/applicants` 200 for an admin, and the account menu gains the row in step 6; without
   this the row would open a page the guard refuses.
3. `frontend/pages/student.html:48` stays `data-allowed-roles="student"`. An admin on a student page
   still gets the wrong-workspace card. That is the defect fix that is already in main, and it is not
   in scope.

**Must not break**

- The guard's fetch gate (lines 40-80). It holds `/api/v1/` and `/data/*.json` reads on a refused
  page; adding a role to `allowedRoles` must not change what is held.
- `auth.js`'s "pages a role may return to" sets (lines 292-335). They already list `provider.html`
  for the provider and `student.html`/`employer.html` for the admin; this step makes the guard agree
  with them for `employer.html`, and leaves the student page disagreement alone on purpose.

**Done when** a provider who opens `student.html` sees a card naming them a provider with a button to
`provider.html`, and an admin can open `employer.html` and see it, not a card.

---

## Step 5. The provider page: `frontend/pages/provider.html`

**What changes**

1. Move `<script src="../js/api.js"></script>` from line 155 into the head, after
   `local-api.js` (line 45). Move it, do not duplicate it: two copies run the module twice.
2. Add the guard right after it, in the head:
   `<script src="../js/guard.js" data-allowed-roles="provider" data-surface="The provider page"></script>`

**Must not break**

- The page's own no-server behaviour. It currently shows `api-required.notice('Following a
  provider')` (line 50) and then an empty page. With a guard and no `data-static-render`, a no-server
  load shows the guard's gate card instead. **Decide this with a run**: open the page with no API
  (a static file server) and read the card. If the owner prefers the page's own notice, add
  `data-static-render="true"` and the guard will reveal the page and set `HYT_READ_ONLY` instead.
  Record which was chosen in the commit message.
- The page's refusal of another provider's page (`provider.js` compares the session's provider with
  the `?id=` in the URL). The guard runs before that and must not replace it.

**Done when** a provider session opens `provider.html`; a student session on it gets the
wrong-workspace card with the student's own page offered.

---

## Step 6. The account menu: `frontend/js/shared-shell.js` and `topbar-account.js`

**What changes**

1. `shared-shell.js`, the account menu (lines 204-220): when the session role is `admin`, add one row
   after "My dashboard": **Employer workspace** → `navPrefix + 'employer.html'`, with the same pin
   control as the other rows. It is the one surface an admin can act on that is not the console.
2. `topbar-account.js`: when the session role is `admin` and `location.pathname` ends in
   `employer.html`, render one line under the top bar: "You are viewing the employer workspace as an
   administrator." The guard's card says this for a refusal; an allowed visit needs the same sentence
   without the refusal. Nothing else in that file changes.

**Must not break**

- `PORTALS` (line 18) and the provider branch (lines 147-152). A provider's menu must not gain rows
  for pages it cannot open.
- The menu's pin behaviour and the saved-row logic (`shared-shell.js:126-137`), which decides where
  "Saved items" goes per role.

**Done when** an admin sees the row, opening it shows the employer workspace with the line, and the
admin's own dock is still the admin row (the dock follows the account, not the page).

---

## Step 7. The dead list: `frontend/js/mobile-nav.js`

**What changes.** Delete the list (lines 24-33) and the builder (lines 38-76). The file's only
remaining job is `reserveBarSpace()` (lines 78-83), which writes `--hyt-bar-space`.

Then choose one of two endings:

- **Keep the file** as the bar-space shim, with its header comment rewritten to say so. Cheapest:
  one file, no page edits.
- **Delete the file** and remove its `<script>` tag from the 22 pages that carry it
  (`grep -rl mobile-nav.js frontend`), and repoint `frontend/css/style.css:3134` from
  `var(--hyt-bar-space, 57px)` to `var(--hyt-dock-space, 60px)`, which `dock.js:993` already writes.
  Cleaner end state; a wider diff.

**Must not break**

- The bottom padding on any page. `style.css:2549` uses `--hyt-dock-space`; `style.css:3134` uses
  `--hyt-bar-space` with a 57 px fallback. If the file goes and the var goes with it, the last row on
  a phone loses its clearance by the difference between 57 and the dock's real height.
- `mobile-shell.js` and `workspace-dock.js` are different files and are not touched here.

**Done when** `grep -rn "mobile-bottom-nav" frontend` finds no builder, and a phone page's last
control still scrolls clear of the dock.

---

## Step 8. The two pages that go away: `backend/app.js`, `frontend/pages/explore.html`, `frontend/pages/splash.html`

**What changes**

1. In `backend/app.js`, before `express.static` (line 291), add two redirects:

   ```js
   app.get(['/pages/explore.html', '/pages/explore'], (req, res) => res.redirect(301, '/pages/courses.html'));
   app.get(['/pages/splash.html', '/pages/splash'], (req, res) => res.redirect(301, '/'));
   ```

2. Delete the two files.
3. Remove `'explore.html'` and `'splash.html'` from `auth.js`'s two allowlists (lines 292-335). A
   redirect still covers them, but a list that names a file that does not exist is the next reader's
   trap.
4. If the site is also served from GitHub Pages, the redirects have to exist there too (a static host
   has no server). If that is not wanted, keep the two files as redirect stubs instead and say so;
   either answer is acceptable, but the same answer has to hold in both places.
5. `ci.yml:30-50` lists `frontend/pages/explore.html` and `frontend/pages/splash.html` as required
   files, and the "Architecture & Asset Standards" job fails if one is missing. Deleting them fails
   that job unless the list is updated in the same PR. Update it there, not in a follow-up.

**Must not break**

- `express.static`'s own 404 handling and `404.html` for every other mistyped path.
- `auth.js`'s sign-in return: if a person signs in from `explore.html`, the allowlist removal must
  land with the redirect, not before it.

**Done when** `/pages/explore.html` answers 301 to the catalogue and `/pages/splash.html` to `/`, and
no page links either.

---

## Step 9. The dashboard's roadmap section (dashboard lane, not this one)

The target says the roadmap page wins and the dashboard keeps a preview with one button.

- In `dock-model.js`, the student's `My Roadmap` item gains `href: 'pages/roadmap.html'` **only after**
  the preview exists in `student.html#overview`.
- Until then, leave the section and the item as they are. Removing the tile first leaves the
  dashboard's plan with no way in.

This step belongs to the lane that owns `student.html`. It is listed here because the model cannot
finish without it.

---

## Step 10. What to measure, in a browser, before saying it is done

Run at 390 × 844 and 1280 × 800, signed in as each role, plus signed out.

| What | Where | Record |
|------|-------|--------|
| Tile count | phone dock | exactly 5, plus All; no sixth tile visible |
| Labels | phone dock | none ellipsised. `Internships` is the longest at 11 characters and already sits at the edge; if it ellipsises, the tile width or the label size is the thing to fix, not the word |
| Row end | phone dock | the All control's right edge inside the viewport, no horizontal scroll |
| Bar clearance | bottom of each page | the last control scrolls clear of the dock; read `--hyt-dock-space` and compare with the bar's measured height |
| Top bar | 390 | brand, bell, account only; the seven links absent |
| Top bar | 900 and 1280 | seven links present, none wrapped |
| Sheet | every role | every destination in the model is listed, in the model's order, and each one opens |
| Provider | phone, signed in as provider | four tiles plus All, and My page opens `provider.html` |
| Admin on employer | desktop | the account menu row opens `employer.html`, the page renders, and the notice line shows |
| Cross-role card | provider on `student.html` | the card names them a provider and offers `provider.html` |
| Redirects | both paths | 301 to the right target |

The five-tile fit is not something this brief can assert from the code: the tile is `min-width: 48px`
with a 64 px label box (`dock.css:120-167`), and the UI lane measured five tiles ending at x=325 at
390 with the All control at 360. Re-measure it; if five no longer fit at 390, the answer is a shorter
label or a smaller gap, never a sixth tile.

---

## Order and dependencies

1. Steps 1 and 2 land together; the model's new export is useless without the renderer that reads it.
2. Step 3 is independent of 1-2 and can go first if the lane wants a visible win early.
3. Step 4 must land before or with step 6, or the admin's new menu row opens a refused page.
4. Step 5 is independent.
5. Step 7 depends on nothing, but its second ending touches 22 pages; take it alone.
6. Step 8 is independent; its `auth.js` edit must land with the redirects.
7. Step 9 is the dashboard lane's and blocks the last line of step 1's `My Roadmap` change.

One PR or a short stack, but each step's "done when" is checkable on its own.

## What this brief does not decide

- Any page's contents. The only content change it names is the admin notice line and the dashboard
  preview, and the second belongs to another lane.
- Whether the dock keeps the 18 px peek.
- Whether `explore.html` and `splash.html` are deleted with redirects or kept as stubs. Both are
  acceptable; the same answer must hold on the API server and on the static host.
- The sheet's grouping. It follows the model's array order today and should keep doing that.

## Caveats

- No browser was driven for this brief. The tile geometry is read from `dock.css` and from the UI
  lane's 390 measurement; step 10 is where it becomes a fact.
- Step 5's no-server behaviour is a decision, not a fact: the page currently explains itself, and the
  guard would replace that explanation. Read both and choose.
- The line numbers are `main` at `90ace46`. Another lane is inside `catalog-store.js`, `screens.css`
  and `guard.js` today, so take `screens.css` and `guard.js` when that lane is clear.
