# The Figma canvas: twenty frames, and the page each one became

The design work was drawn on one public canvas,
[HuntYourTrack - UI UX Wireframes & Mockups](https://www.figma.com/design/1IRQUalpMLnDsrWdByB0uW).
Twenty frames sit on a single page. This file maps each frame to what it became in the build.

Two things to know before reading the table:

- **The six retina mockups in [mockups/](versions/v00-2026-11-02-figma-designs/) are frames 01 to 06**, exported at 2x when they were
  drawn. For those six the pairing is a file in this repository, not a reading of the canvas.
- **No capture of the canvas is committed.** The canvas has asked anonymous viewers to sign in since
  around 17:30 on 15 December 2026, so the other fourteen frames are named from the labels read off the
  canvas before that, and nothing more.

## The firmness column

- **read**: the frame name was read off the canvas label in full, and the counterpart is named by a file
  in this repository, cited in the next column.
- **inference**: the frame name was read, and the counterpart is my reading of that name. The frame is a
  theme or full-page variant of a screen that does exist, but no file in the repository names it.

Where a frame name itself could not be read in full, the row says so. Those five labels came off a
partly cut strip at 100% zoom and have not been re-read.

## The twenty frames

| # | Frame name on the canvas | Design size | What it became | Where that comes from | Firmness |
|---|---|---|---|---|---|
| 01 | Landing_Page_Desktop | 692x444 | frontend/index.html, the page whose hero reads "Stop collecting courses. Start building a track." | versions/v00-2026-11-02-figma-designs/01_Landing_Page_Desktop.png (the same frame at 2x); the hero in frontend/index.html | read |
| 02 | Authentication_Portal | 712x444 | frontend/pages/auth.html, titled "HuntYourTrack · Sign in" | versions/v00-2026-11-02-figma-designs/02_Authentication_Portal.png; the page title | read |
| 03 | Student_Career_Hub | 712x444 | frontend/pages/student.html, titled "HuntYourTrack · Student Workspace" | versions/v00-2026-11-02-figma-designs/03_Student_Career_Hub.png; the page title | read |
| 04 | Employer_Opportunities_Manager | 708x444 | frontend/pages/employer.html, titled "HuntYourTrack · Employer Workspace" | versions/v00-2026-11-02-figma-designs/04_Employer_Opportunities_Manager.png; the page title | read |
| 05 | Admin_Governance_Console | 532x444 | frontend/pages/admin.html, titled "HuntYourTrack · Admin Console" | versions/v00-2026-11-02-figma-designs/05_Admin_Governance_Console.png; the page title | read |
| 06 | Mobile_Responsive_Experience | 412x520 | the six screens above at phone width; there is no separate mobile page | versions/v00-2026-11-02-figma-designs/06_Mobile_Responsive_Experience.png (a stacked phone-width capture); the responsive rules in frontend/css/ | read |
| 07 | Landing_Page_MultiTheme_Dark | 56x304 | frame 01 under the dark palette | the canvas label; the dark palette in [UI_UX_DESIGN.md](UI_UX_DESIGN.md) | inference |
| 08 | Landing_Page_Daylight_Theme | 56x304 | frame 01 under the light palette | the canvas label | inference |
| 09 | name not verified: read as Authentication_Portal | 56x304 | a theme variant of frame 02 | canvas label, partly cut | inference |
| 10 | name not verified: read as Student_Career_Hub | 56x304 | a theme variant of frame 03 | canvas label, partly cut | inference |
| 11 | Interactive_3D_Card_Flip | 404x252 | the card that turns over: `.hyt-3d-card` with `.is-flipped` in frontend/css/screens.css:1127-1131, its trigger at :1252, used on frontend/pages/internships.html and frontend/pages/student.html | the canvas label; the class and the pages that carry it | read |
| 12 | Hierarchical_Roadmap_Tree | 212x304 | frontend/pages/roadmap.html, titled "HuntYourTrack · Your Roadmap" | the canvas label; the page title, and roadmap.html is the only screen that draws the hierarchy | inference |
| 13 | name not verified: read as Employer_Opportunities_Manager | 400x252 | a variant of frame 04 | canvas label, partly cut | inference |
| 14 | name not verified: read as Admin_Governance_Console | 400x252 | a variant of frame 05 | canvas label, partly cut | inference |
| 15 | name not verified: read as Mobile_Responsive_Experience | 384x304 | a variant of frame 06 | canvas label, partly cut | inference |
| 16 | Applicants_Review_ATS_Scoring | 400x252 | the candidate review pane on frontend/pages/employer.html: the match score, the skills found and the gaps, and the accept, shortlist and reject actions | the canvas label; the employer screen specification in [UI_UX_DESIGN.md](UI_UX_DESIGN.md) section 3 and the right-hand pane of mockup 04 | inference |
| 17 | Employer_Opportunities_Manager_Full | 400x252 | a full-page variant of frame 04 | the canvas label | inference |
| 18 | Admin_Governance_Console_Full | 400x252 | a full-page variant of frame 05 | the canvas label | inference |
| 19 | Applicants_Review_ATS_Scoring_Full | 400x252 | a full-page variant of frame 16 | the canvas label | inference |
| 20 | Mobile_Responsive_Experience_Full | 400x252 class; exact size not measured | a full-page variant of frame 06 | the canvas label | inference |

The design sizes are design units measured on the canvas at 100% zoom, not pixels of any capture.

## Capture status

Sixteen of the twenty frames were cropped from the canvas on 15 December 2026, before the sign-in
requirement, and are held outside this repository. They are not committed, and this table does not depend
on them:

- Cropped: frames 01 to 04, six of the 56x304 theme frames, frames 13, 14 and 15, and three of the four
  400x252 frames in 16 to 19.
- Not captured: frame 05, frame 20, and the fourth 400x252 frame of 16 to 19.
- Partial: frame 06, whose bottom edge is cut by about 25 design units.

The crops are held back because pairing a crop to a frame number needs the five unverified labels read at
100% zoom, and a wrong suffix would make this table lie. When access returns, the labels get read, the
crops get named after the canvas, and the three missing frames get captured.

## What is not claimed here

- Nothing about what any frame looks like, beyond its size and the screen it belongs to.
- Nothing about frame 20's exact size.
- No theme name for frames 09 and 10 beyond the base screen they belong to.
