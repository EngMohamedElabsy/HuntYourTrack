# HuntYourTrack - the five-minute demo (four surfaces)

Written against the build at `79f28d5e73c8551e1ba8801a98b0735749fe0be0` (origin/main, 11 Dec 2026),
walked end to end in lite mode on port 3103 with Chrome at 1280x720. Every step below was executed; the
times are measured, not estimated.

Four surfaces, in this order: **home**, **catalogue**, **workspace**, **employer board**. Sign-in sits
between home and the catalogue because the catalogue save has to land on the student's account for the
workspace to show it.

## The shape of the five minutes

| Beat | Clock | Surface | Measured interaction |
| --- | --- | --- | --- |
| 1. The claim and the numbers | 0:00 - 0:30 | Home | 3.0 s to paint |
| 2. Sign in as the student | 0:30 - 0:50 | Sign-in page | 0.8 s + 3.1 s |
| 3. A catalogue that says what it holds | 0:50 - 1:55 | Catalogue | 4.9 s |
| 4. The workspace that proves the claim | 1:55 - 3:05 | Workspace | 10.9 s |
| 5. Apply to the employer's posting | 3:05 - 3:50 | Workspace -> posting | 3.8 s |
| 6. The employer decides | 3:50 - 4:40 | Employer board | 8.3 s |
| 7. Close | 4:40 - 5:00 | Employer board | 0 s |

Interaction total: **about 40 seconds**. The build is not what fills five minutes; the talking is. That is
the finding that matters: nothing on this list waits on a spinner long enough to break the clock, and
nothing has to be skipped for time.

## Before the clock starts (about four minutes, once per machine)

The demo runs from `npm start` on his own laptop, not from the Pages URL: Pages serves the shipped JSON
with no API, so sign-in, the workspace and the employer board do not exist there.

1. From the current tree, with no database running:

   ```bash
   DATABASE_MODE=lite SEED_DEMO_ADMIN=true LITE_ADMIN_PASSWORD='DemoAdmin2026!' npm start
   ```

   Open <http://127.0.0.1:3000/>. Lite mode keeps its writes in `.data/lite-state.json`, so rehearsal
   postings survive a reload and a restart; delete that file for a clean rehearsal.

2. Publish the posting the student will apply to, and get it approved. This is prep, not stage time:

   - Sign in as `employer@huntyourtrack.local` / `HuntYourTrack2026!`.
   - `employer.html#post`: title **Demo - AI Engineering Internship**, location **Cairo, Egypt · Hybrid**,
     deadline 30 days out, any apply URL, one line of description. Publish. The page answers *"Sent to
     admin for approval. It appears on the jobs board once approved."*
   - Sign out, sign in as `admin@huntyourtrack.local` / `DemoAdmin2026!`, open `admin.html#approvals`,
     press **Approve permanently**. The queue goes to 0 awaiting review and the posting becomes public.

3. Sign out. Leave the browser on the home page, signed out, at 1280x720 or larger. Do not restart the
   server between here and the end: in lite mode a posting lives in the server process.

## 1. Home - the claim, then the numbers (0:00)

`http://127.0.0.1:3000/` (measured paint: 3.0 s, 3.9 s and 4.1 s in three runs)

- Read the headline out loud: **"Stop collecting courses. Start building a track."**
- Point at the four numbers under it, in this order: **10,523 courses**, **5,346 providers in the
  directory**, **31 track families**, **332 internships & programs**.
- One sentence of what a track is, in the product's own words: "a short list of real courses in the order
  to take them, and every course and posting links to its source."

Do not scroll. The map and the rows below are for after the demo.

## 2. Sign in as the student (0:30)

