# Build log

This is the record of what HuntYourTrack does now, what was decided about it, and what must not be
broken. It is read before any new work on the product, and it is **appended to, never rewritten**:
each landed change gets a new entry at the top of the change log, and a line under its feature area
when behaviour changed. Nothing is edited out of it, including decisions that were later reversed.

Two parts matter more than the rest. The rules section is what a fresh reader needs before touching
anything, because most of it was decided in a sentence during a review and cannot be inferred from
the code. The change log is what stops a fixed fault coming back, because every entry says how the
change was proved and where the proof lives.

Older history lives in [project-log.md](project/project-log.md): 316 rows, US01 to US316, one per unit
of work since the first commit, each with the branch it landed from and the date. That log answers
"when did this land". This one answers "what does it do now, and what did we learn proving it".

The change log below was seeded from the repository's own history - the commits on `main` and the
specs they carry - not from anyone's memory of it. Where a commit does not say how it was proved, the
entry says "not recorded in the commit" rather than inventing a proof.

## Rules that cannot be broken

### Product rules

Each rule was set in review; the date is when it was stated, and the wording is quoted where it was
recorded clearly.

**R1. HuntYourTrack is the only repository in scope.** No work touches any other repository, and
anything that would touch one stops and asks first. Stated 27 December 2026, after a question about a
different repository on the account.

**R2. Work lands under EngMohamedElabsy, never a bot or an AI name.** Stated 23 December 2026: "لا انا
عايز علي حساب الريبو الأساسي ال EngMohamedElabsy", and earlier on 17 December for the old history as
well. A commit that carries any other name is a fault, not a preference.

**R3. No unasked redesign, and a settled design is not reopened.** Stated 16 December 2026 about the
dashboard stat cards - icon, the label beside it, the number under it, no added buttons or lines -
after a card's failure state was changed without being asked: "خلي زي ما هو في ال dashboard الأيقونه
وجنها الكلمة وتحيتها الرقم".

**R4. One card size, one card template, everywhere.** Courses, internships and jobs share one card:
logo beside the title, Follow at the right of the title line, the source line directly under it, the
type badge at the top right. The card is one fixed height in every row, front and back, in grid and
list view, and the same card is used in the catalogue, in Saved and in My Track; a long back scrolls
inside the card. Stated 15 December 2026: "لا مش كبير ولا صغير بل مقاس واحد ثابت", and again on 22 and
23 December when the Saved card came out smaller.

**R5. No filler, and no red error text on screen.** A page states what it knows and stays quiet about
the rest. Stated 22 December 2026: "متكتبش الحاجات الحمره ده"; 23 December 2026: "وشيل الحشوة ده".

**R6. A page never prints a number it cannot know, and never two numbers for one question from two
sources.** If a figure comes from a partial read, the page waits or says nothing. If two files can
answer one question, one of them is the authority and the other derives from it - the same rule that
now governs `counts.json` against the data floor and the provider mix.

**R7. Nothing is stored outside the database, and images are links, not files.** Stated 23 December
2026, together with the fix for a ~60 MB page load: a card draws the provider's own URL and a
placeholder when the link fails, rather than a copy committed to the tree.

**R8. The interface is in English.**

**R9. The filter rules.** The list comes first and the search field sits below it, not above; the
panel says how many things are ticked; examples are collected before anything is invented. Stated
across 26 and 27 December 2026 while the search rail was rebuilt.

**R10. Card actions, from the right: Save, then Details, then the visit button.** Stated 18 December
2026.

**R11. A provider's mark on a card is the small mark, not the full wordmark.** Stated 18 December
2026: "مش عايز لوجو كامل بل mark". The full logo belongs on the provider's own page.

**R12. Saved roadmaps live inside the roadmap page** - not on a separate tab or page. Stated 23
December 2026, when a separate Projects tab was rejected.

**R13. Chip colours are roles, not decoration.** Track purple, provider blue, skills sky blue,
completed green with a check, Follow red; level green (beginner), orange (intermediate), red
(advanced), blue with a graduation cap (academic). Settled 20 December 2026.

**R14. Text on a card is cut by the card, not by the data.** A title keeps three lines, the row under
it is not written on, and a long description is truncated deliberately rather than shortened at the
source.

### Build rules this repository holds to

**B1. A guard must assert the quantity the user sees, or say in its own name which other quantity it
asserts.** A check that is green at a number no page prints is not a guard.

**B2. One producer per value.** A figure written by two files is a disagreement waiting for a reader;
if two files must carry it, one derives from the other and says so.

**B3. A file a script rewrites on every run cannot be the context of a patch.** Builders that can be
asked a question without writing (`--check`) are the shape, because a file nobody can look at without
changing it is a file every patch has to fight.

**B4. A new test file gets its line in `tests/test-list.txt`**, and a Playwright spec is picked up by
`testMatch`; a file on disk that the list does not name is a test that does not run.

**B5. Known reds are named, never silenced.** A cast that makes a count drop, a skip that hides a
fault, or a comment that excuses one is the thing this rule exists to stop. A fault that cannot be
fixed today is written down with its file and line.

**B6. A migration may assume the shape it reads, but never restate a shape another file owns.** When
it must touch a column it cannot be sure about, it modifies when present and adds when absent, so it
is right on a database that skipped a file and a no-op on a second run. The pairs and the reasoning
are in [../database/mysql/README.md](../database/mysql/README.md).

## Asked for, not yet in the tracker

One row per thing that was asked for and is not yet an issue, a pull request or a branch on the
repository. The point of this section is that a request does not go missing between conversations: it
is written here in plain words, dated, and pointed at the area of the product it belongs to, so the
same subject read in the ledger and here connects.

A row leaves this section when it becomes a branch, an issue or a landed change - and then the ledger
entry for its area carries it instead, so the two never duplicate each other.

