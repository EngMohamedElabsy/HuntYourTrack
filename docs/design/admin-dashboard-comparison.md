# The admin dashboard against the reference frame

The owner sent a reference frame for the admin dashboard and reported that the built page does not look
like it. This is the side-by-side he asked for: every difference between the two, and for each one
whether it is **closed** here or kept as a **deliberate departure**, with the reason.

- Reference: [`docs/design/versions/v00-2026-11-02-figma-designs/05_Admin_Governance_Console.png`](versions/v00-2026-11-02-figma-designs/05_Admin_Governance_Console.png)
- Build: [`docs/design/versions/v08-2026-12-10-build-frames/05-admin.png`](versions/v08-2026-12-10-build-frames/05-admin.png), re-shot from the console as it
  serves today (lite mode, signed in as the administrator, 1440x900).

The two frames are not the same product. The reference is a single-page console for one faculty, drawn
in a light material style with three tabs and a sample dataset; the build is the administrator's page of
a site that has a student workspace and an employer workspace beside it, running on the same shell, the
same appearance tokens and the same real data as everything else. So most differences below are kept,
and each one says why.

## Headline figures

| Reference | Build | Verdict |
| --- | --- | --- |
| Four tiles, each with a coloured rule along its top edge | Eight tiles, no coloured rule | **Closed**: the coloured top rule is added (`frontend/css/admin.css`, scoped to `#admin-kpis`). **Kept**: eight tiles, because this console answers catalogue health as well as people, and the reference's four would drop the catalogue. |
| `REGISTERED STUDENTS 1,420`, `ACCREDITED EMPLOYERS 83` | `Registered accounts 4`, `Courses in the catalogue 10,063` | **Kept**: the reference's numbers are a fixed sample. The console counts what the server actually holds and says so under each figure, and the project's rule is that a number no query produces is not printed. |
| `PENDING VERIFICATIONS 3` | `Internships & opportunities 310`, plus the Approvals section's own pending count | **Kept**: there is no "verification" object in this schema; the nearest real count is pending postings, which lives in Approvals. |
| `AI ENGINE & MATCHING 99.8%` | no equivalent | **Kept out**: nothing in the product computes a matching percentage. The CV check returns a score for one CV, not an engine-wide rate, so a tile would have to invent the figure. |
| One-line caption under each figure | One sentence under each figure saying what it counts and where it came from | Already matches. |

## Page frame

| Reference | Build | Verdict |
| --- | --- | --- |
| `Executive Control Center` with a faculty subtitle and an emoji | `Platform Executive Overview` with a sentence naming what the page does | **Kept**: headings in this product carry no emoji, and the academic context belongs in the README's Academic context section rather than on a working page. |
| Wordmark plus an `ADMIN WORKSPACE` pill and text pills for `Platform Home`, `Admin Console`, `Sprint Board` | The site's one icon rail on the left, and a top bar with search, appearance, notifications and the account chip | **Kept**: the rail is the shell every role uses. A second, labelled navigation on this page would be a second navigation to keep in step with the first. |
| Language toggle (العربية) and theme toggle in the header | Theme toggle in the header; the Arabic catalogue is its own page | **Kept**: the site's language switch is the Arabic catalogue (`pages/courses.html?catalog=ar`), not a UI translation layer. |
| Account pill with name, email and a red sign-out chip | Account chip with name and role | **Kept**: sign-out is in the account menu on every page, and the account's email is on its own row in People & Access. |
| Three pill tabs: `User Management (Data-Table)`, `Corporate Accreditation Queue 3`, `Platform Configuration` | Eight sections, each behind an admin scope: Overview, Analytics, Catalog & Providers, People & Access, Approvals, Reports, Support, Settings | **Kept**: the console's sections *are* the seven scopes in `backend/lib/admin-scopes.js`; a section that opened without its scope would be a permission leak. `Corporate Accreditation Queue` is the Approvals section. |

## The account table

| Reference | Build | Verdict |
| --- | --- | --- |
| Columns `ID`, `USER PROFILE & EMAIL`, `ROLE`, `AFFILIATION / ORGANIZATION`, `ACCOUNT STATUS`, `ACTION` | Columns `USER`, `JOINED`, `ROLE`, `STATUS`, `ACTIONS` | **Kept**: no `ID` column (an account is addressed by its row, and the id is internal), and no separate affiliation column (a student's affiliation is the degree on their profile; an employer's organization is the employer record). `JOINED` is added because it is the only column here that changes what a reader does with the row. |
| One red `Suspend` button per row | A row menu | **Kept**: the console's actions on a row are not one action (suspend, restore, delete, view scopes), and making a destructive one the only visible button is how a mis-click becomes a deleted account. |
| Filter pills `All Users`, `Students`, `Employers`, `Admins` | Status pills, role pills, search over name and email, an order control and pagination | Already matches, and adds the order control the table lacked. |

## Appearance

| Reference | Build | Verdict |
| --- | --- | --- |
| Light material frame, emoji icons, saturated pills | The site's appearance system: six themes, one icon set, one set of tokens | **Kept**: the console is a page of the product and the product has one appearance system. A console in its own palette would be the only page that ignored the theme toggle, and the owner's own pass was made in the dark theme. |

## What this document does not claim

It does not claim the build is a better console than the reference. It records what differs, what was
closed in this change (the coloured top rule, and nothing else), and why each remaining difference is
kept. If any of the kept ones should change, the row above is the decision to reopen.
