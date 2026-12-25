# The Figma rebuild: an element inventory, screen by screen

The canvas that held the real design does not open from a browser that keeps no Figma sign-in: it answers
that the file could not be found, which is what Figma says both for a file that is gone and for one that has
not been shared with the viewer. In the session that keeps the sign-in the file does open, and that is where
the new screens are being drawn. What this file is, then, is the transcription sheet: for each screen, the
elements that make it, where each one sits, what it contains, which states it has, and where a click goes. Whoever draws the next version of these screens can transcribe this instead of designing it.

Everything below is read off two things that do exist: the six committed frames
([versions/v00-2026-11-02-figma-designs](versions/v00-2026-11-02-figma-designs/)), and the shipped pages in
this repository. Where the two disagree, the shipped page wins, because that is what a person uses. The
descriptions in [ui-ux-by-version.md](ui-ux-by-version.md) say what each drawing was and what became of it.

How to read the tables:

- Frame share is the vertical band each region occupies, measured on the 2x export and rounded. It is
  enough to place a box, not a measurement to copy.
- Anchor is the real element on the shipped page, by id or class, so a transcription can be checked
  against the build rather than against memory.
- States are the ones the shipped page actually has. A state that is not listed here is a state the page
  does not have, and drawing it would be inventing a screen.

---

## 1. Landing, frame 01

Page: [frontend/index.html](../../frontend/index.html). Frame: 2880 by 1800 at 2x, light.

| Element | Frame share | Anchor | Contents | States | Goes to |
| --- | --- | --- | --- | --- | --- |
| Top bar | 0 to 8% | `main-nav`, `hyt-public-topbar` | wordmark and tagline on the left (`hytNavL`), six destinations in the middle (`hytNavR`), account action on the right (`hytNavA`, `nav-auth-actions`) | at rest, condensed on scroll, phone width with the dock | see the link map below |
| Hero badge | 17 to 21% | hero holds | one pill: the graduation project line | static | none |
| Headline | 23 to 34% | hero holds | one h1, two lines at desktop | static | none |
| Hero paragraph | 37 to 44% | hero holds | two lines naming the faculties | static | none |
| Rotating chip | 50 to 55% | hero holds | one line of text that rotates through what the platform does | rotating; one line at a time | none |
| Call to action row | 59 to 64% | hero holds | three buttons, one filled, one outlined, one with a keyboard hint | hover, focus | tracks, internships, quick search |
| Quick search | overlays | `hunter-quick-search`, `hunter-autocomplete-dropdown` | input plus a suggestion list | closed, open with suggestions, open with no match, loading | course and internship pages |
| Proof strip | 68 to 80% | not present | four numbers in the drawing | withdrawn; the page has no proof strip | none |
| Radar section head | 87 to 99% | `hunter-radar-section` | section label, heading, one line of description | static, and the interactive radar below it | the radar's own controls |
| What fits you | below the fold | `what-fits-you`, `what-fits-you-title` | discipline chips, a shuffle control, a result panel | one discipline selected, all disciplines | filtered catalogue |
| Catalogue | below the fold | `courses`, `courses-filter-chips`, `courses-catalog-container`, `home-courses-count-note` | chip row, track nav, card grid, a count note, two actions (`home-show-more-btn`, `home-see-all-courses`) | loading, loaded, empty, more pages | `pages/courses.html` |
| Opportunities | below the fold | `opportunities`, `opportunities-catalog-container`, `opps-track-nav` | the same shape as the catalogue, for internships and jobs | loading, loaded, empty | `pages/internships.html`, `pages/jobs.html` |
| Tracks | below the fold | `tracks` | track cards, one per career track | loaded, empty | a track's catalogue filter |
| How it works | below the fold | `how-it-works` | numbered steps | static | none |
| Employer panel | below the fold | `employers` | a paragraph and a publish entry | signed out, signed in as an employer | `publish-opportunity-modal` |

## 2. Authentication, frame 02

Page: [frontend/pages/auth.html](../../frontend/pages/auth.html). Frame: 2880 by 1800 at 2x, dark.

| Element | Frame share | Anchor | Contents | States | Goes to |
| --- | --- | --- | --- | --- | --- |
| Page shell | full | `auth-card` | one centred card, split left and right | light, dark | none |
| Brand panel | left 45% | `visual-title` | badge, wordmark, paragraph, three bullets, credit footer | static | none |
| Mode switch | right, 20 to 27% | `btn-login`, `btn-signup` | two tabs, one active | sign in active, create account active | swaps the form below |
| Evaluation entry | right, 28 to 34% | not present | an outlined button in the drawing | withdrawn; the page has no such control | none |
| Sign in form | right, 36 to 74% | `login-form`, `login-email`, `login-password`, `login-submit-btn`, `saved-emails-list`, `saved-accounts-container` | email, password with reveal, submit, saved accounts | empty, filled, submitting, error, saved account offered | `pages/student.html` on success |
| Reset entry | right | `forgot-open-btn`, `forgot-panel`, `forgot-email`, `forgot-send-btn`, `forgot-status` | a link that opens a panel, an email field, a send button, a status line | closed, open, sending, sent, error | none; it sends a link |
| Create account form | right | `signup-form`, `signup-name`, `signup-email`, `signup-password`, `signup-password-confirm`, `signup-role`, `signup-level`, `signup-submit-btn` | six fields and a submit | empty, filled, submitting, error, password mismatch | onboarding after success |
| Status and toast | overlaying | `auth-status`, `toast-container` | one line of feedback | success, failure | none |
| Demo administrator | bottom | `auth-demo`, `demo-admin-create`, `demo-admin-note` | one button and a note, on the published build only | shown, hidden | `pages/admin.html` |

