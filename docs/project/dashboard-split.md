# The dashboard split: the shape, and the page list

A document, not a build. It says what each dashboard is for, what it carries at the top, and what
moves into it from the one long page a role has today. Nothing here is markup, CSS or a route: every
dashboard named below is a section that already exists on the role's own page, reached by the
fragment it already has.

Written 24 December 2026 against `main` at `73bd617`, by reading `frontend/pages/{student,employer,
admin,provider}.html`, `frontend/js/{dock-model,admin-groups,admin-pipeline,admin-accounts,
student-frame,for-you}.js` and `frontend/js/admin-perms.js`. Where this document and the code
disagree, the code wins.

Read it with three documents it does not repeat:

- [target-navigation.md](target-navigation.md), which decides the destinations, their names, which
  surface each appears on, and that no page is added unless it is named there. This document is the
  companion it leaves out: target-navigation says outright that it decides nothing about what a page
  contains. This one decides only that.
- [weight-and-speed.md](weight-and-speed.md), the page-weight work in flight.
- [control-sweep-harness.md](control-sweep-harness.md), the control and palette sweep in flight.

## 0. The instruction this answers

On 22 December 2026 the owner said the dashboard does not have to be one page. It can be several
dashboards behind buttons, whichever split is better, and he wants to see the shape and the page list
before anything large is built, because the split decides every later change. The instruction is
recorded at 14:09 EET in the chat log, in the same exchange where he asked for everything still open
to be sent back to him in one voice note.

Two things already landed and this document is held to them:

1. **One destination list.** `frontend/js/dock-model.js` is the only list of dock destinations on the
   site. A dashboard is not a new entry in it: it is what an existing entry opens.
2. **The dock's own limits.** Five tiles on a phone and everything else in the sheet
   (target-navigation.md, rules 2 and 3). So "several dashboards behind buttons" cannot mean several
   more buttons. The buttons are the ones the dock already draws.

## 1. The finding, in one table

Nineteen content blocks sit on the three role overviews. Eleven of them are another destination's
block or a second copy of one. That is the whole argument for the split, and it is counted from the
markup rather than estimated: the blocks are the sections' direct children in the HTML plus the cards
their own scripts insert. Read the last column if you read nothing else.

| Role | Block on the overview | Which destination owns it | Moves? |
| --- | --- | --- | --- |
| Student | Four figures: Saved, Roadmaps, CV overlap, Badges | one each, `#saved`, `#roadmap`, `#cv`, `#achievements` | Stays: the only place four destinations are comparable, and every figure is already a link |
| Student | CV progress panel with the stage strip and "Start here" | `#cv` | Moves |
| Student | "Your roadmaps" card | `#roadmap` | Moves |
| Student | "What you saved" card | `#saved` | Moves |
| Student | "Applications" card | `#saved`, which is itself a misfiling (3.3) | Moves |
| Student | "Badges" plaques | `#achievements` | Moves |
| Student | "For Your Track" recommendations, scored by `HYT_FOR_YOU.scoreRecord` | `#for-you`, whose three tabs score from the same matcher | Moves |
| Student | "Following" rail, `aria-label="What needs you"` | nothing owns it today | Stays |
| Employer | Four KPI cards: live postings, applications, to review, postings in review | this page's own | Stays |
| Employer | Chart grid drawn from this seat's own postings | this page's own | Stays |
| Employer | "Platform board" table of shipped rows | `#postings` | Moves |
| Employer | "Applications to your postings" | `#applicants` | Moves |
| Employer | "Recent Employer Activity" | this page's own | Stays |
| Employer | "Approval status" card | `#approvals` | Moves, leaving one status line behind (4.3) |
| Admin | Eight figures, each label naming its own source | this page's own | Stays |
| Admin | Seven-card chart board | `#charts`, which draws the other eight from the same builder | Moves, if the owner wants one board |
| Admin | "Needs your attention", four rows | this page's own: the only cross-destination queue, one row per destination and each row filtered by its own permission | Stays |
| Admin | "Accounts by role" | `#people`, whose role pills answer the same question from a different read | Moves, after picking one read |
| Admin | "Recent admin activity" | this page's own | Stays |
| **Total** | **19 blocks** | | **11 move, 8 stay** |