| What was asked for | When | Where it stands | Waiting on | Area |
| --- | --- | --- | --- | --- |
| The course card's face and back, as described in the 11:01 review: title with Follow beside it, the source under Follow, the teacher on the same line, three lines of the course's text continuing on the back, the track in purple and the item under it in indigo, the time row shortened to one line, the stars on the left, and the button put back | 27 December 2026 | Work has started; no branch on the repository under this name yet | The first patch from that work | [The card](#the-card-face-and-back) |
| The pen's tool sheet, rebuilt | 26 December 2026 | Built and proved, not landed | Landing | [The roadmap](#the-roadmap) |
| The serpentine line (0016) in the video breakdown | 26 December 2026 | Built | A decision on whether it is the shape meant | [The roadmap](#the-roadmap) |
| One admin console: one page, both tables, one bar | 11-12 December 2026 | A patch exists and is proved except for one click measurement | That measurement | [The admin console](#the-admin-console) |
| A match score on the application row | 25 December 2026 | Not started | A decision on the migration it needs | [The employer workspace](#the-employer-workspace) |
| The JavaScript says what shape its data is: a declarations file, checkJs and one CI job | 26 December 2026 | Built as a patch, with the count measured before and after; the declarations slice is specified and not built | A quiet tree: the patch lands after the suite is green, and with the declarations rather than before them | [The build, the tests and the deploy](#the-build-the-tests-and-the-deploy) |
| The `accounts.origin` column | 26 December 2026 | The column exists, two places write it, and nothing reads it | A decision: keep it with a reader, or drop it. A schema change is the owner's call | [Auth, accounts and roles](#auth-accounts-and-roles) |
| Four data files nothing reads: `unplaced-universities.json`, `provider-merges.json`, and two ingestion-state files for provider slugs that no longer exist | 26 December 2026 | Found and written down; nothing changed | A decision on each: keep, or remove | [The catalogue data and its pipeline](#the-catalogue-data-and-its-pipeline) |
| A `--check` for the connector builder, so it can be asked a question without rewriting the files | 26 December 2026 | Built and proved; the patch is with the landing lane | Landing | [The catalogue data and its pipeline](#the-catalogue-data-and-its-pipeline) |
| This build log | 27 December 2026 | Written; the patch is waiting to land | Landing | [The build, the tests and the deploy](#the-build-the-tests-and-the-deploy) |
| The Save control in the top bar of the student overview | Not recorded | Not built | Its place in the queue | [Saved and following](#saved-and-following) |
| Folding a conversation that exists twice into one | Not recorded | Not started | A decision on which one survives | [Messages and notifications](#messages-and-notifications) |
| Where the economics courses belong in the catalogue | Not recorded | The question is open | An answer | [The catalogue](#the-catalogue-courses-internships-jobs) |
| The repository's project boards: one project holding all the work, the stray ones closed, and a rename | 27 December 2026 | Nothing changed. The survivor already holds 1,165 of 1,165 issues and 991 of 2,261 pull requests, and a project owned by a repository can only hold that repository's items | Decisions: the rename, and what happens to the twelve old issues on two closed boards that belong to a different repository (R1 keeps that repository out of scope until the owner says otherwise) | [The build, the tests and the deploy](#the-build-the-tests-and-the-deploy) |
| The twenty-five things found using the product by hand | 13 December 2026 | Open as one list; each is fixed and ticked as it is walked | The walk itself | [The catalogue](#the-catalogue-courses-internships-jobs) |
| The four faults reported on the live site | 22 December 2026 | Open as one list | The same walk | [The catalogue](#the-catalogue-courses-internships-jobs) |
| The project running in full mode locally | 17 December 2026 | Not done | The run, on a local machine | [The build, the tests and the deploy](#the-build-the-tests-and-the-deploy) |

## The feature ledger

One entry per area of the product: what it does now, then the changes recorded below that touched it.
A commit is filed under the area most of its files belong to, so a card change that also touched a
page is filed once, under the card. Where an area shows no recent change, that is the truth of this
log rather than an omission - the window below is 26 and 27 December, and those two days were the
card, the search rail and the test suite.

### The catalogue: courses, internships, jobs

`courses.html` lists the catalogue and opens a record on `details.html`; `internships.html` and
`jobs.html` list the other two kinds. Every list draws the same card component, from the shipped
dataset when no API answers and from the API when one does, and a page does not say which source
answered. Filters narrow the list in place; a card opens its record and a roadmap step.

Recent changes:

- 2026-12-26 - The back control names the direction again, on the jobs card (`378669bc`)
- 2026-12-26 - The saved page's number is set once and only ever raised (`3521bc63`)
- 2026-12-26 - A card that has finished drawing is not redrawn as a stub (`e0976b7c`)
- 2026-12-26 - The page's one height comes from finished cards, and the guard decides both ways (`18344985`)
- 2026-12-26 - The saved card is drawn from the record, not from the save's row (`2f2ef96d`)
- 2026-12-26 - A card that is still waiting for its about is not measured (`e568b736`)

### The card, face and back

One card component serves courses, internships and jobs: logo beside the title, Follow at the right
of the title line, the source line under it, the type badge at the top right, and a back reached by
turning the card. The card is one fixed height in every row, front and back, and a long back scrolls
inside it. Pictures come from the record's own source URL, with a placeholder when a link fails.

Recent changes:

- 2026-12-26 - Name the two values the card defends, and how the two pages are compared (`b0abf47d`)
- 2026-12-26 - A card title keeps three lines and the row under it is not written on (`4d0f6736`)
- 2026-12-26 - A provider pill and a teacher line do not share a line (`c29d81a0`)
- 2026-12-26 - The provider's name is written unless the mark is a word (`0ffdf633`)

### Search and the filter rail

`search.html` searches the catalogue with a facet panel. An open facet section draws its list first,
at a fixed height with its own scroll, and the search field sits below the list; the panel says how
many things are ticked. Filter state survives a reload through the URL.

Recent changes:

- 2026-12-27 - An open filter section shows its list first and its search field below it (`e4342bd6`)

### The roadmap

`roadmap.html` is the student's plan: courses as steps on a canvas, files and folders for saved
plans, and a pen that draws ink on the plan. A plan is saved to the account, and its fingerprint is
the plan itself, so a second writer to the same plan names itself rather than overwriting silently.

Recent changes:

- 2026-12-26 - Undo, the eraser, Clear and "empty" all know the plan's ink (`0f82cdba`)
- 2026-12-26 - The plan's fingerprint is the plan, and one place asks for a board (`3a2f2a53`)
- 2026-12-26 - The pen draws ink, and the ink is part of the plan (`4b11faa7`)
- 2026-12-26 - A press on a search hit is answered by the press, not by a click that may never come (`739d9916`)
- 2026-12-26 - Every roadmap write says what it carried, so a second plan names its writer (`61147be6`)

### Saved and following

Saving a card puts it in the account's saved list, which draws the same card it was saved from;
following a provider or a person puts their updates on the student's own page.

No change in the window this log covers.

### Profile and the CV

`profile.html` holds the student's own record and its public page; `cv-match.html` reads a CV and
reports what it found against the catalogue. The CV engine lives in `backend/lib` and the report is a
page, not a download.

No change in the window this log covers.

### Auth, accounts and roles

One account table backs four roles: student, employer, admin and provider. Sign-in, sign-up, reset
and an invite flow share `auth.html`; a page gate decides what a signed-out visitor may see, and the
API answers from MySQL, MongoDB or the shipped dataset depending on what is reachable.

No change in the window this log covers.

### The onboarding wizard

`onboarding.html` walks a signed-out visitor through the questions that build a plan, collecting a
CV and a photo before an account exists. The photo is shrunk before it is stored, and both files wait
in the browser until sign-up hands them to the account.

No change in the window this log covers.

### The admin console

`admin.html` is one console: one bar, both tables (accounts and catalogue), and a figures card per
section. A number on it comes from a named inventory rather than from rows that happened to load.

Recent changes:

- 2026-12-26 - The admin console says which inventory each number is, in the reader's own words (`faf37ce6`)
- 2026-12-26 - Admin console: the users figure says why it has no card, instead of drawing an empty one (`268950ab`)
- 2026-12-26 - The ingestion count says which inventory it counts (`5294cb31`)
- 2026-12-26 - The KPI strip's figures reach the cards, and the labels move with them (`35abaf2b`)

### The employer workspace

`employer.html` is where a verified employer posts and manages postings, sees applicants and decides
on them.

No change in the window this log covers.

### The provider seat and its directory

`providers.html` lists the provider directory with a count per provider; `provider.html` is one
provider's page; `provider-settings.html` is the seat a provider account uses for its own record.

No change in the window this log covers.

### People: the student directory and a person page

`students.html` lists students who chose to be listed; `person.html` is one person's public page,
including the Arabic name search that matches a name typed two ways.

No change in the window this log covers.

### The dock and navigation

A dock down the side on wide screens and a shell bar on narrow ones carry the same destinations, with
the page header as a card above the content.

Recent changes:

- 2026-12-26 - Three raw visual values are tokens, and the architecture guard is green again (`9d480b18`)

### Messages and notifications

Conversations between a student, an employer or the platform run through one thread table with a key
per pair, and the bell reports what arrived and which conversation it belongs to.

No change in the window this log covers.

### Appearance, motion and the tour

Themes are chosen per account and applied before the first paint; motion follows the system
preference; a first-run tour explains the surfaces without blocking them.

No change in the window this log covers.

### The catalogue data and its pipeline

A nightly collector reads provider sources and writes the shipped dataset; the pipeline exports it,
rebuilds what derives from it, checks the counts against a floor, and commits. No model call is made in
the catalogue path. Every figure has one producer, and the floor is what notices a file losing rows.

Recent changes:

- 2026-12-26 - Write the one-pending-run rule where the pushes happen (`5e46a2b9`)

### The site's figures and their dates

`counts.json` is the site's figures and every page that prints one reads it; the date beside a figure
is the date the data carries, not the day the page was opened.

No change in the window this log covers.

### The build, the tests and the deploy

One pipeline runs the node suite and the Playwright suite in shards, records what each check answered,
and deploys the static site to GitHub Pages. A test file that is on disk and not in `tests/test-list.txt`
does not run, which is why the list is checked.

Recent changes:

- 2026-12-26 - A job card's second press lands on its body, not on the button that leaves (`28f85854`)
- 2026-12-26 - The compact card's route to the record is its title, and the test says so (`fc383adb`)
- 2026-12-26 - Eight shards and a thirty-minute ceiling, because a red shard is not a slow shard (`5143533a`)
- 2026-12-26 - The failed card is the size of its neighbour, within a rounding unit (`80379a6b`)
- 2026-12-26 - Say in the case itself that it asserts the face and not the target (`63a2b6b5`)
- 2026-12-26 - A timeout in these cases is a question about reachability (`d55bea95`)
## The change log

Newest first. Each entry is a landed change: the date, what was wrong, what changed, where, how it was
proved, and the commit. "Not recorded in the commit" means exactly that - the change landed with no
statement of how it was proved, and this log does not invent one.

The 45 entries below cover 26 and 27 December 2026. Everything before that is in
[project-log.md](project/project-log.md), which lists every unit of work since the first commit.

### 2026-12-27 - An open filter section shows its list first and its search field below it

An open section draws its list at once at a fixed 208px with its own scroll, and the search field sits below the list with a 0.85rem gap taken from the panel's existing gap. Nothing else moves: the chevron stays on the section row above the list, the Reset footer is untouched, and list heights and icons are untouched.

- **Where:** `frontend/css/search-rail.css`, `frontend/js/search-facets.js`, `frontend/pages/search.html`
- **Proved:** reading the page at both widths: 1440 panel 706.5px with the search 13.6px below the list and the chevron above it; 375 panel 659.6px at y=83.7 ending 0.6px above the dock with the same 208px list and the same 13.6px gap; 0 uncaught page errors at both. search-facets.spec.ts 2 of 2 at 1280 and 390.
- **Commit:** `e4342bd6`

### 2026-12-26 - A job card's second press lands on its body, not on the button that leaves

tests/card-surface.spec.ts:179 was red in CI at both projects, and live: a press on a job card's body turned it over and a second press on the same place did nothing.

- **Where:** `tests/card-surface.spec.ts`
- **Proved:** Desktop 1 passed, mobile 1 passed.
- **Commit:** `28f85854`

### 2026-12-26 - Write the one-pending-run rule where the pushes happen

Three pushes inside two minutes on 26 December cancelled the queued CI runs for b2167d0e7e and d55bea95e8. Both heads got a deploy verdict and will never get a CI verdict, because GitHub keeps one pending run per concurrency group: cancel-in-progress false stops a newer run cancelling a RUNNING job, but a newer PENDING run still replaces an older PENDING one.

- **Where:** `scripts/ci/push-main.sh`
- **Proved:** not recorded in the commit
- **Commit:** `5e46a2b9`

### 2026-12-26 - The compact card's route to the record is its title, and the test says so

0053 removed the compact card's details button - the instruction of 26 December: the wide button leaves for the provider and names the kind, and a compact card's route to our record is its title. tests/compact-card-details.test.js:55 still counted two details anchors and expected the primary control to be the details route, which is the shape before that instruction.

- **Where:** `tests/compact-card-details.test.js`
- **Proved:** tests/compact-card-details.test.js 3 of 3.
- **Commit:** `fc383adb`

### 2026-12-26 - The back control names the direction again, on the jobs card

Adding the off-screen turn control to a job card's front took the file's one "Turn the card back to the front" label with it - the front's own button carried it before, and the new one says what it does for a reader on the front instead. tests/dock-remove-and-flip-labels.test.js:43 holds that every renderer's back control names the direction, and it went red on jobs.js alone.

- **Where:** `frontend/js/jobs.js`
- **Proved:** tests/dock-remove-and-flip-labels.test.js 3 of 3, tests/compact-card-details.test.js 3 of 3.
- **Commit:** `378669bc`

### 2026-12-26 - Eight shards and a thirty-minute ceiling, because a red shard is not a slow shard

Shard 5 of run 51995975254 was cancelled at its twenty-minute timeout having reached case 151 of 184: 33 cases had no answer at all from that run, and a cancelled shard reports nothing, which is the one thing the shard split exists to prevent.

- **Where:** `.github/workflows/ci.yml`, `scripts/ci/shard-files.js`, `tests/playwright-shard-map.json`
- **Proved:** tests/playwright-shard-map.test.js 4 of 4; scripts/ci/shard-files.js --check covers 137 of 137.
- **Commit:** `5143533a`

### 2026-12-26 - The failed card is the size of its neighbour, within a rounding unit

tests/student-kpi-states.spec.ts:94 compared two card widths for exact equality and read 306.140625 against 306.125 - one sixty-fourth of a pixel. The figures grid is repeat(4, minmax(0, 1fr)), so at 1440 each of the four tracks is 306.140625px and the browser rounds each track to a device pixel on its own; two cards in one grid therefore differ by a rounding unit with nothing about the card, its read or its caption changed. The height assertion above it passed for the same reason it passes: nothing was different.

- **Where:** `tests/student-kpi-states.spec.ts`
- **Proved:** tests/student-kpi-states.spec.ts 3 of 3 at desktop, green.
- **Commit:** `80379a6b`

### 2026-12-26 - Say in the case itself that it asserts the face and not the target

The two faces of a card link to the same posting, so a comparison of addresses passes while the back is unreachable - which is the fault this case was written to catch. The comment now says so where the reads are, and says why simplifying them back into an address comparison would make the case pass without holding anything.

- **Where:** `tests/card-surface.spec.ts`
- **Proved:** not recorded in the commit
- **Commit:** `63a2b6b5`

### 2026-12-26 - The saved page's number is set once and only ever raised

Deriving the page's one height in both directions gave the saved page two of them on one load: first paint took the sheet's number (560 at 375, 578 at 1440) and when the records landed the finished cards needed less, so the number came down and every card shrank - 560 to 538 at 375, 578 to 567 at 1440, about three seconds in, while the reader was looking at it. A card that is 560 and then 540 is two sizes on one page load. The saved page's number is now set once from the sheet and only raised; the cost is a band under the last row, 22px at 375 and 11px at 1440, and a band is a static fact while a card that moves is a page that looks broken while it is working. Every other board keeps both directions. Measured after, sampled every 100ms: 375 delta 0 (560 from first paint to settle), 1440 delta +2 (578 to 580, a raise), about never empties.

- **Where:** `frontend/js/catalog-store.js`
- **Proved:** not recorded in the commit
- **Commit:** `3521bc63`

### 2026-12-26 - A card that has finished drawing is not redrawn as a stub

The Saved page redraws its panel when the catalogue lands, and the redraw put the stub back on a card that already held its record: measured at 1440, the about emptied on all four saved cards at 4.7s and came back 270ms later. A redraw now asks HYT_CARDS.drawnCardItem for the item the card last finished as and draws that. Sampled every 100ms from navigation to 10s: the about never returns to zero after it has had content.

- **Where:** `frontend/js/catalog-store.js`, `frontend/pages/student.html`
- **Proved:** not recorded in the commit
- **Commit:** `e0976b7c`

### 2026-12-26 - Name the two values the card defends, and how the two pages are compared

The card states its own line-height and control height because the workspace body is 16px on a 24px line and its .btn carries a 44px min-height. Both are named beside the rule with what they measure on a card, so the next person does not remove the rule as noise. The one-height rule's :not(.is-showing-all) gets its line too: the saved page does not put that class on its cards, so it was never why a saved card was short - the number the rule reads had been rewritten by raiseRowHeight. And the comparison harness note: at 375, student.html?q=SPSS lands on #overview with no visible card, so the catalogue's card is measured on courses.html?q=SPSS and the saved card on student.html#saved, same viewport, fresh page, after the waiting boxes clear.

- **Where:** `frontend/css/screens.css`
- **Proved:** not recorded in the commit
- **Commit:** `b0abf47d`

### 2026-12-26 - The page's one height comes from finished cards, and the guard decides both ways

raiseRowHeight writes one height onto --hyt-row-h for the whole page from the tallest card it can measure, and a card still waiting for its about measured 379 while the finished card of the same course measured 554 - so the saved page's named height was 379 and the rule gave every saved card exactly what the stub needed. It now skips a card whose about is still waiting, and the fill asks for the pass again when the words land. The guard only ever hid the time row, so a pass that ran while a card was short left it hidden for good; it now decides in both directions every pass, with one settle pass after each height write so a card measured against the height it had before gets a second decision. Measured on the saved page at 375, three runs running: four cards, all 540px, three of them with the time row and the rating at 23px, no inline hide anywhere; one card has no row because its record carries no rating or duration. Catalogue at 375 unchanged: 554px, rating row 23px.

- **Where:** `frontend/js/catalog-store.js`
- **Proved:** not recorded in the commit
- **Commit:** `18344985`

### 2026-12-26 - The saved card is drawn from the record, not from the save's row

The save's row carries the provider, the platform and the track; it carries no about, no duration, no level and no rating, and because the stub asked for nothing the record that would have completed it was never fetched. Measured at 375 on the Saved page: no .hyt-card-schedule and no .hyt-sched-rating in the DOM at all, against 23px on the catalogue's card for the same course. The stub is now marked as an index row so it asks for its record, and a record that carries more than the card was drawn with redraws the card and is kept in DRAWN, so the face gains the about, the duration, the level and the star from the same record the catalogue's card is drawn from. After: the saved card at 375 carries the about (48 chars) and the time row with the rating in it, 23px when the row is shown.

- **Where:** `frontend/js/catalog-store.js`, `frontend/pages/student.html`
- **Proved:** not recorded in the commit
- **Commit:** `2f2ef96d`

### 2026-12-26 - A card that is still waiting for its about is not measured

The row pass wrote a height from an empty about box and the guard then decided about the time row on a half-drawn card, so the order of the fill against the measure decided what the reader saw. Measured on the Saved page at 375, the same saved card came out three ways in ten minutes: 379px with no about box, 444px with a waiting box, and the full face with the time row hidden. The fill now asks for the measure when the words land, and the guard skips a card whose about is still waiting. Courses at 375 is unchanged: card 554px, rating row 23px tall.

- **Where:** `frontend/js/catalog-store.js`
- **Proved:** not recorded in the commit
- **Commit:** `e568b736`

### 2026-12-26 - A timeout in these cases is a question about reachability

Known open faults at this commit: tests/roadmap-project-files.spec.ts:267:5, tests/roadmap-projects.spec.ts:125:7 and tests/roadmap-create-flow.spec.ts:58:5 - the second-writer family; tests/roadmap-fullscreen.spec.ts:53:7 and tests/scored-cover-rule.spec.ts:54:7 - one fifteen-second wait on an animated state, one repair; tests/roadmap-tools-bar.spec.ts:132:5 and tests/search-facet-aliases.spec.ts:49:5/:65:5 - shard 6 reds, named and not yet placed; tests/student-follow-count.spec.ts:338:5, tests/student-scroll.spec.ts:83:5 and :106:5 - shard 5 reds, named and not yet placed; tests/card-surface.spec.ts:179 - fails locally on a clean tree and passes in shard 4 in CI, so it is a local-box fault and not this patch's.

- **Where:** `tests/roadmap-pen-ink.spec.ts`
- **Proved:** not recorded in the commit
- **Commit:** `d55bea95`

### 2026-12-26 - The pen's spec holds the pattern, not the pen it replaced

The pen was a shape placer when this file was written: press it, a sheet opens, the sheet puts shapes down. It is an ink tool now - a press arms the ink and opens nothing, and the arrow beside it is the sheet's door. The old assertions were four red cases on a live pen, because a spec that encodes yesterday's shape argues against today's.

- **Where:** `tests/roadmap-pen-sheet.spec.ts`
- **Proved:** not recorded in the commit
- **Commit:** `69d9bd5e`

### 2026-12-26 - Undo, the eraser, Clear and "empty" all know the plan's ink

Using the live pen turned up five faults, and they were one cause: ink was a first-class thing in the saved plan and a stranger to everything that manipulates the plan.

- **Where:** `frontend/css/roadmap-surface.css`, `frontend/js/roadmap-graph.js`, `frontend/js/roadmap-surface.js`, `frontend/pages/roadmap.html` and 1 more
- **Proved:** case by case, each reading BOTH answers - the canvas and the plan as stored: undo takes a stroke off both; the eraser takes one off both; Clear leaves no ink; a plan holding only ink still has a pressable eraser; the pen comes back on Large and the colour it was left on.
- **Commit:** `0f82cdba`

### 2026-12-26 - A job card's turned-away face is inert, and the back is reachable by keyboard

Found by asking which off-site control a reader can actually reach, after 0053 gave both card faces the wide button. On a job card the answer was BOTH: syncCardFaces looked for .hyt-3d-front and .hyt-3d-back, and a job card draws .hyt-job-face--front and .hyt-job-face--back (js/jobs.js, js/for-you.js) - and even with the right names it was never called for one, because syncAllCardFaces selects .hyt-3d-card and a job card is .hyt-job-card. Measured on the jobs page at 1440 before this: frontInert false, backInert false, two reachable off-site controls on one card, both to the same posting, one of them on a face the reader cannot see.

- **Where:** `frontend/css/screens.css`, `frontend/js/catalog-store.js`, `frontend/js/jobs.js`, `tests/card-first-press.test.js` and 1 more
- **Proved:** tests/card-surface.spec.ts: the new case walks the whole route, both directions - Tab to the turn control, Enter, the back is live and the front is inert, the reachable off-site control is the back's; then the back's own control, Enter, and it all reverses, so a card cannot be stuck flipped. It reads which FACE the reachable control belongs to rather than the address, because both faces link to the same posting and an address comparison would pass while the back was unreachable. Desktop 1 passed, mobile 1 passed.
- **Commit:** `b2167d0e`

### 2026-12-26 - A saved card is the card it was saved from

student.html never loaded the shard reader, so the Saved page's card finished drawing with an empty about and a wide button that resolved to no address and removed itself. Three parts: the page loads js/course-shard.js; the card states its own chip line-height and control height so the workspace surface's 24px base and 44px button minimum stop leaking into it; and "View details" is gone from every card - the back face's wide control says "Visit the course" and goes where the front's goes and draws nothing without an address, the compact card's is gone with its title as the link, and the compact save control loses its word and is bookmark only.

- **Where:** `frontend/css/screens.css`, `frontend/js/catalog-store.js`, `frontend/pages/student.html`
- **Proved:** Measured after, same course on both pages at 1440, row for row: headline 60/60, provider 24/24, about 19/19, track 23/23, rating 0/0, tags 20/20, action bar 48/48, flip 26/26, wide button "Visit the course" on both, info circle and bookmark on both. Renders read at 1440 and 375.
- **Commit:** `674066ad`

### 2026-12-26 - The rail's two reds assert the requirement, not the shape of the day

Both specs were asking questions about a layout rather than about the thing that has to be true, and both went red when the footer moved one level out of the scrolling content in b768379611.

- **Where:** `frontend/css/filter-rail.css`, `tests/filter-rail-reset-and-details-sidebar.spec.ts`, `tests/filter-rail-reset-clears-the-dock.spec.ts`
- **Proved:** filter-rail-reset-and-details-sidebar.spec.ts 4 of 4 (both projects); filter-rail-reset-clears-the-dock.spec.ts 4 of 4 (both projects).
- **Commit:** `89fb84c9`

### 2026-12-26 - A card title keeps three lines and the row under it is not written on

The title anchor was clamped to two lines and then set to `display: inline` by a later rule, and an inline box cannot be clamped at all: a three-line title drew its third line into the row below. Measured at 375 before the fix: the box 53px, the anchor inside it 60px, a 7px overlap onto the provider row on a saved card and onto the teacher line on a course card - "Models" written across the EDUCBA chip, "Techniques" across "teacher Jason Crossland".

- **Where:** `frontend/css/screens.css`
- **Proved:** Measured after, at 375: the gap between the title block and the row under it is 11px on the saved card and 11px on the course card - the same number, because it is one rule. At 1440 the course card is 11 and the saved card 31, because that title is two lines and the headline still reserves three.
- **Commit:** `4d0f6736`

### 2026-12-26 - Say in the markup that a wide button belongs to a face, not to a card

The card's back face draws its own wide control, and it is in the DOM with a real width while the face is turned away - so a rule that asks the card whether it has one finds one on every card, and the front's bar comes out empty. The note sits where the bar is built, which is where the next person to write such a rule will be reading.

- **Where:** `frontend/js/catalog-store.js`
- **Proved:** not recorded in the commit
- **Commit:** `66032ec4`

### 2026-12-26 - A provider pill and a teacher line do not share a line

With the provider's name written on cards whose mark is a symbol, a card carrying both a teacher and a pill truncated the two into each other: "teacher Jaso..." beside "Johns Hopki...", which is a card losing two facts to make room for both. The row was a nowrap flex line, so the pill was squeezed to 14px and the teacher took the rest.

- **Where:** `frontend/css/screens.css`
- **Proved:** Measured on the courses grid at 1440: the Google Cloud card draws "teacher Google Cloud Training" on its own line and "Google Cloud" at 125px, not 14, with "Coursera" at the far edge; the AWS card the same at 189px. Nothing truncated.
- **Commit:** `c29d81a0`

### 2026-12-26 - The classification's exceptions live in one place, with their reasons

A mark's kind is measured from the file's ink box, and that measurement is right for almost every file and wrong in one direction: an organisation that draws its whole name measures as a symbol when it is a wordmark. johns-hopkins-university.png is one - "JOHNS HOPKINS UNIVERSITY" in a 78x26 box - and with the card now writing the provider's name unless the mark is a word, the wrong answer put the university's name on its cards twice.

- **Where:** `frontend/js/catalog-store.js`, `frontend/js/logo-kind.js`
- **Proved:** Measured on the courses grid: the Johns Hopkins card draws its wordmark and no pill; the Google Cloud and AWS cards keep theirs, because those marks are symbols.
- **Commit:** `61cb9bdd`

### 2026-12-26 - The provider's name is written unless the mark is a word

A card whose provider draws a symbol named the platform and showed the provider as a shape: on a saved course by EDUCBA the card read "Coursera" and the word EDUCBA appeared nowhere, so a reader could not say what they had saved. The rule that did it hid the provider pill whenever the card had a mark at all - and a mark is not always a word.

- **Where:** `frontend/css/screens.css`
- **Proved:** Measured at 1440: the EDUCBA card draws "EDUCBA" in the pill and "Coursera" as the platform, which is two names for two facts. The Johns Hopkins card now draws both its wordmark and its pill, because the registry records that file as a symbol when it spells the university's name; that is a classification in data/provider-logos.json, not this rule, and it is the next thing to correct.
- **Commit:** `0ffdf633`

### 2026-12-26 - One card height, and it is this page's own tallest card

The stylesheet holds a card height per breakpoint - 578 at desktop, 552 under 900, 560 under 480 - and the pass that measures the cards only ever raised that number. So a page whose tallest card needed less kept the stylesheet's height anyway, and every card on it carried the difference as a band between its last line and its action bar. Measured on the four saved cards at 1440: the card was 578, its content 517, and the 61px difference was the auto top margin on the action bar inside the card body - space nothing claimed, which is what an auto margin does with a leftover.

- **Where:** `frontend/js/catalog-store.js`
- **Proved:** Measured after: saved 578 to 518 with the band gone on its tallest card, courses 543, internships 537, saved at 375 560 to 489. One height per page is kept - the shorter cards in a row still carry their own slack, which is what one height for a row means - and nothing is clipped on any of the three pages at either width.
- **Commit:** `7484a154`

### 2026-12-26 - A diagnostic under checks/ is not a migration, and the guard says so both ways

The cascade guard's rule is that every .sql under database/mysql is named in the replay order, because a replay covering part of the schema is a wrong answer rather than a weaker one. 0010 (57e73e557b) brought database/mysql/checks/duplicate-threads.sql - a query that answers whether the doubling it describes is a conversation created twice or one conversation holding the same words twice - and the guard has been calling a correct tree a schema nobody runs ever since. The node 1/2 job has been red on that step for sixty runs, invisible because a louder red (the page-assert guard) sat in front of it.

- **Where:** `scripts/ci/verify-cascade-bindings.js`, `tests/sql-checks-are-not-migrations.test.js`, `tests/test-list.txt`
- **Proved:** scripts/ci/verify-cascade-bindings.js: OK, 21 bindings, 77 of 77 named files. tests/sql-checks-are-not-migrations.test.js 3 of 3.
- **Commit:** `44cd95f8`

### 2026-12-26 - The tour's test asks the page a question instead of handing it to an assertion

The third node red, and the one neither of the first two fixes touched: tests/page-assert-hang.test.js reported two new offenders, both in tests/a-tour-that-happens-once.test.js at :144 and :145 - a whole page string passed to assert.match. That is the shape the rule exists for: a failing match against a whole page dumps the page into the failure message, and a node 20 job hangs on it instead of reporting (US1306).

- **Where:** `tests/a-tour-that-happens-once.test.js`
- **Proved:** tests/a-tour-that-happens-once.test.js 5 of 5, tests/page-assert-hang.test.js 3 of 3.
- **Commit:** `fba47a3d`

### 2026-12-26 - The shard map weighs the pen spec with the case it now has

0019 adds a case to tests/roadmap-pen-ink.spec.ts rather than a file, so the map's file list does not change - but its weight was measured before that case existed, and a spec budgeted as half of itself is the thing that makes a shard time out at the wrong moment. Measured again on this tree, both projects, through the same reporter the shards upload: 64,856 ms against the 50,775 ms it carried. Everything else carries the weight it already had, via --seed-from-map.

- **Where:** `tests/playwright-shard-map.json`
- **Proved:** not recorded in the commit
- **Commit:** `eab5f8db`

### 2026-12-26 - The plan's fingerprint is the plan, and one place asks for a board

Two follow-ups to the ink, both about a fault that is silent when it happens.

- **Where:** `frontend/js/roadmap-graph.js`, `tests/roadmap-pen-ink.spec.ts`
- **Proved:** on a branch cut from main: tests/roadmap-pen-ink.spec.ts, 4 cases, 8 pass 0 fail across the desktop and mobile projects - the three ink cases as they landed, plus the fingerprint case.
- **Commit:** `3a2f2a53`

### 2026-12-26 - The tour's card sits on the float layer, and the wizard's store test reads the signature it has

Two node reds, both named by running the suite in slices rather than by waiting for a log.

- **Where:** `frontend/css/style.css`, `tests/the-wizards-files-wait-under-names.test.js`
- **Proved:** not recorded in the commit
- **Commit:** `18300a1b`

### 2026-12-26 - Three raw visual values are tokens, and the architecture guard is green again

The architecture job went red on 5fdc7b0df1 and it named its own fault once asked: style-guard reported three raw visual values in two files outside system.css.

- **Where:** `frontend/css/dock.css`, `frontend/css/roadmap-surface.css`
- **Proved:** not recorded in the commit
- **Commit:** `9d480b18`

### 2026-12-26 - The shard map carries the shapes door and the pen's ink, both measured on both projects

Two new spec files arrive with 0017 and 0018 - tests/roadmap-shapes-menu.spec.ts and tests/roadmap-pen-ink.spec.ts - and a spec file in the tree and in no shard either never runs or falls to the catch-all, so the map is rebuilt here, in the same push as the specs it names.

- **Where:** `tests/playwright-shard-map.json`
- **Proved:** not recorded in the commit
- **Commit:** `858e6e89`

### 2026-12-26 - The pen draws ink, and the ink is part of the plan

The pen sheet offered five shapes and a pen that drew nothing: a person who wanted to mark up a plan could place a box or a note, and could not draw. The pen draws freehand ink now, the ink is part of the plan's record - a stroke survives a reload with its points, its width and its colour - and the Shape row is gone from the pen sheet, because the shapes have their own door in the toolbar.

- **Where:** `frontend/css/roadmap-surface.css`, `frontend/js/roadmap-graph.js`, `tests/roadmap-pen-ink.spec.ts`
- **Proved:** on the tree that carries 0017, where it applies: six cases green across both projects, including a stroke of 22 points surviving a reload with the same first and last point, and a 900px travel saving 31 points that still span 14 to 914 after a reload. It does not apply on bare main and does not pretend to - both patches touch the pen button's lines in roadmap-graph.js.
- **Commit:** `4b11faa7`

### 2026-12-26 - The five shapes are one door, and their list is behind it

The canvas row carried one button per plain shape - rectangle, diamond, ellipse, line, arrow - and five buttons for one family is a row a person reads as a paragraph. They are one control now, wearing the family's glyph with a caret at its corner: the pattern the pen beside it already uses. The caret opens the list, the body of the button opens the list, and a shape pressed there arms the same tool the five buttons armed.

- **Where:** `frontend/css/roadmap-surface.css`, `frontend/js/roadmap-graph.js`, `frontend/js/roadmap-surface.js`, `tests/roadmap-pen-sheet.spec.ts` and 3 more
- **Proved:** Proved: tests/roadmap-shapes-menu.test.js holds the row, the list and the keys to each other, and tests/roadmap-shapes-menu.spec.ts presses the door at 1440 and at 375 - one door and no shape buttons in the closed row, the five rows in order inside the window when it opens, a shape chosen from the list placing the plain default (width 2, 180 wide, var(--color-foreground) ink, no fill), and every key still arming its shape with the door following. The pen's own spec now reaches its rectangle through the list, and its assertion on the plain default is unchanged. 8 pass, 0 fail for the new spec, 10 pass for the pen's, both projects.
- **Commit:** `53d90e41`

### 2026-12-26 - The no-address posting case publishes its own posting instead of skipping

The case that asks what a posting with no application address offers was written against the seeded demo posting and skipped wherever that row was not in the database - which on the lite server the suite runs against is most of the time, so the one case about the off-site control was the one case that never ran.

- **Where:** `tests/opportunity-link-label.spec.ts`
- **Proved:** not recorded in the commit
- **Commit:** `5fdc7b0d`

### 2026-12-26 - A press on a search hit is answered by the press, not by a click that may never come

The search list is drawn twice for one question: the box answers from what this browser holds the moment a person types, and the site's own search replaces that list a moment later, rebuilding #hyt-rm-results under whatever the pointer is doing. A press delivered in that window was lost - measured on 26 December, a pointerdown on the first hit followed by the page's rebuild before the release added nothing at all: no id on the plan, no word, no box.

- **Where:** `frontend/js/roadmap-graph.js`
- **Proved:** not recorded in the commit
- **Commit:** `739d9916`

### 2026-12-26 - Every roadmap write says what it carried, so a second plan names its writer

The create flow came back on 26 December with two plans on the account - "Python path" beside "My first roadmap" - and nothing on the page or in the failure said which write created the second one. The mechanism is visible in the code: a plan learns its id from its first write's answer, and apiPush sends `projectId: state.projectId || undefined`, so a write that leaves before that answer creates a row of its own. The instrument is what turns that from a reading of the code into a fact in a failure.

- **Where:** `frontend/js/roadmap-graph.js`, `tests/roadmap-create-flow.spec.ts`
- **Proved:** not recorded in the commit
- **Commit:** `61147be6`

### 2026-12-26 - The admin console says which inventory each number is, in the reader's own words

sources-named's JavaScript hunk is superseded by 0003, which landed the same line as "page-tier sources" with its reason beside it, so that hunk is not here. What is here is the part of the patch that says something the page did not say: the connector panel is titled "Connector sources (live registry)" rather than "Data sources", the paragraph above it says the routes and page sources in the ingestion panels are a different inventory and their counts do not add up to these, the licences table is titled "Source licences and terms" rather than repeating "Sources and their terms" twice, and the generated-rows line says it counts a file and says nothing about checks.

- **Where:** `frontend/pages/admin.html`
- **Proved:** not recorded in the commit
- **Commit:** `faf37ce6`

### 2026-12-26 - A card whose label cannot be read says so, instead of keeping a label nobody can see

The catalogue card's label was drawn even when the thing it labels was not there to read, so a card could carry a name for a value that had not arrived and a reader had no way to tell an empty label from an unread one. The store now checks the label it is about to print and drops it when there is nothing behind it, which is the same rule the rest of the card already follows for its figures.

- **Where:** `frontend/js/catalog-store.js`
- **Proved:** not recorded in the commit
- **Commit:** `fc2ce617`

### 2026-12-26 - An internship says how many people applied, from the rows that exist

The applicants figure on an internship was a number the page could not stand behind: it counted something adjacent to applications rather than applications, so a posting with rows read low and a posting with none could read as though it had some. The count now comes from the application rows for that posting, through one shape the API and the page both read, and the card prints what the rows say - zero included, because a posting nobody applied to is a fact a reader wants.

- **Where:** `backend/controllers/opportunities.controller.js`, `backend/lib/shapes.js`, `backend/routes/opportunities.api.routes.js`, `frontend/js/components.js` and 3 more
- **Proved:** not recorded in the commit
- **Commit:** `4ee223e9`

### 2026-12-26 - Admin console: the users figure says why it has no card, instead of drawing an empty one

The admin console's users tile printed a number with no card behind it when the read it depends on had not answered, so the figure and the panel under it disagreed about whether there was anything to show. The tile now says which read it is waiting on and that the panel is empty because of it, rather than drawing a card with nothing in it.

- **Where:** `frontend/js/admin-stats-live.js`
- **Proved:** not recorded in the commit
- **Commit:** `268950ab`

### 2026-12-26 - The follow row names which fault it was, instead of reporting all of them as unknown

data-reason said http-<status>, unreadable, or unknown - and unknown covered three different faults: the request itself failing, the sender's timeout, and the row refusing to read because it has no provider slug. Run 51958307814 showed the cost: student-follow-count:179 failed fast with data-reason=unknown and the log could not say which of the three it was, so the red had to be reasoned about instead of read.

- **Where:** `frontend/pages/student.html`, `tests/student-follow-count.spec.ts`
- **Proved:** The case that holds the read open now asserts the word: data-reason is 'timeout', not 'unknown' (tests/student-follow-count.spec.ts, 5 passed on the desktop project).
- **Commit:** `46e9fe8b`

### 2026-12-26 - The ingestion count says which inventory it counts

"19 sources" sat above a panel naming 12 connector sources, and both were right: the figure counts the ingestion inventory's sources, the panel lists the connectors. The sentence says which now, so the two numbers stop reading as a contradiction.

- **Where:** `frontend/js/admin-ingestion-routes.js`
- **Proved:** not recorded in the commit
- **Commit:** `5294cb31`

### 2026-12-26 - The KPI strip's figures reach the cards, and the labels move with them

The four quantity cards carry ids (kpi-total-courses, kpi-total-jobs, kpi-total-opps, kpi-total-providers) that no page contained, so js/admin-stats-live.js found nothing, returned on its first line, and the strip kept the export's 33,102 courses and 2,264 jobs a full load after /admin/stats had answered with the database's 32,645 and 2,266. The ids are on the cards now, and the paint carries the label with the figure: a card reading "Courses in the export" over the database's count is the fault this page exists to avoid, and fixing the number alone would have introduced it.

- **Where:** `frontend/js/admin-stats-live.js`, `frontend/pages/admin.html`
- **Proved:** not recorded in the commit
- **Commit:** `35abaf2b`
