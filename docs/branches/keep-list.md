# Branch keep-list

This inventory records branches reviewed for safe cleanup at snapshot main commit `ca1daa1fbf30a70e791c66c45a55834a6b0631a1`. It covers refs whose tips were not ancestors of main at that snapshot; it is historical, not a current branch-state claim. Categories: `b` = patch-equivalent to main, `c` = contains unique commits. No branch in this list was deleted by the audit.

| Branch | Category | What it contains | Open PR | Recommendation |
|---|---|---|---|---|
| `arabic-catalogue` | c | Arabic catalog counts and the source pools behind them. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `bookmark-session` | c | Keep session state consistent when a token expires or a new session is minted. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `ci/nightly-marks-dead-apply-links` | c | Detect closed application links in the nightly comparison workflow. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `copyp` | c | Show a clear error when the catalog fails to load. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `cv-result` | c | Improve the CV result tile caption and age display. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `docs/readme-rewrite` | c | Refocus the README on setup and tie its claims to source files. | #2054 | Keep while its open PR is reviewed or closed by the owner. |
| `drawer-signin` | c | Make the phone drawer sign-in route match the header flow. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/admin-catalog-dashboard` | c | Separate catalog and provider registry views in the admin dashboard; one additional unique change. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/admin-registry-charts` | c | Move provider registry charts onto the catalog board; two unique commits remain. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/application-recorded` | c | Clarify that catalog applications are recorded locally, not sent to employers. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/auth-guards` | c | Harden account endpoints with typed credentials, field limits and rate limiting. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/course-titles` | c | Update course data shards to reflect retitled records. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/cv-delete-rebased` | c | Keep CV data with the account and remove associated rows during account deletion. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/dead-apply-links` | c | Avoid offering closed application links and resolve duplicate location choices. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/empty-plan-and-persona` | b | Rename seeded student identity in seed data and demo directory. | #2041 | All changes appear in main but the tip is not an ancestor; owner should decide whether to close the ref. |
| `feat/gx-jobs-fieldmap` | c | Regenerate embedded 404 styles after field-map color changes. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/internship-honest-copy` | c | Use accurate wording for catalog applications and suppress deleted-account names. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/jobs-says-it-is-a-door` | c | Explain that the Jobs link leaves the dashboard. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/messages-body-keys` | c | Address test-suite waiting/body-key behavior; inspect the unique commit before closing. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/palette-colour` | c | Separate text ink from accent colors and add palette reveal behavior. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/palette-picker` | c | Register the palette-picker test in the npm test list. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/palette-reveal` | c | Use a shared theme reveal sheet and correct body-ink contrast. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/palette-v4` | c | Theme reveal and globe palette iteration, including body-ink contrast. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/palette-v5` | c | Theme reveal and neutral globe/orange-pin palette iteration. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/palette-v6` | c | Another theme reveal and neutral globe/orange-pin palette iteration. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/profile-and-controls` | c | CV draft, profile sections and control changes; three unique commits remain. | #2050 | Keep while its open PR is reviewed or closed by the owner. |
| `feat/provider-logos-null` | c | Add provider marks with license and attribution details. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/save-and-admin-keys` | c | Improve save-state handling and keyboard-accessible admin tabs. | #2042 | Keep while its open PR is reviewed or closed by the owner. |
| `feat/scrape-separator` | c | Strip leading separator punctuation from scraped course titles. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/section-bar` | c | Add section-tabs test to the test suite. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `feat/typeface` | c | Apply the saved typeface preference across pages. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fieldmap` | c | Extend the field map with a jobs level and palette-safe colors. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/admin-card-counts-seat` | c | Correct the signed-in seat count on the admin summary card. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/admin-preview-band-contrast` | c | Improve preview-band contrast and clarify its signed-out view. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/arabic-catalogue-honest` | c | Include Arabic catalog data in admin view and avoid clipped rows. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/auth-hero-phone` | c | Move phone sign-in higher by removing the decorative hero. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/band-course-count` | c | Keep the home-band course total stable while catalog data loads. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/boot-guard-paint-poll` | c | Wait for the guarded page to paint before declaring startup failure. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/brand-mark-fill-palette` | c | Make the header logo tile follow the selected palette. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/brand-mark-palette-all-values` | c | Apply palette colors to every value in the header logo tile. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/card-facts-panel` | c | Limit the facts panel behavior to job cards. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/course-covers` | c | Use approved local cover images and remove covers disallowed by the rule. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/cv-match-reads-session` | c | Check the current session before showing a sign-in prompt. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/cv-reads-own-files-recut` | c | Read the CV text on both relevant pages and make track ladders accurate. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/deleted-accounts-queues` | c | Exclude deleted accounts from employer/admin queues and align pager counts. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/ingestion-fresh-clone` | c | Make ingestion runnable from a clean clone. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/labels-map` | c | Clarify track-family and guided-project labels. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/profile-account-achievements` | c | Regenerate ERD images for the profile-item category. | #2060 | Keep while its open PR is reviewed or closed by the owner. |
| `fix/provider-website-status` | c | Verify provider website addresses or mark them as unsourced. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/shell-pins` | c | Wire bar pins to destinations, remove wordmark pinning and drop Typeface row. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/spelling` | c | Correct the spelling of enroll in visitor-facing text. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/support-polling` | c | Refresh an open support conversation to surface new messages. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/track-sheet-detail` | c | Restore and log track-sheet detail; three unique commits remain. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/us130-admin-seats` | c | Add units and spacing to admin seat summary figures. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/us168-state-vocabulary` | b | Standardize posting-state labels across employer and admin views. | none | All changes appear in main but the tip is not an ancestor; owner should decide whether to close the ref. |
| `fix/us169-counts` | c | Update the map course-count behavior; two unique commits remain. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `fix/volt-depth` | c | Adjust VOLT color depth so the lime accent is the only strong highlight. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `flags-sheet-v2` | b | Draw region flags from one shared sprite instead of per-row requests. | none | All changes appear in main but the tip is not an ancestor; owner should decide whether to close the ref. |
| `gx-fields` | c | Place AI-family courses in a dedicated field and separate the legend. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `homebottom` | c | Add attribution and clarify the source of home-page numbers. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `jobs-search-spec` | c | Add a retry and safe skip guard to the header-search spec. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `profile-link` | c | Add profile_publications to the ERD and redraw diagrams. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `profile-publish` | c | Save published profiles on the server in the link’s data shape. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `prov-check` | c | Give providers a seat linked to the registry row for their courses. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `refactor/one-shell-slice1` | c | Work on the count-agreement test; nine unique commits remain. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `schema/role-folders` | c | Split database schema files into role folders with manifest ordering. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `students-nav-link` | c | Point navigation to the students directory where available. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `theme-control` | c | Clarify the drawer appearance setting. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `us-dock` | c | Center dock marks in one row and remove dividers. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `us-guards-e` | c | Keep removed accounts inactive; one unique commit remains. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `us-guards-f` | c | Reject removed accounts in full-mode routes; one unique commit remains. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `us357-home-card-images` | c | Use provider-specific images and marks on internship cards. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `us358-home-local-covers` | c | Replace remaining hotlinked covers with local assets. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
| `us359-home-local-course-covers` | c | Serve course-card covers locally. | none | Keep until the owner confirms this unique unmerged work is no longer needed. |
