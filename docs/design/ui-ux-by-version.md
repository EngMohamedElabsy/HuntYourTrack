# UI/UX by version: what was drawn, what shipped, what is still owed

This file holds the design work in one place, with the pictures inside it rather than described. It is
organised by version: what the design was, what the build made of it, and what is still owed.

Three sources, and each row says which one it comes from:

- the drawings: six frames exported at 2x from the Figma canvas on 2 November 2026, before the build
  existed ([versions/v00-2026-11-02-figma-designs](versions/v00-2026-11-02-figma-designs/README.md));
- the captures: stills of the running product on 10 to 14 December 2026
  ([V8](versions/v08-2026-12-10-build-frames/README.md), [V10](versions/v10-2026-12-13-states-and-audit/README.md));
- the shipped pages: the frontend in this repository, which is what a visitor meets today.

Where a drawing and the shipped page disagree, the disagreement is named rather than smoothed over. A
drawing is not a requirement: some of what the frames show was withdrawn on purpose, and this file says
which.

## The canvas, and what is left of it

The design work was drawn on two Figma files. Both are recorded here by link and by key, and both were
opened on 23 December 2026 to see what answers today.

| File | Link | Key | State on 23 December 2026 |
| --- | --- | --- | --- |
| HuntYourTrack - UI UX Wireframes & Mockups | https://www.figma.com/design/1IRQUalpMLnDsrWdByB0uW | 1IRQUalpMLnDsrWdByB0uW | private: does not open to a viewer who is not its owner |
| HuntYourTrack - System State & Lifecycle Diagram | https://www.figma.com/board/LZD5TcXR4hOkupzCyXfzoq | LZD5TcXR4hOkupzCyXfzoq | opens, view only |

The design file does not open to anyone but its owner, and this record should not overstate why. On 23
December 2026 the link answered "we couldn't find that one: this file may have been deleted, moved, or made
unavailable", and the embed viewer, which is the other way in, answered the same. That is the answer Figma
gives both to a file that is gone and to a private file that has not been shared with the viewer, and the
session that asked was not the owner's, so the answer does not settle which of the two it is. What it does
settle is the practical point: those frames cannot be read from here, and the note that recorded a sign-up
wall on 16 December 2026 is out of date either way.

Only the owner can say which it is. If the file is private and still there, its fourteen unexported frames
can be exported from his own copy while it exists, which is the one route that depends on nobody else.

The FigJam board still opens. It is one page, view only, a state and lifecycle flow: a landing state
opening into a register and login state, then two lanes, student (dashboard, track, opportunities,
certificates) and admin (dashboard, governance), meeting at employment, then dashboard and certificates
again. A capture of it as it opened is [figjam-board-2026-12-23.png](figjam-board-2026-12-23.png).

What survives as design images is the six exported frames, and they are the only copy: they are
committed at 2x in [versions/v00-2026-11-02-figma-designs](versions/v00-2026-11-02-figma-designs/), byte
for byte as they were exported (`26024c71`, and unchanged in the tree today). Fourteen of the twenty
frames were never exported and cannot now be captured. [figma-frames.md](figma-frames.md) records all
twenty by name, with the page each one became and how firm that pairing is.

## The versions at a glance

| Version | Date | What it holds | Where it came from |
| --- | --- | --- | --- |
| V0 | 2 November 2026 | six frames, one per screen: landing, authentication, student, employer, admin, mobile | drawn on the Figma canvas, before the build |
| V8 | 10 to 13 December 2026 | eight page captures of the built product, two of them admin catalogue states | the running build |
| V10 | 13 to 14 December 2026 | the 404 pages, the signed-in and signed-out states, ten copy and layout audit frames | the running build |

## V0, 2 November 2026: the design before the build

Six frames at 2880 by 1800, exported at 2x. They are the whole of what was drawn that still exists as a
picture. The design language is the one the build kept: indigo on a soft paper background in light, deep
navy in dark, one rounded card holding each job, Poppins for headings.

### Frame 01, Landing_Page_Desktop

![Frame 01, the landing page as drawn](versions/v00-2026-11-02-figma-designs/01_Landing_Page_Desktop.png)