Three things the table cannot hold in a cell:

- The student figures row stays on purpose. It is the shape's one exception, and it is why the overview
  is still worth opening: four destinations' figures side by side, each a link to where it came from.
- The employer's approval card leaves one line behind, because an employer checks that status straight
  after publishing (4.3).
- "Needs your attention" is not a preview of two queues. Its four rows route to `#approvals`, to
  `#catalog` twice and to `#reports`, and each row is filtered by its own permission, so a sub-admin
  sees only the rows they can act on.

So the split is not an invention of new dashboards. It is two moves: give each destination the
summary it currently lacks, and take out of the overview the blocks that were never its own, leaving
the overview with the things that are only true across destinations (what needs a person today, what
changed since they last looked, and the totals no single destination can state).

## 2. The two shapes considered, and why this one

**Shape A: one dashboard per destination.** Every dock destination opens with a summary of its own
thing, then the list or form it already has.

**Shape B: three dashboards per role.** Today / Work / Account, with the destinations becoming panels
inside them, and the buttons switching panels instead of sections.

**Shape B loses on four counts.** It needs a taxonomy the dock does not have, so every destination
would have to be filed into one of three words that no page currently uses. It puts two unrelated
lists behind one dashboard (Saved and CV in one "Work" panel), which is the defect the sections were
created to end. It breaks the rule that a destination is called the same thing on every surface,
because the third level of naming has nowhere to be printed. And it cannot carry a source line: one
dashboard over two reads has to write one sentence for two files, which is exactly how a sourced
figure becomes an unsourced one.

**Shape A is chosen, held by one rule and one exception.**

The rule: a destination gets a dashboard when it owns a queue (something waits on a person) or a set
of figures it can measure for itself. A destination that is one form or one thread list keeps a plain
page with a single line of summary at the top. That keeps the count honest: on the student side it is
five dashboards out of eight destinations, not eight.

The exception: the role's lead destination (`#overview` on all three workspace pages) keeps the only
cross-cutting dashboard, because it is the only place where figures from different destinations are
seen side by side, and every one of its figures already links to the destination it came from
(`student-frame.js` `figureCard`, which draws each figure as `<a href="#saved">` and so on).

Shape A costs little because the machinery is already there. Every destination has a fragment route
(`workspace-dock.js` `selectSection`, which pushes `#id` and answers `hashchange`). Student and
employer sections already open with a count strip (`dash-charts.js` `strip()`, drawn into
`#student-strip-*` and `#emp-strip-*`, with `#emp-strip-postings-src` naming the read). The admin
console already has a figures card per page, measured from the page's own table (`admin-groups.js`
`PAGES` and `measure()`), with its source and the day the file was written printed in the page bar.

## 3. Student

Page: `frontend/pages/student.html`. Eight sections, all in the dock.

### 3.1 The dock as it exists today

From `dock-model.js` `ROLES.student`, in order. The fourth column is the name the tile prints where
`SHORT` shortens it.

| # | id | Label | Tile | Group | Opens |
| --- | --- | --- | --- | --- | --- |
| 1 | `overview` | Overview | Overview | (none, leads) | `student.html#overview` |
| 2 | `for-you` | My Track | My Track | Discover | `student.html#for-you` |
| 3 | `saved` | Saved | Saved | Discover | `student.html#saved` |
| 4 | `roadmap` | My Roadmap | My Roadmap | Progress | `student.html#roadmap` |
| 5 | `cv` | CV & ATS | CV | Progress | `student.html#cv` |
| 6 | `achievements` | Achievements | Certs | Progress | `student.html#achievements` |
| 7 | `support` | Support Chat | Support | Account | `student.html#support` |
| 8 | `settings` | Profile Settings | Settings | Account | `student.html#settings` |

`#roadmap` mounts the same surface as `pages/roadmap.html` (`roadmap-surface.js` builds both), which
is the one destination that exists twice. target-navigation.md section 6 decides the page wins and the
section becomes a preview. That decision belongs to that document; this one only notes that whatever
lands there changes what `#roadmap`'s dashboard is allowed to say.

### 3.2 What each dashboard is for

