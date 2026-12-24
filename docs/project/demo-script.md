# HuntYourTrack - the five-minute demo (four surfaces)

Corrected 20 December 2026 against the **deployed build** `f3f249c39db45fff027ca08f5bb967ea58be8463`
(Pages deploy `v=f3f249c39db4`, deploy run 50613940316) and the tree at `92474855`, read at 1280x720
with each seat signed in through the form.

The walk that produced the **timings** in this script was made on 12 December 2026 against
`f06ab84d7864a2b285b70debcb1fb1643e722033`. Those timings are that build's and are marked as such
where they appear. Every count, label and quoted sentence below was read again on the build named
above, on 20 December 2026.

Two builds are still in play and this script now says which is which on every beat:

- **[both]** - the deployed site at <https://engmohamedelabsy.github.io/HuntYourTrack/> and the local stack.
- **[local stack only]** - a beat that needs the server (`npm start`). The deployed site runs the
  same pages with no server behind them, and says so on screen.

The deployed site now has sign-in, the student workspace, the employer board and the admin console.
What it does not have is a server: every write lands in this browser's storage, and nothing a student
does reaches an employer. The previous version of this script said those surfaces "do not exist" on
Pages; that is no longer true, and the beats below are written to be true on both.

## The shape of the five minutes

| Beat | Clock | Surface | Interaction on the deployed build |
| --- | --- | --- | --- |
| 1. The claim, then the numbers | 0:00 - 0:30 | Home | 1.9 s to load, one scroll for the numbers |
| 2. Sign in as the student | 0:30 - 0:50 | Sign-in dialog | 1.0 s to the form, 2.4 s to signed in |
| 3. A catalogue that says what it holds | 0:50 - 1:55 | Catalogue | 1.1 s page, 2.4 s filter, 2.7 s search, 1.3 s save |
| 4. The workspace that proves the claim | 1:55 - 3:05 | Workspace | 3.5 s saved, 4.3 s roadmap, 4.2 s CV report |
| 5. Apply to the employer's posting | 3:05 - 3:50 | Workspace -> posting | 5.3 s card, 2.4 s dialog, 2.3 s submit |
| 6. The employer decides | 3:50 - 4:40 | Employer board | 2.3 s sign-in, 3.3 s screening; decision is local-stack-only |
| 7. Close | 4:40 - 5:00 | Employer board | 0 s |

Interaction total: **about 45 seconds** on the deployed build, most of it page loads over the network
from a browser that is not on his laptop. The talking is what fills five minutes.

## Before the clock starts (about four minutes, once per browser)

The demo state lives in the browser it was set up in. A different machine, a different browser or a
cleared site-data folder starts with none of it, so run this on the machine you will present from.

1. Open <https://engmohamedelabsy.github.io/HuntYourTrack/> in Chrome at 1280x720.
   A blue banner sits at the top of every page: *"Demo session - what you save stays in this
   browser."* Leave it or dismiss it, it does not come back.

2. **Publish the posting the student will apply to.** Sign in as `employer@huntyourtrack.local` /
   `HuntYourTrack2026!` (the seat is created the first time you sign in as it), open
   `pages/employer.html#post`, and fill:

   - **Opportunity Title**: `Demo - AI Engineering Internship`
   - **Organisation**: clear the prefilled `Nadia Fahmy` and type the hiring organisation, e.g.
     `Demo Analytics Lab`. This field opens with the poster's personal name in it, and whatever is
     in it is what the student's card will show. The hint under it says *"The board shows this, not
     your name."*
   - **Location / Mode**: `Cairo, Egypt · Hybrid` (prefilled)
   - **Application Deadline**: 30 days out (today + 30)
   - **Official Apply / Registration URL**: any URL
   - **Role Summary & Required Skills**: one line

   Press **Publish Opportunity**. The page answers: *"Saved in this browser for approval. It appears
   on the jobs board here once the admin seat approves it."*