What the design was. A light landing page. The top bar carries the wordmark with a two line tagline
("Damanhour University, Career Roadmap & Internship Matching Platform"), five named destinations (Career
Tracks, Internships & Courses, Track Hunter Radar, How It Works, For Employers), a Ctrl+K quick search
pill, a language toggle, a theme toggle and one filled call to action, Enter Platform. The hero holds a
"Graduation Project 2026" badge, the headline "Hunt Your Tech Track, Build Your Skill Network & Excel", a
paragraph naming four faculties, a rotating "Hunting verified corporate internships" chip, three buttons
(Explore Tracks, Browse Internships, Quick Search Ctrl+K), and a strip of four proof numbers: 1,420+
enrolled students, 85+ corporate partners, 94.2% AI match precision, 100% milestone tracking. Below it,
a section headed "Track Hunter Interactive Radar".

What shipped. [frontend/index.html](../../frontend/index.html). The page kept the structure and changed
almost every word: the headline is now "Stop collecting courses. Start building a track.", the five named
destinations became six plain ones (Home, Courses, Internships, Jobs, Roadmap, Providers) plus Sign In,
the quick search survived as `hunter-quick-search`, and the radar section survived as
`hunter-radar-section`. The three hero buttons became the hero holds and the quick search.

Still owed. The four proof numbers are not on the page and cannot be: none of 1,420, 85+, 94.2% or 100%
appears in the shipped file, because a number on a page has to come from data the page holds. That leaves
the landing with no proof at all, which is a decision to make rather than a gap to fill: either a number
the page can derive, or no number. The language toggle is gone with the Arabic UI, and "For Employers"
became a section lower down.

### Frame 02, Authentication_Portal

![Frame 02, the sign in page as drawn](versions/v00-2026-11-02-figma-designs/02_Authentication_Portal.png)

What the design was. One wide card on a dark page, split in two. The left half is an indigo panel with the
badge, the wordmark, the platform paragraph, three bullet points (AI driven alignment, verified corporate
internships, milestone tracking with faculty credit endorsement) and a footer crediting the department
and the lead engineer. The right half is the form: Sign In and Create New Account as a two tab switch, an
outlined "Academic Jury & Evaluation Access" button, University Email, Password with a reveal control, and
one filled Enter Platform button.

What shipped. [frontend/pages/auth.html](../../frontend/pages/auth.html). The split card, the two tabs
(`btn-login`, `btn-signup`), the email and password fields with the reveal control and the submit button
are all there, and the page grew a password reset panel (`forgot-open-btn` to `forgot-send-btn`) and a
sign-up form with name, email, password, confirmation, role and level.

Still owed. Two things from the frame have no counterpart in the shipped page: the "Academic Jury &
Evaluation Access" entry, which was how the project was handed to a judge, and the credit line in the
brand panel. Neither string appears anywhere in the frontend.

### Frame 03, Student_Career_Hub

![Frame 03, the student workspace as drawn](versions/v00-2026-11-02-figma-designs/03_Student_Career_Hub.png)

What the design was. A dark workspace. The top bar carries the wordmark, Explore Home, Internships &
Courses, a language toggle, a theme toggle, an "Enrolled Student" chip and Sign Out. Under it a wide
indigo banner greets the student by name, with a green Sync AI Roadmap button. Then three stat cards:
Academic Match Rate 94% with its track name, Active Applications 3 with a breakdown, Completed Milestones
8 of 12 with a progress line. Then one card headed Academic Specialization & Faculty Identity, holding two
selects (faculty, department), a Save & Update Track button and a status pill, and under them a dashed
upload box for a CV.

What shipped. [frontend/pages/student.html](../../frontend/pages/student.html). The greeting banner, the
stat row and the CV upload all shipped, with different contents. The heading is "Where you are, and what
is next". The stat row is four cards, not three, and every one of them is counted rather than invented:
Saved Items, Applications Recorded, Completed Certificates, and an ATS score that shows a dash until a CV
has been scored. The CV card is a real upload and check flow (`cv-upload-card`, `cv-choose-btn`,
`cv-save-status`). The page also grew sections the frame does not have: My Roadmap, CV & ATS Scoring,
Achievements & Certificates, Saved, Messages, Following.

Still owed. The faculty and department picker with Save & Update Track is not on the student page, and
neither is the Sync AI Roadmap action. Faculty appears in the page as text, not as a control.

### Frame 04, Employer_Opportunities_Manager

