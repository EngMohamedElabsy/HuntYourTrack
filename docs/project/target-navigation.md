# The target navigation

Not what the site does today. What it should do, for five audiences, with the surface each
destination appears on and the name it carries.

This is a map of a decision, not an implementation. Whoever owns the shell builds it.

---

## The rules this design is held to

1. **One ordered list per audience.** Not one list per page. Today the dock's contents change
   depending on which page you are on (`dock.js:154-192`: on a role's own page it shows that role's
   marks, elsewhere the public five plus four of the role's), so the same person sees two different
   bars in one session.
2. **Five on a phone, and nothing cut off.** The tile is `min-width: 48px` with a label box of
   64 px at `text-2xs` and an ellipsis (`dock.css:120-167`), and five tiles plus the All control is
   what fits a 375-390 px row (measured today: five tiles end at x=325 at 390). So five is the
   number, and a sixth is never appended.
3. **The sheet carries everything else.** The All control at the right end of the row opens
   "All destinations" (`dock.js:419`), grouped, with pins. Nothing is reachable only from a desktop.
4. **A destination is called the same thing on every surface.** The dock may shorten it; the sheet,
   the page title and the account menu use the full name.
5. **No new page unless this document names it and says what it holds.** It names none.
6. **Two roles at once is two accounts, or one role plus the public site.** The account holds one
   role (`accounts.role` is a single value). Anything else is handled in section 7.

## The surfaces

| Surface | What it is | Where it exists |
|---------|------------|-----------------|
| Top bar | Brand, the site's destinations, search, theme, bell, account chip (`shared-shell.js:111`) | Every page, desktop. On a phone: brand, bell, account only |
| Dock | The row of five, plus the All control. Rendered as the bottom bar on a phone and as the side rail on a workspace page | Every page |
| Sheet | "All destinations": the audience's whole list, grouped, with pins (`dock.js:419`) | Behind All, every page |
| Account menu | Account-level rows: Notifications, My dashboard, Saved, Settings, Sign out (`shared-shell.js:204`) | Behind the account chip |
| In-page section | A part of a role's own page, `data-ws-section`, reached by a dock tile or a `#fragment` | The three workspace pages |

The old hamburger drawer is gone (`mobile-nav.js:1-8`) and does not come back: the sheet is the
drawer.

---

## 1. Visitor, no session

What a person needs before they have an account: what this is, what they can study, what they can
apply to, and what the plan looks like.

| # | Destination | Label | Surface | Opens | Why that name |
|---|-------------|-------|---------|-------|---------------|
| 1 | Home | Home | Dock, top bar | `index.html` | It is the site's front page; nothing clever |
| 2 | Catalogue | Courses | Dock, top bar | `pages/courses.html` | The page's own heading is the catalogue of courses; "Courses" is what a student says |
| 3 | Internships | Internships | Dock, top bar | `pages/internships.html` | The verified board, and the product's own word for it |
| 4 | Jobs | Jobs | Dock, top bar | `pages/jobs.html` | The live board, distinct from internships |
| 5 | Roadmap | Roadmap | Dock, top bar | `pages/roadmap.html` | A visitor can draw a plan without an account (the guest store), and it is the product's differentiator. Not "My roadmap": nothing is theirs yet |
| 6 | Providers | Providers | Sheet, top bar | `pages/providers.html` | A directory of who publishes the courses; reference, not daily |
| 7 | Students | Students | Sheet, top bar | `pages/students.html` | The directory of published profiles. The page's own heading says "Students who published a profile" |
| 8 | Sign in | Sign in | Account chip, sheet | `pages/auth.html` | The chip already carries "Sign in" when signed out |

Phone row: Home, Courses, Internships, Jobs, Roadmap. Sheet: the five, then Providers, Students,
Sign in.

## 2. Student, signed in

What a student needs in the order they need it: what to do next, the plan, the board that gets them
there, what they kept.

| # | Destination | Label | Surface | Opens | Why that name |
|---|-------------|-------|---------|-------|---------------|
| 1 | Overview | Overview | Dock, sheet | `student.html#overview` | The dashboard's top; "Dashboard" is the account menu's word for the whole page |
| 2 | For you | For you | Dock, sheet | `student.html#for-you` | It is the recommendation, and it is written to the reader |
| 3 | Internships | Internships | Dock, sheet | `pages/internships.html` | The product is internship matching; this is the destination it promises |
| 4 | Roadmap | Roadmap | Dock, sheet, top bar | `pages/roadmap.html` | The plan, as a page. See section 6 for why the page wins over the section |
| 5 | Saved | Saved | Dock, sheet | `student.html#saved` | Where a course they chose is kept. "Saved items" in the account menu, "Saved" on the tile |
| 6 | CV & ATS | CV | Sheet | `student.html#cv` | The section holds the upload, the score and the report |
| 7 | Achievements | Certs | Sheet | `student.html#achievements` | The page is "Achievements & Certificates"; the tile has room for one word and "Certs" is the page's own word |
| 8 | Jobs | Jobs | Sheet, top bar | `pages/jobs.html` | A peer of Internships, and a sixth tile is not available |
| 9 | Courses | Courses | Sheet, top bar | `pages/courses.html` | The catalogue, one press away |
| 10 | Providers | Providers | Sheet, top bar | `pages/providers.html` | Reference |
| 11 | Students | Students | Sheet, top bar | `pages/students.html` | The directory |
| 12 | Support | Support | Sheet, account menu | `student.html#support` | The thread list with the platform |
| 13 | Settings | Settings | Sheet, account menu | `student.html#settings` | The account fields and the photo |

Phone row: Overview, For you, Internships, Roadmap, Saved. Sheet: the five, then the four
references, then Support and Settings. Home is not in the dock: the brand mark in the top bar goes
home, and a signed-in student's row is their work.

## 3. Employer, signed in

| # | Destination | Label | Surface | Opens | Why that name |
|---|-------------|-------|---------|-------|---------------|
| 1 | Hiring Overview | Overview | Dock, sheet | `employer.html#overview` | The workspace's top: what needs attention |
| 2 | Manage Postings | Postings | Dock, sheet | `employer.html#postings` | The employer's own postings, not the public board |
| 3 | Applicant Screening | Applicants | Dock, sheet | `employer.html#applicants` | Who applied, and the decision. "Applicants" is the word an employer uses; the section's full name stays in the sheet |
| 4 | Publish Opportunity | Publish | Dock, sheet | `employer.html#post` | The verb. "Post an opportunity" is the sentence above the form |
| 5 | Messages | Messages | Dock, sheet, account menu | `employer.html#messages` | Threads with candidates and the platform |
| 6 | Approvals | Approvals | Sheet | `employer.html#approvals` | The approval state of their own postings, which they check after publishing, not before |
| 7 | Settings | Settings | Sheet, account menu | `employer.html#settings` | The organisation's details |
| 8 | Courses, Internships, Jobs, Providers, Students | as named | Sheet, top bar | their pages | The public site, which an employer reads as anyone does |

Phone row: Overview, Postings, Applicants, Publish, Messages. Jobs leaves the employer's row: it
was their work only in the sense that they hire, and the board they publish to is reached from the
public site.

## 4. Admin, signed in

Decisions first, then the numbers, then the data, then people.

| # | Destination | Label | Surface | Opens | Why that name |
|---|-------------|-------|---------|-------|---------------|
| 1 | Post Approvals | Approvals | Dock, sheet | `admin.html#approvals` | The queue that waits on a person. It sat sixth behind the plumbing once and the model already names it as a lead (`dock-model.js:173-176`) |
| 2 | Reported Courses | Reports | Dock, sheet | `admin.html#reports` | The second queue. "Reported courses" is what the page says; "Reports" is the tile |
| 3 | Dashboard Overview | Overview | Dock, sheet | `admin.html#overview` | The numbers |
| 4 | Catalog & Providers | Catalog | Dock, sheet | `admin.html#catalog` | Where the catalogue and its sources are read, including the connector registry and the health report |
| 5 | People & Access | People | Dock, sheet | `admin.html#people` | Accounts, roles, scopes and the head transfer, in one place |
| 6 | Charts | Charts | Sheet | `admin.html#charts` | The same figures drawn |
| 7 | Data Pipeline | Pipeline | Sheet | `admin.html#pipeline` | The ingestion run, its steps and its guards |
| 8 | Course records | Courses | Sheet | `admin.html#courses` | The list of every course row, read from the shipped files. "Courses" on the tile so it is not confused with the catalogue panel |
| 9 | Support Messages | Messages | Sheet, account menu | `admin.html#messages` | The support threads |
| 10 | Admin Profile & Settings | Settings | Sheet, account menu | `admin.html#settings` | The admin's own account |
| 11 | The public site | as named | Sheet, top bar | their pages | An admin is also a reader |

Phone row: Approvals, Reports, Overview, Catalog, People. Jobs leaves the admin's row for the same
reason it leaves the employer's.

## 5. Provider, signed in

A provider's work is one page. The row is shorter than five, and that is the honest answer: padding
it with the site's destinations would put reference next to work.

| # | Destination | Label | Surface | Opens | Why that name |
|---|-------------|-------|---------|-------|---------------|
| 1 | My page | My page | Dock, sheet, account menu | `pages/provider.html` | It is the provider's own page: their courses and their coverage. "Provider" as a label reads like a directory entry, which is what `pages/providers.html` is |
| 2 | Courses | Courses | Dock, sheet, top bar | `pages/courses.html` | The catalogue their courses appear in |
| 3 | Providers | Providers | Dock, sheet, top bar | `pages/providers.html` | The directory they belong to |
| 4 | Home | Home | Dock, sheet, top bar | `index.html` | The site |
| 5 | Internships, Jobs, Students | as named | Sheet, top bar | their pages | Public pages a provider may read |

Phone row: My page, Courses, Providers, Home, then the All control. Four tiles and All, not five and
a gap.

## 6. Where a thing is a page for one audience and a section for another

Two destinations are both today, and one of them has to win.

| Thing | Today | Target | Why |
|-------|-------|--------|-----|
| Roadmap | A page (`pages/roadmap.html`) in the top bar and the public dock; a section of the student dashboard in the student's dock (`dock-model.js:30` against `:49`) | The page wins. The dashboard keeps a preview of the plan with one button, "Open the full roadmap", and the dock's Roadmap tile always opens the page | Two destinations with one name is the current confusion. The page is the whole canvas; the section is a summary of it. A student who wants the plan should not have to learn which Roadmap they are pressing |
| CV | A page (`pages/cv-match.html`) reached from the dashboard; a section of the dashboard | The section wins. The report page stays what the section opens, and is not a menu destination | The section holds the upload and the score; the report is a result, not a place |
| Profile | A page (`pages/profile.html`), reachable from the dashboard and the students directory | The page wins, as "Profile" in the sheet | It is the public face and the editor for the lists; the account's own fields stay in Settings |

## 7. A person in two roles at once

The account holds one role. Three cases, three answers:

1. **One role plus the public site.** The public destinations are role-independent and always in the
   sheet, and on a desktop in the top bar. A signed-in audience's dock is their work, so the public
   site is one press away rather than in the row.
2. **An admin acting on an employer surface.** Measured: `GET /employer/applicants` answers 200 for
   an admin as well as an employer. That surface is reached from the account menu as one row,
   "Employer workspace", not from a dock tile, and the page it opens keeps the admin's own bar and
   says in one line which workspace is being viewed. The guard's wrong-workspace card already names
   the account's role; an allowed cross-role visit needs the same sentence without the refusal.
3. **Two accounts in one browser.** The dock follows the active session; signing out returns the
   visitor row. The saved-account list on the sign-in page is how a person switches. A provider who
   also studies here holds two accounts, and this design does not merge them.

## 8. Destinations that should go away

| Destination | Why | What replaces it |
|-------------|-----|------------------|
| `pages/explore.html` | A 3 KB page whose only job is to redirect to the catalogue | A redirect in the server (and in the static host's own rules) for old links. Nothing replaces it: Courses is the page |
| `pages/splash.html` | A 6 KB welcome page referenced only from `auth.js`; nothing in the interface leads to it | Nothing. The landing page is the introduction |
| Jobs in the employer's dock | It is the public board, not their work | The sheet and the top bar |
| Jobs in the admin's dock | Same | The sheet and the top bar |
| Students in no dock | It is a directory, and a phone currently cannot reach it | The sheet, for every audience |

## 9. What this changes against today

| Today | Target |
|-------|--------|
| The dock's contents change by page (`dock.js:154-192`) | One ordered list per audience, on every page |
| Top bar: 7 links, icon-only below 1240 px, still drawn on a phone | Top bar carries the site's destinations on a desktop; on a phone it carries brand, bell and account, and the dock is the only row |
| Student dock drops Jobs but keeps Home, Courses, Internships, Roadmap before the student's own sections | The student's own five lead; the public site is in the sheet |
| Employer and admin rows carry Jobs | They do not |
| Provider has no row at all | Four tiles and All |
| Roadmap is a page in one place and a section in another | The page wins everywhere; the section is a preview |
| `mobile-nav.js` holds a sixth list that never draws | Deleted |

## 10. What this document does not decide

- CSS, breakpoints or which module draws the sheet. The only breakpoint it assumes is that a phone
  gets one navigation row plus the account, not two.
- Whether the dock keeps the 18 px peek of the next tile. With an explicit All control the row
  already says it carries more, so the peek is the shell lane's call.
- Whether `pages/explore.html` and `pages/splash.html` are deleted or redirected. Both are listed
  above with what replaces them; the mechanism is the shell's.
- Anything about what a page contains. Every destination named here already exists and is not
  changed by this document. What each destination's dashboard carries, and what moves out of the one
  long page a role has today, is [dashboard-split.md](dashboard-split.md).