| Destination | What its dashboard is for, in one sentence | The summary at the top | What moves in from the long page |
| --- | --- | --- | --- |
| `overview` | The one page that answers "where am I and what is next", across every destination. | The four figures it already draws (Saved, Roadmaps, CV overlap, Badges), each still a link to its destination. One panel: the next unfinished stage, which `student-frame.js` already computes and labels "Start here" or "Next". One line of what changed since the last visit, which nothing holds today. | Nothing moves in. Six blocks move **out** (see 3.3). |
| `for-you` | The recommendation surface: three tabs, courses, internships, jobs, scored against the student's own profile. | The profile the tabs are scored from: target role, skills count, country, and the day the catalogue was read (`counts.json` `generated`). Plus the count in each of the three tabs. | The overview's "For Your Track" panel. The tabs are the full surface; the panel is three cards of the same matcher, and two presentations of one score is how the page grew a fourth place to look for recommendations. |
| `saved` | Everything the student kept, and everything they applied to. | Saved total with the split by kind, and applications by status (the two cards that are currently lifted out of the hidden chart grid into the overview's left column). | "What you saved" and "Applications" come back from the overview. See 4.3 on the misfiling. |
| `roadmap` | The plan: the saved roadmaps, their layers and steps, and how far in the student is. | Roadmap count, steps done, next step, and the track's name. The section's own strip (`#student-strip-roadmap`) carries most of this; the dashboard names the next step so the overview's panel can stop doing it. | "Your roadmaps" card from the overview. |
| `cv` | The CV: upload, the ATS score, what the score was based on, and the proof that closes a course step. | The score, the basis the score was computed from (`#cv-ats-basis` already prints it), and the file currently chosen. | The CV progress panel (`#sf-cv-panel`), which is a dashboard of its own sitting on the overview. |
| `achievements` | What the student earned and the files that prove it. | Earned out of total badges, plus the count in each of the three tabs (track, providers, files). | The "Badges" plaques card. |
| `support` | The student's threads with the platform. | One line, not a figure: unanswered threads, and the last reply's date. | Nothing moves in. A thread list is not a dashboard. |
| `settings` | The account: profile, public profile, sign-in, appearance. | One line: signed in as which address, on how many devices. | Nothing. A form is not a dashboard. |

### 3.3 What the split costs on the student side

- **The four figures are drawn twice.** The overview keeps the row because it is the only place the
  four are comparable. Each destination then repeats its own figure with the basis line the overview's
  copy does not carry. The rule that keeps this honest: the overview's copy never acquires a source of
  its own, it stays a link; the destination's copy is the one that says what it counted.
- **The recommendations panel disappears from the overview.** That is a real loss of one click for a
  student who never opens My Track. The cheap mitigation is the "next step" panel, which is a stronger
  answer to "what is next" than three cards of a score.
- **Applications are filed under Saved.** `#student-applications-list` sits inside the saved section
  (`student.html:836`), which is why the overview's applications card ended up next to "what you
  saved". The split makes this visible; it does not fix it. Cheapest honest fix: the Saved dashboard
  is titled "Saved and applied" and its figures say so. Creating a ninth destination for applications
  would need target-navigation.md to name it first.
- **The hidden chart board.** `#student-charts` is `display:none` and is used as a staging host: two of
  its cards are moved into the overview column (`student-frame.js` `overviewColumnCards`). A student
  therefore has no visible chart board at all. If one dashboard is to carry charts, it is `roadmap`
  (steps done over time) or `overview`, and the other cards stay where they are. Do not switch the
  grid on as it stands: its cards were already pruned to the student's own facts, and the rest are
  the platform's.

## 4. Employer

Page: `frontend/pages/employer.html`. Eight sections, all in the dock.

### 4.1 The dock as it exists today

From `dock-model.js` `ROLES.employer`.

| # | id | Label | Tile | Group | Opens |
| --- | --- | --- | --- | --- | --- |
| 1 | `overview` | Hiring Overview | Overview | (none, leads) | `employer.html#overview` |
| 2 | `postings` | Manage Postings | Postings | Hiring | `employer.html#postings` |
| 3 | `post` | Publish Opportunity | Publish | Hiring | `employer.html#post` |
| 4 | `applicants` | Applicant Screening | Applicants | Candidates | `employer.html#applicants` |
| 5 | `approvals` | Approvals | Approvals | Candidates | `employer.html#approvals` |
| 6 | `messages` | Messages | Messages | Account | `employer.html#messages` |
| 7 | `team` | Team | Team | Account | `employer.html#team` |
| 8 | `settings` | Organization Settings | Settings | Account | `employer.html#settings` |

### 4.2 What each dashboard is for

| Destination | What its dashboard is for, in one sentence | The summary at the top | What moves in from the long page |
| --- | --- | --- | --- |
| `overview` | What this seat has published, what came back, and whether anything is waiting on an admin. | The four KPI cards it already draws (live postings, applications, to review, postings in review) with `#emp-kpi-source` still naming which read answered them and when. | "Recent Employer Activity" stays. Everything else moves out. |
| `postings` | The seat's own postings, by kind, with the preview of what a reader sees. | The existing strip (`#emp-strip-postings`, with `#emp-strip-postings-src` naming the read): the states this seat actually has, drawn from live, awaiting review, stopped, expired and revoked, and no cell for a state nobody is in. | The "Platform board" table. It is shipped rows, not this seat's postings, and it is on the overview only because a static build has no server to read the seat's own board from. On Postings it is at least about postings, and the note under it (`#emp-board-note`) can say which board it is reading. |
| `post` | Publishing one opportunity, with the cover image and the preview before it goes. | One line, not figures: what is required and what is still empty. | Nothing. A form is not a dashboard. |
| `applicants` | Who applied, to which posting, and the decision. | The existing strip (`#emp-strip-applicants`): applications to your postings, waiting on you, decided, withdrawn, counted from the record the table is drawn from. `#emp-applicants-filter-note` already says when the strip and the filtered table disagree. | "Applications to your postings" (`#emp-pending-applicants-summary`). |
| `approvals` | The approval state of the seat's own postings, and the history of decisions. | The existing strip (`#emp-strip-approvals`): decisions recorded, counted from the record the history is drawn from rather than from the nodes under it. | The overview's "Approval status" card body, with one thing left behind: see 4.3. |
| `messages` | Threads with candidates and with the platform. | One line: unread threads. | Nothing. |
| `team` | Who else works on this account and what each may do. | The existing strip (`#emp-strip-team`): people, open invitations, postings, waiting on you, with `#emp-team-why` saying when the database was read for them. | Nothing. It is already a dashboard by this document's rule. |
| `settings` | The organisation, the sign-in, the appearance. | One line: the organisation's name and the address that signs in. | Nothing. |

### 4.3 What the split costs on the employer side

- **"Approval status" is a status line, not a log.** If the card moves wholesale to `#approvals`, the
  overview loses the one thing an employer checks straight after publishing. Recommendation: the
  overview keeps a single line ("2 postings waiting on an admin, the oldest 3 days"), `#approvals`
  keeps the history, and both read the same approval rows so the two cannot count differently. This is
  the one place on the employer side where a block is deliberately drawn twice, and it is drawn twice
  on purpose.
- **The platform board moves to a page the employer may not want.** It is the public board. On a
  served build the employer's own postings fill the page and the shipped board is irrelevant; on a
  static build it is the only table there is. Keeping it on `#postings` behind the note that says
  which board it is beats deleting it, because a demo on the static host has nothing else to show.
- **One count, two surfaces.** The KPI row on the overview counts applications and "to review"; the
  applicants dashboard counts them again with a status split. They must come from one read
  (`emp-strip-applicants` and the KPI row already do), or the page will show a filter's number beside
  an unfiltered one, which `#emp-applicants-filter-note` exists to prevent.

## 5. Admin

Page: `frontend/pages/admin.html`. Twelve sections plus a `__denied` card.

### 5.1 The dock as it exists today, and the groups that disagree with it

From `dock-model.js` `ROLES.admin`, in order:

| # | id | Label | Tile | Dock group | Opens |
| --- | --- | --- | --- | --- | --- |
| 1 | `overview` | Dashboard Overview | Overview | (none, leads) | `admin.html#overview` |
| 2 | `charts` | Charts | Charts | Platform | `admin.html#charts` |
| 3 | `health` | System Health | Health | Platform | `admin.html#health` |
| 4 | `pipeline` | Data Pipeline | Pipeline | Pipeline | `admin.html#pipeline` |
| 5 | `catalog` | Catalog & Providers | Catalog | Content | `admin.html#catalog` |
| 6 | `reports` | Reported Courses | Reports | Content | `admin.html#reports` |
| 7 | `people` | People & Access | People | People | `admin.html#people` |
| 8 | `approvals` | Post Approvals | Approvals | People | `admin.html#approvals` |
| 9 | `messages` | Support Messages | Support | Support | `admin.html#messages` |
| 10 | `settings` | Admin Profile & Settings | Settings | Account | `admin.html#settings` |

Three things the dock and the group bars do not agree on, all of which matter to a split:

- **Order.** The dock files Content before People; `admin-groups.js` `GROUPS` files People before
  Content. A reader who learns one order is told something else by the other.
- **`health` is a dock destination with no group and no figures card.** It is in the dock under
  Platform, and `GROUPS` has no `health` page, so it draws no group bar and `PAGES` gives it no card.
  That is consistent (the section draws its own tiles from `GET /health/report`), but it means the
  dock's Platform group and the Platform bar list different pages.
- **`test` and `postings` are sections with no dock tile.** `test` is reachable from the Pipeline
  group's bar, which is the pattern target-navigation's "no new page" rule wants. `postings` is
  reachable from nothing: there is no dock tile, no group page, and no button anywhere in
  `admin.html` that selects it. The only route is typing `#postings`. That is the board with the CSV
  export and the full-screen mode this document must preserve, and today nobody can get to it.

### 5.2 What each dashboard is for

| Destination | What its dashboard is for, in one sentence | The summary at the top | What moves in from the long page |
| --- | --- | --- | --- |
| `overview` | What the platform holds, what needs a person today, and what changed. | The eight figures it already draws, each label still naming its own source ("in the database" or "in the export"), plus the attention card and the activity log. | Nothing moves in. Two blocks move out: the seven-card chart board (to `#charts`, if the owner wants one board) and "Accounts by role" (to `#people`, where the role pills already answer it). "Needs your attention" stays: it is the only place the four questions sit together. |
| `charts` | The same figures as pictures. | Nothing above the board: the board is the answer. Keep the sentence that says what each chart counted and the day it was counted. | The overview's seven cards, if the owner wants one chart board rather than two. The page draws the other eight today, and the two sets come from one builder. |
| `health` | Every dependency, measured on this read. | One line: what answered, what did not, and when this read ran. | Nothing. It draws its own tiles and its speed panel. |
| `pipeline` | What the nightly run did, step by step. | The step strip itself. `recordFacts()` already supplies the page's facts and the page bar prints them. | Nothing. |
| `catalog` | The catalogue and its sources: items, courses, providers, connectors, sync health. | The figures card it already draws from `data/counts.json`, with "Read from" and "Data written" in the page bar. | Nothing, but see 5.3 on the third health surface. |
| `reports` | The reports queue. | The figures card measured from the queue it drew. | Nothing. |
| `people` | Who can act here, and what each may do. | The accounts figure plus the role pills that already sit above the table. | The overview's "Accounts by role" card, with one caveat: the card counts the platform from `GET /admin/stats` (or this browser's demo seats), while the pills count the rows of `GET /admin/users`. Two reads of two things. Pick one; do not reconcile them into a third number. |
| `approvals` | The queue that waits on a person. | The figures card: waiting, oldest waiting, decided today. | Nothing from the overview. The attention row that points here stays on the overview with its `approve_posts` filter, and this page keeps the queue itself. |
| `messages` | Support threads. | The figures card: threads, unread, oldest unanswered. | Nothing. |
| `settings` | The admin's own account and the console's preferences. | One line: signed in as, and what this seat may do (the permission list `admin-perms.js` already holds). | Nothing. |