![Frame 04, the employer workspace as drawn](versions/v00-2026-11-02-figma-designs/04_Employer_Opportunities_Manager.png)

What the design was. A light workspace, drawn right to left in Arabic with the English names kept in
brackets. The top bar carries an exit button, a theme toggle, three destinations (main portal, applicant
review with a count of 5, post a new internship), an active "board" tab, and the wordmark with an
"Employer & Partner Workspace" line. Three stat cards: 3 shortlisted at High Match above 85%, 91
applications, 3 active postings. Then two cards side by side: a top candidate alert list with three named
candidates, each with a match percentage ring and a Review button, and a "Your Postings" card listing four
internships with applicant counts and tag chips (track, paid or free, one marked Closed), plus an add
button.

What shipped. [frontend/pages/employer.html](../../frontend/pages/employer.html). The workspace is there
and is called the Employer Hiring Hub. The stat row is four counted cards: Live postings, Applications,
To review, Postings in review. The applicant screening matrix (`emp-board-card`), the postings strip with
search, filter, tabs and CSV export (`emp-strip-postings`), the team and invitations card, and the
organization profile all shipped. The interface is English, since the Arabic UI was dropped on 13
December 2026.

Still owed. Three elements of the frame are not on the page, and they are not equal work. The High Match
stat and the top candidate alert list both need a score the page does not hold, so printing either would
be the same fault the catalogue was cleared of today: a number nobody can derive. The third, the postings
card as a card, is buildable from data the page already has. So the honest list is one buildable item and
two that need a data decision first.

### Frame 05, Admin_Governance_Console

![Frame 05, the admin console as drawn](versions/v00-2026-11-02-figma-designs/05_Admin_Governance_Console.png)

What the design was. A dark console with an "Admin Workspace" chip in the top bar, three tabs (Platform
Home, Admin Console, Sprint Board) and the signed-in administrator named with an email. The page is headed
"Executive Control Center" with a governance subtitle, then four cards: registered students 1,420,
accredited employers 83, pending verifications 3, and an AI engine card at 99.8% with a note about active
matches. Then a three way switch (User Management as a data table, Corporate Accreditation Queue with a
count of 3, Platform Configuration), a search box, four role filters, and a table of ID, user and email,
role, affiliation, account status and one action per row, Suspend.

What shipped. [frontend/pages/admin.html](../../frontend/pages/admin.html). The console shipped as
sections behind the dock rather than as three tabs: People & Access, Catalog & Providers, Tests, System
health, Postings, Data pipeline, Post Approvals, reported course moderation, notifications, and settings.
The user table shipped with search, sort, status and role filters, pagination and a source line
(`admin-users-tbody`, `admin-users-count`, `admin-users-pagination`). The KPI cards shipped as a component
(`hyt-kpi8`) that shows a loading state until its numbers are read.

Still owed. The "Executive Control Center" heading, the three tab structure with the accreditation queue
as a tab, and the four headline numbers as drawn. The numbers are owed the same way the landing's were: a
console may print a number it can count, and nothing else.

### Frame 06, Mobile_Responsive_Experience

![Frame 06, the landing page at phone width as drawn](versions/v00-2026-11-02-figma-designs/06_Mobile_Responsive_Experience.png)

What the design was. The landing page stacked at phone width: wordmark with the three line tagline and a
hamburger, the graduation badge, the headline across four lines, the paragraph, and the buttons stacked
full width.

What shipped. The responsive rules in [frontend/css](../../frontend/css), and the phone captures in V8
and V10 below.

Still owed. Nothing that is not also true of frame 01. The phone header uses the dock rather than a
hamburger, which is the shell's answer to the same problem.

## V8, 10 to 13 December 2026: what the build became

Eight captures of the running product, in the order a visitor meets them. Captions are the ones their own
README gives, since these are captures and not drawings.

| The landing page as built | The course catalogue |
| --- | --- |
| ![landing](versions/v08-2026-12-10-build-frames/01-landing.png) | ![catalogue](versions/v08-2026-12-10-build-frames/02-catalogue.png) |
| landing, and the catalogue | |
| ![student](versions/v08-2026-12-10-build-frames/03-student.png) | ![employer](versions/v08-2026-12-10-build-frames/04-employer.png) |
| the student workspace, and the employer workspace | |
| ![admin](versions/v08-2026-12-10-build-frames/05-admin.png) | ![mobile](versions/v08-2026-12-10-build-frames/06-mobile.png) |
| the admin console, and a phone width capture | |
| ![filters](versions/v08-2026-12-10-build-frames/07-admin-catalog-filters.png) | ![scrolled](versions/v08-2026-12-10-build-frames/08-admin-catalog-scroll.png) |
| the admin catalogue with its filters open, and the same catalogue scrolled | |