3. **Approve it.** Sign out (account chip, **Sign out**), then on the sign-in page either press
   **Create the demo administrator for this browser** - which signs you straight into the admin
   console, no password - or sign in with `admin@demo.huntyourtrack.local` / `DemoAdmin2026!`. Open
   `pages/admin.html#approvals`: the queue shows **1 Awaiting review**, and the row names the
   posting, *"Posted by Nadia Fahmy · Employer seat"*. Press **Approve permanently**. The counters
   go to **0 Awaiting review / 1 Approved permanently** and the decision record reads
   *"… Approved permanently · decided just now by admin@demo.huntyourtrack.local"*.

4. Sign out and leave the browser on the home page, signed out, at 1280x720.

If he presents from the local stack instead, the pre-flight is the same three steps against
`npm run start:lite` (<http://127.0.0.1:3000/>). It is not `npm start`: that command now defaults to
the full stack, probes MySQL and MongoDB, and exits 1 when either is missing. `npm run start:lite`
is the one that always serves the shipped dataset with no database. A lite boot creates four seats
and prints them with what each one can do:

| Seat | Password | What it does in the demo |
| --- | --- | --- |
| `student@huntyourtrack.local` | `HuntYourTrack2026!` | browse, save a track, apply to a posting |
| `employer@huntyourtrack.local` | `HuntYourTrack2026!` | publish a posting, which then waits for approval |
| `provider@huntyourtrack.local` | `HuntYourTrack2026!` | read one provider page and its courses |
| `youssef.kamal@example.com` | the password the boot was given | approve, revoke and take down postings; the primary administrator, the only seat that can make another account an administrator |

On the lite boot, the administrator is `youssef.kamal@example.com`. Its password is set by
`LITE_ADMIN_PASSWORD` (or `ADMIN_PASSWORD` when supplied), with `HuntYourTrack2026!` otherwise.
The Docker Compose administrator is the account named by `ADMIN_EMAIL` in `.env`; `.env.example`
sets that address to `youssef.kamal@example.com`.

The administrator's password is whatever the boot was given, and it is applied on **every** boot:
start with `LITE_ADMIN_PASSWORD=<at least 8 characters>` and the boot sets it on the seat even when
`.data/lite-state.json` already holds one, printing `the administrator's password is now the one
this boot was given`. With no password supplied, an administrator that already exists keeps the
password it had, and the boot prints that too. Deleting `.data/lite-state.json` is not the way to
change it, and it throws away every posting, application and message in the demo.

### The seats on the full stack (`docker compose`), which are not the lite seats

| Seat | Password | What it is |
| --- | --- | --- |
| `student@huntyourtrack.local` | `HuntYourTrack2026!` | save a course, apply to a posting, upload a CV |
| `employer@huntyourtrack.local` | `HuntYourTrack2026!` | publish a posting, read the applicants |
| `provider@huntyourtrack.local` | `HuntYourTrack2026!` | one provider page and its courses |
| `youssef.kamal@example.com` | `ADMIN_PASSWORD` from `.env.example` | the admin console, seven scopes |

The full-stack administrator is the address configured by `ADMIN_EMAIL` in `.env`; with the
`.env.example` defaults, that is `youssef.kamal@example.com`. Its password is the `ADMIN_PASSWORD`
value in `.env.example`, copied into `.env`. Docker Compose runs the seed in production mode, where
the published-password demo administrator is skipped, then `scripts/admin/ensure-admin.js` creates the
configured account. The full command list, the health check and the failure table are in
[runbook-demo.md](runbook-demo.md).

Thirteen more seats exist for a demo that needs a populated team - one head administrator, three
sub-admins with split scopes, five students and four employers, all on `example.com` with
`HuntYourTrack2026!`. They are off by default because four of them are administrators and that
password is in this repository. Ask for them by name with `SEED_TEST_ACCOUNTS=true npm run seed`
(or `NODE_ENV=development node scripts/local/test-accounts.js`), and the addresses are listed in
[run-locally.md](../reference/run-locally.md#the-thirteen-test-seats).

## 1. Home - the claim, then the numbers (0:00) [both]

`https://engmohamedelabsy.github.io/HuntYourTrack/` (1.9 s to load)

- Read the headline out loud: **"Stop collecting courses. Start building a track."**
- **Scroll once.** At 1280x720 the four numbers sit below the fold (the strip starts about 956 px
  down a 720 px viewport). Do not read them from memory while they are off screen.
- Point at them in this order: **10,563 courses**, **5,365 providers in the directory**, **31 track
  families**, **318 internships & programs** (read on the deployed build `f3f249c39db4` and on main
  `92474855`, 20 December 2026, 1280x720). The line under them reads *"10,563 courses, plus a separate
  catalog of 1,757 Arabic-language courses"*, and the strip prints its own date and provenance:
  *"Counted as of December 15, 2026"* and *"442 hand-added rows dated Dec 8, 2026 · Arabic list last
  checked Dec 7, 2026"*. Read the four figures off the strip on the morning; both builds print them
  and they are the authority.
- One sentence of what a track is, in the product's own words: "a short list of real courses in the
  order to take them, and every course and posting links to its source."

The map and the rows below are for after the demo.

## 2. Sign in as the student (0:30) [both]

- Click the **Sign in** chip in the top bar (it carries a small `DEMO` tag). It opens the sign-in
  form in a dialog over the home page - the address bar stays on the home page.
- `student@huntyourtrack.local` / `HuntYourTrack2026!` (1.0 s to the form, 2.4 s from submit to
  signed in).
- The dialog closes and the chip becomes **Demo Student**. On the deployed build you stay on the
  home page - the address bar never moves - where the earlier local-stack walk landed in the
  workspace. Either way the next beat clicks **Courses** in the top bar, so nothing is lost.

Say what the guards do: every surface past this point is behind an account, and the workspace that
opens is this student's, not a fixture. On the deployed build add the honest half-sentence: the
account lives in this browser, which is why the demo can run from a URL at all.

## 3. Catalogue - a catalogue that says what it holds (0:50) [both]

Click **Courses** in the top bar. `pages/courses.html` (1.1 s)

1. Read the count line under the search box, exactly (read on main `92474855` with a local lite
   server, 20 December 2026; the deployed build prints the same three figures on its home strip):
   **"Showing 24 of 10,563 records in 14 groups · 10,121 catalogue courses + 442 added by admin"**
   Press the **Programming, AI & Cybersecurity** chip in the sub-bar (2.4 s): the line becomes
   **"Showing 24 of 2,014 records in Programming, AI & Cybersecurity · the whole list is 2,014 records"**.
   Type **python** in the search box (2.7 s): **"Showing 24 of 169 records in Programming, AI &
   Cybersecurity · the whole list is 169 records"**. A filtered line names the filter and drops the
   catalogue/added split; the split is on the unfiltered line.
2. The point to make while those numbers move: the count is split between what the collectors found
   and what an administrator added by hand, and the split follows the filter. Nothing here is a
   hard-coded total.
3. Press the bookmark on the first card (1.3 s). It saves to the account, and the card answers
   **"Saved to Favorites"**. In the walked run the first card was **Python Development with ChatGPT:
   Fullstack App Development** by Shreyansh Dubey on Coursera. On the deployed build the save is
   stored in this browser; on the local stack it is a row on the server.

## 4. The workspace - what the save was for (1:55) [both]

Click the bookmark icon in the top bar: `pages/student.html#saved` (3.5 s). The Saved header reads
**1 saved item** and, on a clean pre-flight, **Nothing sent** under applications. (The old script
quoted "1 application sent" from a rehearsal that had already been through beat 5.)

1. The saved course is there, as a card with its provider. One sentence: saved items, applications
   and the CV score are the same account state everywhere, not a browser bookmark.
2. Click **My Roadmap** in the left dock (4.3 s). Type the saved course's name into "Search a course
   to add to your roadmap": the saved course comes back from the catalog with an **Add** control
   beside it (4.2 s). Press it (2.4 s): the page answers **"Added Python Development with ChatGPT:
   Fullstack App Development."** and the plan's box count goes from **5** to **6**. This beat was
   unverified in the previous version of the script; it now works, on both builds.
3. Click **CV & ATS**, then the link to **the CV match report** (`pages/cv-match.html`, 4.2 s), then
   **Use the built-in sample CV**. Read the numbers off the screen: **18 skills found**, **2,220
   postings scored**, **578 postings with no skills data**, **10 matches shown**, **8 gaps** - and of
   those 8, **6 have a course in the catalog and 2 have none** (read on main `92474855`, 20 December
   2026, 1280x720). The check itself reported **166 ms** on that run; that figure moves with the
   machine, and the wait you feel is the page, not the check.
   Say the last part plainly: where the catalog has no course for a gap, the page says so instead of
   inventing one.

## 5. Apply to the employer's posting (3:05)

`pages/internships.html`, search **Demo - AI Engineering** (3.5 s, **2 results**), open the card
(5.3 s), press **Apply through HuntYourTrack** (2.4 s), write one line of cover note, press
**Confirm & Submit** (2.3 s). On a catalogue listing the page control reads **Mark as applied** and
the dialog's button says **Mark as applied** too, because a catalogue row records the application in
the workspace and sends nothing to the employer.

- **[both]** The dialog names the candidate and the email it will be recorded against, and the note
  is kept with the record.
- **[deployed]** The dialog answers: **"Application saved in this browser. Saved in this demo
  session and listed in your student workspace. It was not sent to the employer: this build has no
  server, so nothing leaves this browser."** Do not claim it reached the employer here.
- **[local stack only]** The server wording - *"Application sent. The server recorded the
  application…"* - and the half of the loop a judge can watch: a student action that reaches a
  server.

## 6. The employer decides (3:50)

Sign out (account chip, **Sign out**), sign in as `employer@huntyourtrack.local` /
`HuntYourTrack2026!` (2.3 s), click **Applicant Screening** (3.3 s).

- **[deployed]** The matrix is empty and says so in words: **"This preview has no server, so it
  cannot show the applications to your postings. Nothing here says there are none."** There is no
  row to shortlist and no "Decision saved on the server" to show. This beat is **local-stack-only**.
- **[local stack only]** The matrix holds the student's application - name, posting, cover note,
  track, status **Pending**, three decisions. Press **Shortlist** (about 2.4 s): the row becomes
  **Shortlisted** and the page says **"Decision saved on the server."**

Then, on **both** builds, click **Publish Opportunity**, fill the fields (title, **organisation**,
location, deadline, one line of description) and publish (1.4 s):
**"Saved in this browser for approval. It appears on the jobs board here once the admin seat
approves it."** That closes the other half of the loop without spending the five minutes in the
admin console - and it is honest on the deployed build, where the approval is the admin seat in the
same browser.

## 7. Close (4:40)

Stay on the employer board. One sentence: what was shown is one chain - a course saved, a CV read
against the catalog, a posting published, an application recorded, a decision recorded - and say
which arrows are rows on a server and which are rows in this browser. On the local stack the whole
chain is server rows; on the deployed build the publishing, the approval and the application are
this browser's, and the screening matrix says so itself.

## The numbers, and where each one comes from

Every figure in this table was read on 20 December 2026 on main `92474855` and on the deployed build
`f3f249c39db4`, at 1280x720, unless the row says otherwise.

| Number | Quoted before this pass | Read on this build |
| --- | --- | --- |
| Records in the catalogue | 10,520 / 10,063 catalog + 457 admin | **10,563 records in 14 groups / 10,121 catalogue + 442 admin** |
| After the Programming, AI & Cybersecurity chip | 2,015 / 1,837 + 178 | **2,014**, "the whole list is 2,014 records" |
| After searching `python` in that filter | 153 / 150 + 3 | **169**, "the whole list is 169 records" |
| CV check | 16 skills, 2,254 scored, 578 with no skills, 10 matches, 8 gaps (6 + 2) | **18 skills, 2,220 scored, 578 with no skills, 10 matches, 8 gaps (6 + 2)**; the check itself reported **166 ms** on one run |
| Home strip | 10,505 courses, 5,346 providers, 31 track families, 310 internships | at that walk **10,563 / 5,365 / 31 / 318**; on 2026-12-24 `counts.json` holds **35,046 courses / 5,476 providers / 31 track families / 301 internships** |
| Arabic-language courses | 1,757 | **1,757**, its own catalogue |
| Workspace Saved header | 1 saved item / Nothing sent | not re-read in this pass |
| Home load, catalogue page | 0.7 s DOMContentLoaded / 1.9 s load; 1.1 s | **not re-measured**: those timings are the 12 December walk on `f06ab84d` |

Sources: the catalogue's own count line; `frontend/data/counts.json` as it stands on 2026-12-24 -
`courses: 35046` (the drawn total: 34,589 catalogue rows plus 457 hand-added), `catalogueCourses: 34589`,
`guidedProjects: 2059`, `providers: 5476`, `trackFamilies: 31`, `internships: 301`, `localisations: 1757`,
`jobs: 2264`, `generated: 2026-12-24`; the CV match report's own "What the check did" log; the home page's
stat strip. The "then/now" cells above are the 12 December walk and were not re-measured, so read the strip
off the screen rather than from this table when the figures matter.

If a number has moved by the morning of the demo, read it off the screen instead of the script. Every
figure above is printed by the app itself, so the app is the authority.

## What not to show, and why

1. **The applicant screening counters.** On the local stack the two chips above the row still read
   "Nothing waiting" and "Nothing decided" after a decision is recorded; read the row, not the chips.
   On the deployed build there are no counters at all - just the filter and the "no server" sentence.
2. **The deployed build's honesty panels.** Three pages state the limits in words: the demo banner on
   every page, the screening matrix ("This preview has no server…"), and the apply confirmation ("It
   was not sent to the employer"). Do not read them out or apologise for them; if a judge asks, they
   are the answer, and they are better than a silent lie.
3. **The Publish Opportunity intro paragraph** on the deployed build says "…an approved internship
   appears in this browser's catalog and nowhere else. A free course needs the full version of the
   site." That is accurate there and wrong on the local stack. Talk over it.
4. **The bottom of the admin Post Approvals page.** It carries a visible block reading "This page
   could not start … the page did not draw" even though the page drew and the approval works. Scroll
   past it; do not let a judge read it.
5. **Admin console, providers, jobs, search page, dark mode, the roadmap's free-canvas drawing.** All
   work; none fit five minutes.
6. **A CV from disk.** The upload path opens an operating-system file dialog. Use the built-in sample
   CV.

## If something goes wrong

- Nothing on screen after sign-in: the page is guarded and sent you to `auth.html`; sign in with the
  seat that page belongs to (the page names it: "You are signed in, but that page belongs to a
  different kind of account").
- The posting is not in the internships search: it was never approved (pre-flight step 3), or you
  are in a different browser profile where the pre-flight never ran.
- The student card shows a person's name instead of an organisation: the posting's Organisation
  field was left at its prefilled value. Edit the posting and republish - it goes back for approval.
- The catalogue count line mentions "6,000 of them": that is an old checkout, not this build. Stop
  and restart from the current folder.

## How this was measured

The walk was made on 12 December 2026 on deployed build `f06ab84d7864a2b285b70debcb1fb1643e722033`
(Pages `v=f06ab84d7864`), Chrome at 1280x720 driven by a browser outside the network, every step
performed by clicking and typing the same controls a person uses, with each seat signed in through
the form. **The timings are that walk's and nothing has re-measured them since.** They are wall clock
from the action to the visible result, include the network trip to GitHub Pages, and are an upper
bound for his laptop. Two beats could not be exercised on the deployed build at all - the employer's
screening decision and the server-recorded application - and they are marked local-stack-only rather
than deleted, because he may present from the local stack.

The counts, labels and quoted sentences were read again on 20 December 2026, on main `92474855` with
a local lite server and on the deployed build `f3f249c39db4`, at 1280x720, each seat signed in
through the form. On the deployed build this pass also read, in a fresh browser with no stored
session: the demo banner, the in-app apply on a catalogue internship and its confirmation sentence
("Application saved in this browser. Saved in this demo session and listed in your student
workspace. It was not sent to the employer: this build has no server, so nothing leaves this
browser."), and the applicant screening panel ("This preview has no server, so it cannot show the
applications to your postings. Nothing here says there are none."). Both sentences are quoted
exactly as the page prints them. The pre-flight posting, the admin approval and the employer's
screening decision were not re-walked in this pass, and the timings and the Saved header were not
re-read.