## 3. Student workspace, frame 03

Page: [frontend/pages/student.html](../../frontend/pages/student.html). Frame: 2880 by 1800 at 2x, dark.

| Element | Frame share | Anchor | Contents | States | Goes to |
| --- | --- | --- | --- | --- | --- |
| Top bar | 0 to 8% | the shell top bar | wordmark, destinations, language and theme, account chip | signed in | the destinations |
| Welcome banner | 12 to 30% | `student-welcome-heading` | greeting, one line of context, one filled action | named, unnamed while loading | the action's own flow |
| Stat row | 33 to 50% | `hyt-kpi-grid` | four cards, each label above value above caption: `kpi-saved-*`, `kpi-applied-*`, `kpi-verified-*`, `kpi-ats-*` | loading (`hyt-dash-skeleton`), loaded, read failed | each card's section |
| Charts | below the stat row | `student-charts` | the section's charts | loading, loaded | none |
| Following | below | `student-followed-updates-card`, `student-followed-updates-list` | a list of updates | loaded, empty | the followed item |
| Recommendations | below | `student-recommended-panel`, `student-recommended-basis`, `student-recommended-grid` | why these, then cards | loaded, empty | a course |
| Roadmap strip | below | `student-strip-roadmap`, `hyt-roadmap-surface` | a miniature of the plan | loaded, empty | `pages/roadmap.html` |
| Faculty control | 53 to 90% in the drawing | not present | two selects and a save button | withdrawn; the page reads a faculty and has no control for it | none |
| CV card | 53 to 90% in the drawing | `cv-upload-card`, `cv-choose-btn`, `cv-file-label`, `cv-file-name`, `cv-file-input`, `cv-save-status`, `skip-cv-card-btn` | a dashed drop area, a file line, a save status, a skip | empty, chosen, saving, saved, rejected, skipped | `pages/cv-match.html` |
| Sections | below | `hyt-for-you-section`, and the saved, messages and profile sections | one section per dock item, each with its own content | loading, loaded, empty, error | the dock |
| Profile and account | below | the profile section's own ids | profile fields, devices, password, delete | editing, saved, error | none |

## 4. Employer workspace, frame 04

Page: [frontend/pages/employer.html](../../frontend/pages/employer.html). Frame: 2880 by 1800 at 2x, light,
drawn right to left.

| Element | Frame share | Anchor | Contents | States | Goes to |
| --- | --- | --- | --- | --- | --- |
| Top bar | 0 to 8% | the shell top bar | wordmark with the workspace line, destinations, account chip | signed in as an employer | the destinations |
| Welcome | 10 to 15% | `emp-welcome-heading`, `emp-followers-line` | the workspace name, one line about who follows it | loaded | none |
| Stat row | 12 to 27% | `emp-kpi-active`, `emp-kpi-applicants`, `emp-kpi-pending`, `emp-kpi-awaiting`, each with a label and a note, `emp-kpi-source` | four counted cards | loading, loaded, read failed, source line | the list each one counts |
| High match card | 12 to 27% in the drawing | not present | one number in the drawing | withdrawn; the page holds no score to count | none |
| Candidate alert list | 29 to 88% in the drawing | not present as drawn | three named candidates with a match ring and a Review button | withdrawn | none |
| Screening matrix | 29 to 88% | `emp-board-card`, `emp-board-summary`, `emp-board-tbody`, `emp-board-cards`, `emp-board-note`, `emp-pending-applicants-summary` | one row per applicant, one action per row | loaded, empty, filtered | an applicant's review |
| Charts | below the stat row | `emp-chart-grid` | the section's charts | loading, loaded | none |
| Activity | below | `emp-recent-activity`, `emp-approval-card` | what happened lately, and approval state | loaded, empty | the posting or applicant |
| Postings strip | 29 to 88% in the drawing, as a card | `emp-strip-postings`, `emp-postings-search`, `emp-postings-filter`, `emp-postings-clear`, `emp-postings-export`, `emp-postings-tabs`, `emp-manage-postings-list`, `emp-postings-count` | search, filter, clear, export, tabs, one row per posting, a count | loaded, empty, filtered, no match | a posting's view |
| Posting view | overlay | `emp-post-view`, `emp-post-view-sub`, `emp-post-view-close` | one posting, read only | open, closed | the posting's edit form |
| New posting | overlay | `quick-post-btn`, `new-posting-from-list-btn`, the post form, `emp-post-view` preview | fields, a preview, publish and cancel | empty, filled, previewing, publishing, published, error | the postings list |
| Team | below | the team section's own ids | people on the account, invitations, one invite link | loaded, empty, invited | none |
| Organization profile | below | the profile section's own ids | the profile fields, a publish switch, a copy link | editing, saved, published, unpublished | the public profile |