These are 10 to 13 December 2026 and nothing regenerates them. Read a detail here as that day's state.

## V10, 13 to 14 December 2026: states, and the frames an audit argued from

The states that are easy to get wrong, then the frames the copy and layout audit cited. Each audit frame
is named after the issue that produced it.

| The 404 page at the site root | The same page under a project path prefix |
| --- | --- |
| ![404 root](versions/v10-2026-12-13-states-and-audit/404-root.png) | ![404 prefix](versions/v10-2026-12-13-states-and-audit/404-prefix.png) |
| the 404 page, and the same page under a path prefix | |
| ![signed out](versions/v10-2026-12-13-states-and-audit/for-you-signed-out.png) | ![sign in](versions/v10-2026-12-13-states-and-audit/for-you-sign-in.png) |
| For you with nobody signed in, and what its Sign in button opens | |

The audit frames, ten of them:

| Frame | What it is evidence for |
| --- | --- |
| ![US1350](versions/v10-2026-12-13-states-and-audit/audit/US1350-home-cta-390.png) | the home call to action at 390 |
| ![US1353](versions/v10-2026-12-13-states-and-audit/audit/US1353-dock-390.png) | the dock at 390 |
| ![US1354](versions/v10-2026-12-13-states-and-audit/audit/US1354-students-empty-once.png) | the students list saying empty once |
| ![US1359](versions/v10-2026-12-13-states-and-audit/audit/US1359-achievements-legend.png) | the achievements legend |
| ![US1361](versions/v10-2026-12-13-states-and-audit/audit/US1361-saved-strip-390.png) | the saved strip at 390 |
| ![copyB empty](versions/v10-2026-12-13-states-and-audit/audit/copyB-achievements-empty.png) | achievements, empty copy |
| ![copyB hints](versions/v10-2026-12-13-states-and-audit/audit/copyB-achievements-hints.png) | achievements, hints copy |
| ![copyC globe](versions/v10-2026-12-13-states-and-audit/audit/copyC-globe-hint.png) | the globe hint |
| ![copyC jobs](versions/v10-2026-12-13-states-and-audit/audit/copyC-jobs-header.png) | the jobs header |
| ![copyD students](versions/v10-2026-12-13-states-and-audit/audit/copyD-students-empty.png) | the students empty copy |

## What is still owed, in one list

Every row was checked against the shipped page on 23 December 2026, not remembered from the frame.

| Screen | Owed | What it needs |
| --- | --- | --- |
| Landing | no proof numbers at all, after the four drawn ones were withdrawn | a number the page can derive, or the decision to carry none |
| Authentication | the "Academic Jury & Evaluation Access" entry | a decision: it existed for judging, and judging is over |
| Authentication | the department and lead engineer credit line in the brand panel | nothing but the words |
| Student | the faculty and department picker with Save & Update Track | the page already reads a faculty; it has no control to change it |
| Student | the Sync AI Roadmap action | the roadmap exists; the one click that rebuilds it does not |
| Employer | the High Match stat | a match score the page holds |
| Employer | the top candidate alert list | the same score, and a rule for who is a top candidate |
| Employer | the postings card as drawn | nothing but the layout; the data is on the page |
| Admin | the four headline numbers as drawn | counted values, which the console now loads rather than invents |
| Design record | fourteen of the twenty canvas frames | an export from his own copy of the file, which nobody here can open |

## What this file does not claim

- It does not claim the drawings are still the target. Two of them were withdrawn on purpose, and this
  file says which.
- It does not claim the design file was deleted. The answer Figma gives does not distinguish a deleted
  file from a private one, and only the owner can.
- It does not describe the fourteen frames that were never exported. Their names and pairings are in
  [figma-frames.md](figma-frames.md), with the firmness of each one.
- It does not claim the V8 and V10 captures are today's build. They are 10 to 14 December 2026.