Two destinations need a decision that this document can only recommend:

- **`postings`.** It should not get a dock tile: it reads the shipped board, not the admin's work, and
  the dock has no room for an eleventh entry on a phone. It should join the Content group's bar
  beside Catalog and Reports, which is the same move that put `test` beside `pipeline`. That keeps the
  export and the full-screen mode reachable without adding a destination.
- **`attention`.** It is a page inside `#overview` (`inSection: 'overview'`), not a section, so it has
  no fragment of its own. A dashboard per destination must not invent one: the group bar's Attention
  chip sets `hyt-attention-only` on the overview section, and that is all it is.

### 5.3 What the split costs on the admin side

- **The chart board is half-duplicated.** Seven cards on the overview, the other eight on `#charts`,
fifteen in all, drawn by one builder from one export (`OVERVIEW_CHART_IDS` names the seven). A split
that gives each dashboard "a chart" would make it worse. The rule: one board, or the seven named as
the overview's own, and never a second version of a card that exists in the other set.
- **The attention card is a router, not a duplicate.** Its four rows go to `#approvals`, to `#catalog`
twice (courses and internships awaiting approval) and to `#reports`, and each row is filtered by its
own permission, so a sub-admin sees only the rows they can act on. Keeping it on the overview is
right. The risk is a queue dashboard counting for itself: then the row and the queue disagree, and the
disagreement shows up as a dash against a zero, which is the one thing `admin-groups.js` `measure()`
is written to avoid. Rule: the row's number and the queue's number come from one read, or the row
links without a number.
- **Two counts of the same accounts.** "Accounts by role" reads the platform's counts
(`/admin/stats`, or this browser's demo seats); the People pills read the rows of `/admin/users`.
Today both can be right and still differ. A split that moves the card into People must choose one of
the two reads for both, not average them.
- **Three health surfaces.** `#health` (system health from `/health/report`), the catalog's
  `#admin-sync-health` subpanel, and `#admin-services-block`. The split must not add a fourth. A
  catalog dashboard that wants to say whether the last sync ran links to `#health`; it does not
  measure it again.
- **Permission gaps that a split would expose.** `admin-perms.js` `SECTION_PERM` has entries for
  `overview`, `numbers`, `users`, `provision`, `employees`, `catalog`, `pipeline`, `courses`,
  `providers`, `approvals`, `reports`, `messages`, `settings`. It has none for `charts`, `health`,
  `test` or `postings`. Today that is harmless because those pages show nothing an ungated admin could
  not already see. It stops being harmless the moment a catalogue figure moves into a dashboard whose
  section has no entry: the figure would be readable by a sub-admin without `manage_catalogue`. Rule:
  a dashboard's figures inherit the permission of the section the figure came from, and `charts` gets
  an entry before it can show catalogue numbers.

## 6. Provider

The provider is the role with nothing to split, and saying so is part of the answer.

There is no provider workspace page. `dock-model.js` `ROLE_PAGE.provider` points at
`pages/provider.html`, which is a public page: the identity band (`#hyt-provider-account`), the kinds
bar (`#hyt-provider-kinds`), then courses, internships and jobs, each with a count whose title carries
the day it was read (`data-counts-date`, and `jobsGenerated` for the jobs list). A signed-in seat adds
two things a visitor does not get: the band and its actions, and `#hyt-provider-messages`. The rest of
the seat's work is `pages/provider-settings.html`, one settings section.

`dock-model.js` has no `ROLES.provider` list, so a provider's dock is the public five plus nothing.
target-navigation.md section 5 gives the target row ("My page", Courses, Providers, Home, and All).

**Recommendation: one dashboard, on the page that already exists.** For a signed-in seat, the top of
`pages/provider.html` carries a four-figure summary before the kinds bar:

| Figure | Read from |
| --- | --- |
| Courses in the catalogue, with the day the catalogue was read | `counts.json`, through the count's own `data-counts-date` |
| Internships and opportunities published | the provider's opportunity rows |
| Jobs on the board, with the board's own day | `jobsGenerated`, as the jobs count already does |
| Unanswered messages | the provider's message threads |

What it must not become: a second page, or anything a visitor sees. The band is already hidden for a
visitor, and the summary inherits that. A provider dashboard that changed the public page would be a
different change with a different approval.

## 7. What must survive the move

Four behaviours are load-bearing today, each with a mechanism behind it that a restructure can quietly
break. They are written here as constraints on the build, not as suggestions.

### 7.1 The people table's order, and its state across a redraw

`admin.html:2729-2790`. `_usersSort = { key: 'user', dir: 1 }` is module-level, because
`renderAdminUsersTable()` runs again every time the account list arrives, a filter moves, or a
decision comes back. The header the reader pressed sets it; `paintUsersSortHeaders()` writes
`aria-sort` from it; a null sorts last whichever way the column is turned, with a name tie-break; the
page size is 8 and `_usersPage` resets when the sort changes.

The row decoration has the same requirement and a second mechanism: `admin-accounts.js` wraps
`renderAdminUsersTable`, decorates the table, and watches `#admin-users-tbody` with a
`MutationObserver` so the "Reports to / Head of N sub-admins" line and the "Make head over the other
admins" menu item survive every redraw. Two details that are easy to lose: the decoration skips a
rewrite when the text would be identical (otherwise the observer decorates, the table redraws, and the
page loops), and the team is read once, not on a timer.

A People dashboard must keep all of it: the sort state, the aria-sort header, the decoration, the one
team read, and the redraw that happens when the team answer lands. If the dashboard draws a *second*
table (a "needs attention" slice above the full list), the second table does not get its own sort: it
is a view of the same state or it is a new place for the two to disagree.

### 7.2 The pipeline stepper's tick and its way back

`admin-pipeline.js` `strip()`, `select()`, `bindStrip()`. One strip, one tablist. Each stage chip
prints its number, and prints a tick instead when that stage passed in the run the page walked
(`walked.state === 'passed'`). Five chips that are not stages sit after the stages: Stages, Writes,
Guards, Sources, GitHub. Selecting a chip redraws the strip and the panel, and the way back is the same
strip: the Stages chip is every stage at once, and arrow keys, Home and End walk the chips because a
click-only tablist could not be reached from a keyboard.

A split that moved the run's tables, the provenance panel or the GitHub panel onto another dashboard
would leave the strip pointing at panels that are not there. The stepper and its five panels are one
destination. If the pipeline dashboard grows a summary above the strip, the strip stays directly under
it and the tick keeps its meaning: a tick is "passed in this run", not "passed ever".

### 7.3 The postings export's full screen

`admin.html:6676-6733`. `#admin-post-full` toggles `body.hyt-post-full`, hides the chrome by walking up
from `#admin-post-figures` and skipping anything with `hyt-cat-bar` or the table itself, and keeps the
table's header, its count, its export button and the view tabs, because those are how a person chooses
what they are exporting. The label switches between "Full screen" and "Exit", and `aria-pressed`
follows.

Two dependencies a split can break without noticing: the walk starts at `#admin-post-figures`, so that
block must stay in the document above the table (hiding it by removing it loses the anchor), and the
export button exports the current view (`admin.html:1200`), so the view tabs must stay in the same bar
as the table when the page is full screen.

And the precondition: this whole feature is on a section with no route (5.1). Preserving it means
giving `#postings` a way in.

### 7.4 Every figure that names the file it comes from

The console states the source of each figure, and it does it in three different places for three
different reasons. All three survive:

- **Per card, in the label.** The eight overview figures carry their source in their own words:
  "Courses in the database" against "Courses in the export" (`renderAdminKpis`). The footnote that
  used to summarise this (`#admin-kpis-source`) is now deliberately empty: the sentence was doing the
  honesty work for eight cards and nobody reads a footnote.
- **Per page, in the page bar.** `admin-groups.js` `PAGES` names what each page reads: `overview`
  "data/counts.json and GET /admin/stats", `charts` "the shipped catalogue files", `test` "the record
  the checks write (scripts/ci/write-check-status.js)", `people` "GET /admin/users", `approvals` "the
  postings queue", `catalog` "data/counts.json", `reports` "GET /admin/reports", `messages` "the
  message threads store", `settings` "the signed-in account". Every card also prints "Data written"
  from `counts.json`'s `generated` field, except `test`, which carries `noStamp` because the day the
  counts file was written says nothing about when those checks ran.
- **Per figure, on the employer side.** `#emp-kpi-source` names the read behind the four KPI cards and
  when it answered; `#emp-strip-postings-src` does the same for the postings strip; `#emp-team-why`
  dates the team strip; `#emp-board-note` says which board the platform table is reading.

The rule for the build, in one sentence: a figure that moves takes its source sentence with it, and a
figure that becomes a second copy of another page's figure is not allowed to acquire a different
source. A dash means "this page has not read it"; a zero means "it read it and found none". Neither
may be printed for the other.

### 7.5 The mechanisms that are easy to break

- **Fragments are the routes.** `workspace-dock.js` `selectSection` pushes `#id`, answers
  `hashchange`, and the dock reads the hash at load. Moving a block between sections changes which
  fragment shows it, so an old link (`#saved`) must keep landing on a page that shows what it used to
  show.
- **`hyt:section-shown`.** `admin-groups.js` rebuilds the bars and the figures cards on it. A dashboard
  that paints lazily must keep firing it, or its card measures an empty container and shows a dash
  forever.
- **`measure()` counts what the page drew.** The card counts the rows of the page's own table, and
  returns a dash when the container is `aria-busy` or carries `data-unread`. A split must not "fix" a
  dash by counting from a fetch: that turns a page that has not read into a page that claims a number.
- **`SECTION_PERM`.** See 5.3.

## 8. What is lost or duplicated, in one list

| Where | What | Verdict |
| --- | --- | --- |
| Student overview | The four figures, once on the overview and once per destination | Keep both. The overview's copy links; the destination's copy carries the basis. |
| Student overview | The recommendations panel, against My Track's three tabs | Duplicate. Remove from the overview; keep one "next step" panel instead. |
| Student `#saved` | Applications filed inside Saved | Misfiling, exposed not created. Title the dashboard "Saved and applied"; do not add a destination. |
| Student `#student-charts` | A hidden chart board whose cards are lifted into the overview | Not a loss. It is a staging host; leave it hidden. |
| Employer overview | "Approval status" against the approvals history | Deliberate duplication: a status line and a log. Both read one set of rows. |
| Employer `#postings` | The shipped platform board | Not this seat's data. Moves to Postings with the note that says which board it is. |
| Admin overview | Seven chart cards against the other eight on `#charts` | Half-duplication of one fifteen-card board. One board, or the seven named as the overview's own. |
| Admin overview | "Accounts by role" against the People role pills | Two reads of two things that can both be right and still differ. Pick one read when the card moves. |
| Admin overview | "Needs your attention" against the queues it routes to | Not a duplicate: four rows, three destinations, each row filtered by its own permission. Keep it, and let the rows carry no number rather than a second count. |
| Admin | `#health`, catalog sync health, services block | Three surfaces. A split must not add a fourth. |
| Admin | `#postings` with no route | A real gap, and the one item here that needs the owner's decision (5.2). |
| Provider | Nothing to split | The dashboard is new work on an existing page, not a move. |

## 9. The order to do it in

Do none of it until the page-weight change and the control and palette sweep have landed. A split
before them means every new card is measured twice and swept twice, and a palette change after it
means the new cards are painted in colours nobody approved.

Then, cheapest first:

1. **Student.** The blocks already exist and already know their destination; the work is moving six of
   them and giving five destinations a summary they mostly already draw as a strip. This is the change
   with the largest effect per line, because the overview is the page with the most borrowed blocks.
2. **Employer.** Three blocks move, one stays behind on purpose. Small.
3. **Admin.** The smallest move of the three: two blocks leave the overview (the seven-card chart
   board and "Accounts by role"), and the rest of the work is not movement at all. One permission entry
   for `charts`, a route for `postings` (the Content group's bar, not a dock tile), and the decision on
   whether the seven cards stay or the board becomes one. The console's per-page figures cards already
   do what the other two roles need, so this step is where the shape gets copied, not invented.
4. **Provider.** One summary on `pages/provider.html` for a signed-in seat, and nothing for a visitor.

## 10. What this document does not decide

- Which of the two chart-board options the owner wants on the admin overview (one board, or the seven
  named as the overview's own).
- Whether the roadmap destination stays a section or becomes a preview of `pages/roadmap.html`. That
  is target-navigation.md section 6 and it changes what the roadmap dashboard may say.
- Whether applications get a destination of their own. That needs target-navigation.md to name it.
- Whether `#postings` joins the Content bar or the dock. The recommendation is the bar; the dock is
  the owner's call because it is his list.
- Any CSS, breakpoint or module. This document names no file to create.
- The provider summary's exact wording. It should be read off the fields the page already prints, and
  its figures should be the ones in section 6 or none.
