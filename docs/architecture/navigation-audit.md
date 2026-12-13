# Navigation and menu audit

Every destination that exists, who can reach it, from where, and whether its name says what the
page does. Both roles, desktop and phone.

The site has three navigation surfaces, and they are three different lists:

1. **The top bar** (`shared-shell.js:111` `renderTopbar`), drawn on every page: seven links, a
   search box, a theme switch, a notification bell and the account chip.
2. **The account menu** (`shared-shell.js:204-220`), behind that chip: Notifications, My dashboard,
   Saved items, Settings, Sign out.
3. **The dock** (`dock-model.js`), which draws the phone bar and the workspace rail: five public
   destinations, plus one list per role once a session is known.

There is also a fourth list that no longer draws anything: `mobile-nav.js:24` still holds six
destinations and a builder for a bottom bar, and `mobile-nav.js:42` returns early whenever the dock
exists. It is dead code that still reads like a navigation decision.

---

## 1. The top bar

| # | Label | Goes to | Notes |
|---|-------|---------|-------|
| 1 | Home | `index.html` | |
| 2 | Courses | `pages/courses.html` | |
| 3 | Internships | `pages/internships.html` | |
| 4 | Jobs | `pages/jobs.html` | |
| 5 | Roadmap | `pages/roadmap.html` | On a student workspace page, the dock's "Roadmap" is a *section* of that page, not this |
| 6 | Providers | `pages/providers.html` | Deliberately not in the dock (`dock-model.js:20-23`) |
| 7 | Students | `pages/students.html` | The directory of published profiles. In no dock, so phone-only users cannot reach it |

Search box: submits to `pages/search.html`. That page is in no menu anywhere; the box is its only
entry.

Account chip, signed out: a link to `pages/auth.html`. Signed in: the menu above. On the public
pages the chip is a link to the portal, and the menu's section rows (`#overview`, `#settings`) do
not exist there, which is why `renderTopbar` takes a `public` flag at all.

## 2. The dock

Five public destinations, in this order: Home, Courses, Internships, Jobs, Roadmap.
`dock-model.js:25`. Providers was removed on purpose; Students was never added.

Per role, once a session is known:

| Role | Destinations | Of which are page links | Sections of its own page |
|------|--------------|-------------------------|--------------------------|
| student | Overview, For you, Saved, Jobs, My Roadmap, CV & ATS, Achievements, Support Chat, Profile Settings | Jobs (`pages/jobs.html`) | the other eight |
| employer | Hiring Overview, Manage Postings, Jobs, Publish Opportunity, Applicant Screening, Approvals, Messages, Organization Settings | Jobs | the other seven |
| admin | Dashboard Overview, Charts, Data Pipeline, Catalog & Providers, Course records, Jobs, Post Approvals, Reported Courses, People & Access, Support Messages, Admin Profile & Settings | Jobs | the other ten |
| provider | **none** | | |

The provider row is empty because `dock-model.js:33` (`ROLE_PAGE`) maps student, employer and admin
and stops there. A signed-in provider therefore sees the five public destinations and no way to
their own page. That page is reachable from the account menu (`topbar-account.js:18` has a provider
portal) and by typing the address; nothing on a phone reaches it.

Short names: the tile is 54 px wide, so `dock-model.js:127` shortens labels. "Achievements" becomes
"Certs", "People & Access" becomes "People", "Admin Profile & Settings" becomes "Settings", "My
Roadmap" becomes "Roadmap". The sheet shows the full name.

## 3. Every page, and how you get there