## 5. Admin console, frame 05

Page: [frontend/pages/admin.html](../../frontend/pages/admin.html). Frame: 2880 by 1800 at 2x, dark.

| Element | Frame share | Anchor | Contents | States | Goes to |
| --- | --- | --- | --- | --- | --- |
| Top bar | 0 to 9% | the shell top bar | wordmark, workspace chip, destinations, account chip with email | signed in as an admin | the destinations |
| Page head | 12 to 20% | not present as drawn | the drawing has one title and a governance subtitle | the console has one heading per section instead | none |
| KPI row | 23 to 40% | `admin-kpis`, `admin-kpis-source`, component `hyt-kpi8` with `hyt-kpi8-card`, `hyt-kpi8-label`, `hyt-kpi8-value`, `hyt-kpi8-spark` | one card per number the console can count | loading (`is-loading`), loaded, read failed, source line | the list each number counts |
| Overview charts | 44 to 50% in the drawing, as tabs | `admin-overview-charts`, `admin-charts` | the section's charts | loading, loaded | none |
| Attention | below | `admin-needs-attention`, `admin-review-btn` | what needs a decision, with one entry into it | empty, loaded | the section that owns it |
| People and access | 53 to 100% | `users`, `admin-user-search`, `admin-users-sort`, `admin-status-pills`, `admin-role-pills`, `admin-role-filter`, `admin-status-filter`, `admin-users-count`, `admin-users-tbody`, `admin-users-pagination`, `admin-users-actions-th` | search, sort, role and status filters, a table, a count, paging, one action column | loading, loaded, empty, filtered, no match | a user's row action |
| People strip | below | `admin-people-strip`, `admin-people-source` | counts by role | loaded | the filtered table |
| Provision admin | section | `provision-admin-form`, `prov-admin-name`, `prov-admin-email`, `prov-admin-password`, `prov-admin-perms`, `prov-admin-submit`, `prov-admin-status` | five fields and a submit | empty, filled, submitting, error, created | the people table |
| Activity | below | `admin-activity-card`, `admin-recent-activity`, `admin-activity-clear` | a log with a clear action | loaded, empty | none |
| Other sections | behind the dock | the sections listed in the page | catalogue and providers, tests, system health, postings, pipeline, approvals, moderation, notifications, settings | each has its own loading, loaded and empty states | each other |

## 6. My Roadmap, the frame the canvas never had

There is no frame for this screen. It is listed because it is the screen the student side is built around,
and a rebuilt file that left it out would be missing the middle of the product.

Page: [frontend/pages/roadmap.html](../../frontend/pages/roadmap.html).

| Element | Anchor | Contents | States | Goes to |
| --- | --- | --- | --- | --- |
| Plan surface | `roadmap-workspace-main`, `hyt-roadmap-surface`, `sf-figures` | the canvas, the boxes on it, the figures above it | empty (`hyt-rm-empty`), loaded, dragging, connecting | none |
| Visitor note | `hyt-rm-visitor-note` | what a signed-out visitor is told | signed out, signed in | none |
| Plan note | `hyt-rm-plan-note` | which plan is open | loaded | none |
| Export | `hyt-rm-export` | one action | idle, exported, error | a downloaded file |
| Import | `hyt-rm-import`, `hyt-rm-import-file`, `hyt-rm-file-name`, `hyt-rm-file-note` | one action and the file it read | idle, chosen, imported, error | the plan, redrawn |
| New project | the button in the page head | one action | idle | a new project |

---

## The link map

What a prototype would wire, taken from the shipped links rather than from the drawing.

| From | To |
| --- | --- |
| the wordmark | `index.html` |
| Home | `index.html` |
| Courses | `pages/courses.html` |
| Internships | `pages/internships.html` |
| Jobs | `pages/jobs.html` |
| Roadmap | `pages/roadmap.html` |
| Providers | `pages/providers.html` |
| the account action, signed out | `pages/auth.html` |
| the saved destination | `pages/student.html#saved` |
| a catalogue card | that course's `pages/details.html` entry |
| a course provider | `pages/provider.html` |
| the CV card's check action | `pages/cv-match.html` |
| an employer's posting row | that posting's view, in place |
| an admin's user row action | that user's row, in place |

## What a rebuilt file needs, in order

1. One page per screen, named as the canvas named it: Landing_Page_Desktop, Authentication_Portal,
   Student_Career_Hub, Employer_Opportunities_Manager, Admin_Governance_Console,
   Mobile_Responsive_Experience. The names come from [figma-frames.md](figma-frames.md), so a new file
   matches the old one and the fourteen missing frames can be added to the same page later.
2. One frame per state, not one frame per screen. The states in the tables above are the ones the page
   has; a screen drawn only in its loaded state hides the half of the work that is loading, empty and
   failed.
3. The link map wired as prototype links, so a reviewer can walk the product instead of reading it.
4. The six exported frames dropped in beside the new ones, so the before and the after sit on one canvas
   and the record cannot drift.