- Click **Sign in** in the top bar. It opens the sign-in dialog over the page (the dialog is
  `pages/auth.html?embed=1` in a frame; the same form is at <http://127.0.0.1:3000/pages/auth.html>).
- `student@huntyourtrack.local` / `HuntYourTrack2026!` (measured: 0.8 s to the form, 3.1 s from submit to
  a hydrated workspace).

Say what the guards do: every surface past this point is behind an account, and the dashboard that opens is
this student's, not a fixture.

## 3. Catalogue - a catalogue that says what it holds (0:50)

Click **Courses** in the top bar. `http://127.0.0.1:3000/pages/courses.html` (1.9 s)

1. Read the count line under FILTERS, exactly:
   **"Showing 1-24 of 10,523 records · 10,066 catalog courses + 457 added by admin"**
   (0.4 s) Set **DISCIPLINE = Programming, AI & Cybersecurity**. The line becomes
   **"Showing 1-24 of 2,015 records · 1,837 catalog courses + 178 added by admin"**.
   (1.0 s) Type **python** in the search box: **"Showing 1-24 of 153 records · 150 catalog courses + 3
   added by admin"**.
2. The point to make while those numbers move: the count is split between what the collectors found and
   what an administrator added by hand, and the split follows the filter. Nothing here is a hard-coded
   total.
3. (1.6 s) Press the bookmark on the first card. It saves to the account, not the browser: the API answers
   `count: 1`. In this run the card was **CompTIA Linux+ V8: Automation**.

## 4. The workspace - what the save was for (1:55)

Click the bookmark icon in the top bar: `student.html#saved` (1.9 s). The Saved section reads
**1 saved item / 1 application sent** (the application is the one from step 5 of the previous rehearsal;
on a clean state it is 0 until step 5 below).

1. The saved course is there, as a card with its provider. One sentence: saved items, applications and the
   CV score are the same account state everywhere, not a browser bookmark.
2. (6.1 s) Click **My Roadmap** in the left dock. Type the saved course's name into
   "Search a course to add to your roadmap": the saved course comes back from the catalog with an **Add**
   control beside it. Say the claim again here, with the picture: courses in the order you take them, and
   the joins are the student's, not ours. **Not verified by me:** the search result and its Add control are
   on the captured frame, but my automated run never pressed the right Add and never saw the box land on
   the canvas. Press it once during rehearsal and confirm the box appears before relying on this beat.
3. (2.9 s) Click **CV & ATS**, then the link to the CV match report, then **Use the built-in sample CV**.
   Read the numbers off the screen: **16 skills found**, **2,254 postings scored**, **578 postings with no
   skills data**, **10 matches shown**, **8 gaps** - and of those 8, **6 have a course in the catalog and 2
   have none**. The whole check took **171-256 ms**.
   Say the last part plainly: where the catalog has no course for a gap, the page says so instead of
   inventing one.

## 5. Apply to the employer's posting (3:05)

`internships.html`, search **Demo - AI Engineering** (2 results), open the card, press **Keep this
application in my list**, write one line of cover note, **Confirm & Submit** (3.8 s for the whole beat).
The dialog answers: **"Application recorded. Recorded on your account and listed in your student
workspace. The employer who published this posting can read it in their applicant queue."**

This is the half of the loop a judge can watch: a student action that reaches a server.

Why the words changed, if a judge asks: the dialog used to answer "Application sent" over every
application. That is true for a posting an employer published - the employer reads it in Applicant
Screening on the next screen - and it was not true for a catalogue internship, where the provider that
owns the listing has no seat in HuntYourTrack yet, so nobody but the student can read the application.
The dialog now names which of the two happened, and the control is named for what it does: it keeps the
application in the student's list. The partner's own apply link stays the primary button.

## 6. The employer decides (3:50)

Sign out (account chip, **Sign Out**), sign in as `employer@huntyourtrack.local` / `HuntYourTrack2026!`,
click **Applicant Screening** (2.5 s).

1. The matrix holds one application: the student's name, the posting, the cover note, the track, status
   **Pending**, and three decisions. Press **Shortlist** (2.4 s): the row's status becomes **Shortlisted**
   and the page says **"Decision saved on the server."**
2. (3.4 s) Click **Publish Opportunity**, fill four fields (title, location, deadline, one line of
   description) and publish: **"Sent to admin for approval. It appears on the jobs board once approved."**
   That closes the other half of the loop without spending the five minutes in the admin console.

## 7. Close (4:40)

Stay on the employer board. One sentence: what was shown is one chain - a course saved, a CV read against
the catalog, a posting published, an application recorded, a decision saved - and every arrow in it is a
row on the server.

## Numbers, and where each one comes from

| Number | Source |
| --- | --- |
| 10,523 records / 10,066 catalog + 457 admin | the catalogue's own count line, and `frontend/data/counts.json` (`courses: 10066`, generated 2026-12-11) |
| 2,015 / 1,837 + 178 after the discipline filter | the count line after the filter |
| 153 / 150 + 3 after searching `python` | the count line after the search |
| 16 skills, 2,254 postings scored, 578 with no skills data, 10 matches, 8 gaps (6 with a course, 2 without) | the CV match report's own "What the check did" log |
| 10,523 courses, 5,346 providers, 31 track families, 332 internships | the home page's stat strip |
| 1 saved item, 1 application sent | the workspace Saved header |

If a number has moved by the morning of the demo, read it off the screen instead of the script. Every
figure above is printed by the app itself, so the app is the authority.

## What not to show, and why

1. **The Applicant Screening counters.** After a decision is recorded the row says "Shortlisted" and
   "Decision saved on the server", but the two chips above it still read **"Nothing waiting"** and
   **"Nothing decided"**. Do not read those chips out loud; the row is the truth.
2. **The console.** The workspace fires `GET /api/v1/opportunities?all=1` and the API answers **400**
   (the parameter is only supported on courses and providers). It is invisible on screen; do not open
   DevTools.
3. **The Publish Opportunity intro paragraph** says "On the deployed site, which has no server, an approved
   posting appears in this browser's catalog and nowhere else." That sentence is about the static host and
   is wrong in a local server demo. Do not read it; scroll past it or talk over it.
4. **Admin console, providers, jobs, search page, dark mode, the roadmap's free-canvas drawing.** All work;
   none fit five minutes.
5. **A CV from disk.** The upload path opens an operating-system file dialog. Use the built-in sample CV.

## If something goes wrong

- Nothing on screen after sign-in: the page is guarded and sent you to `auth.html`; sign in again.
- The posting is not in the internships search: it was never approved (step 2 of the pre-flight), or the
  server was restarted and the lite state was recreated. Re-run the pre-flight.
- The catalogue count line mentions "6,000 of them": that is an old checkout, not this build. Stop and
  restart from the current folder.

## How this was measured

Lite mode on port 3103 (`DATABASE_MODE=lite PORT=3103 node backend/server.js`), Chrome via Playwright at
1280x720, every step driven by clicking the same controls a person clicks. Times are wall clock from the
action to the visible result (the count line changing, the card appearing, the confirmation dialog). The
run was split across two sessions because a single session outlives the tool's execution limit; the
pre-flight state (posting published and approved, course saved) carried over between them through
`.data/lite-state.json`. The header sign-in dialog was confirmed on screen but not driven end to end, so
the sign-in timing above is measured on `pages/auth.html`, which is the same form the dialog embeds. The
roadmap Add is the one beat whose final state I did not see; the rest were confirmed by reading the result
off the page.