| Page | Top bar | Dock (phone/rail) | Account menu | Other route in | Verdict |
|------|---------|-------------------|--------------|----------------|---------|
| `index.html` | Home | Home | My dashboard (if signed in) | logo on every page | fine |
| `pages/courses.html` | Courses | Courses | Saved items, for employer/admin | every card's "browse more", filters | fine |
| `pages/internships.html` | Internships | Internships | | home rows | fine |
| `pages/jobs.html` | Jobs | Jobs | | student/employer docks, home rows | fine |
| `pages/roadmap.html` | Roadmap | public Roadmap; a student's dock item opens the *section* | | onboarding, dashboard | **two destinations, one name** |
| `pages/providers.html` | Providers | no | | course cards, details | desktop-only |
| `pages/students.html` | Students | **no** | | profile page link | **desktop-only** |
| `pages/details.html` | no | no | | every card | fine, it is a detail view |
| `pages/search.html` | search box | no | no | 404 page | **no menu entry** |
| `pages/profile.html` | no | no | no | "view public profile" on the dashboard, the students directory | reachable but unlisted |
| `pages/cv-match.html` | no | no | yes (student) | dashboard CV section | desktop/menu only |
| `pages/student.html` | no | Overview etc. | My dashboard | sign-in landing, account chip | fine |
| `pages/employer.html` | no | employer items | My dashboard | sign-in landing | fine |
| `pages/admin.html` | no | admin items | My dashboard | sign-in landing | fine |
| `pages/provider.html` | no | **no** | yes (provider) | sign-in landing | **no phone route** |
| `pages/onboarding.html` | no | no | no | after registering, from the dashboard, from splash | fine, it is a step |
| `pages/auth.html` | account chip (signed out) | no | Sign out (returns here) | every guard bounce | fine |
| `pages/reset.html` | no | no | no | the emailed link only | fine by design, invisible by accident |
| `pages/splash.html` | no | no | no | `auth.js` only | orphan |
| `pages/explore.html` | no | no | no | `auth.js` only | redirect stub to `courses.html` |
| `404.html` | no | no | no | a mistyped address | fine |

`pages/explore.html` is a 3 KB page whose only job is to redirect to `courses.html`; it exists so an
old link keeps working. `pages/splash.html` is a 6 KB welcome page referenced from `auth.js` and
nowhere else; nothing in the interface leads to it.

## 4. Findings

**N1. Three lists, one question, and they disagree.** The top bar has seven destinations, the dock
has five, and `mobile-nav.js` still carries six. A destination being "in the navigation" depends on
which file you read. Evidence: `shared-shell.js:166-174`, `dock-model.js:25`, `mobile-nav.js:24`.

**N2. Students is desktop-only.** The directory of published profiles is in the top bar and in no
dock, so on a phone there is no path to it. Evidence: `shared-shell.js:173`; the only file outside
itself that references `students.html` is `shared-shell.js`.

**N3. The provider has no phone route to its own page.** `dock-model.js:33` has no provider entry,
so the dock falls back to the public five. The account menu knows the provider (`topbar-account.js:18`),
so the page is reachable on a desktop and invisible on a phone.

**N4. "Roadmap" means two different things.** For a signed-in student the dock's Roadmap opens the
roadmap *section* of the dashboard; the top bar's Roadmap opens `pages/roadmap.html`. Both surfaces
mount the same canvas module, so the content is the same, but one is a section and one is a page
and the label is identical. Evidence: `dock-model.js:49` (no `href` on the student item) against
`dock-model.js:30` (the public item with `href: 'pages/roadmap.html'`).

**N5. Search results are reachable only through the search box.** No menu carries Search, and the
page is otherwise linked from the 404 page. On a narrow screen, where the search box competes with
seven links and the account cluster for width, that is the only door.

**N6. Two role names for the same thing.** A student has "Support Chat" and an admin has "Support
Messages" for the same thread list; a student's "Profile Settings" and an admin's "Admin Profile &
Settings" are both shortened to "Settings" in the dock. Not wrong, but three names for two ideas.

**N7. The account menu's Saved items row points at the catalogue for employer and admin.** That is
deliberate (`shared-shell.js:133-136`): a role with no saved section gets the place where saving
happens. Worth stating because the label still says "Saved items".

**N8. Page weight is part of navigation.** What a destination costs to open:

| Page | Raw | Gzipped |
|------|-----|---------|
| `pages/admin.html` | 342.7 KB | 84.1 KB |
| `pages/student.html` | 170.3 KB | 44.2 KB |
| `index.html` | 166.8 KB | 36.1 KB |
| `pages/details.html` | 101.5 KB | 27.2 KB |
| `pages/courses.html` | 73.4 KB | 19.3 KB |
| `pages/search.html` | 44.9 KB | 11.8 KB |
| `pages/employer.html` | 144.5 KB | 37.4 KB |
| every other page | under 45 KB | under 12 KB |

plus, on any page that shows a course, the 1.62 MB gzipped catalogue. The admin console is one
document with eleven sections; the phone dock hides three of them behind a sheet because a row at
375 px holds five tiles (`dock-model.js:173-176`).

**N9. Nothing on the site is a dead link.** Measured on the running server: 21 pages, 706 asset
references, zero 404s. The problems above are about what a menu offers, not about broken hrefs.
