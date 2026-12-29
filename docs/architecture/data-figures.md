# The shipped figures

Every number the site prints about how much data it holds, what file it is counted from, and the
command that recomputes it. This page exists so that a number can be checked by someone who did not
write it, and so the next person adds a row here instead of hard-coding a figure in a page.

Nothing below is typed into a page. The band, the courses section, the map strip, `providers.html`,
`/api/v1/stats` and `/api/v1/search` all read one of these files at render time. A figure that
disagrees with the file it names is a defect, and `scripts/ci/verify-data-counts.js` fails the build
when one does.

The values are not on this page. A number typed into prose is wrong by the morning after the data
moves, so this table names the key, what it counts and the file it is counted from; the value is in
`frontend/data/counts.json`, and `generated` in that file says when it was computed.
`scripts/ci/verify-data-counts.js` recomputes every row from the file named beside it.

## counts.json

`frontend/data/counts.json` is the one statement of the directory's size. The export writes it from
the database (`npm run data:export`), and the arithmetic lives in `backend/lib/counts-from-files.js`
so the writer and the checker cannot be two opinions. A hand-added row is drawn beside the collected
ones, so the figures the pages draw include `manual-postings.json` and the collected-only part of each
is named separately, one row each.

| Figure | What it counts, and the file it is counted from | Recompute |
| --- | --- | --- |
| `courses` | what the pages draw: `frontend/data/courses-catalog.json`'s rows plus the course rows in `frontend/data/manual-postings.json`. The two parts are named below rather than left inside this one | `node scripts/ci/verify-data-counts.js` |
| `catalogueCourses` | `frontend/data/courses-catalog.json`, row count - the collected catalogue on its own | same |
| `handAddedCourses` | `frontend/data/manual-postings.json`, its course rows - the ones added by hand, which the pages draw beside the collected ones | same |
| `drawableCourses` | what the list holds: `frontend/data/courses-catalog.json`'s rows plus the hand-added course rows whose link still answers. It is `courses` minus the hand-added rows the health pass recorded as dead, which the ledger keeps and the pages do not draw | same |
| `drawableHandAddedCourses` | `frontend/data/manual-postings.json`, its course rows minus the ones `scripts/ci/manual-link-health.js` recorded as dead - the hand-added rows the pages actually draw | same |
| `guidedProjects` | `frontend/data/courses-catalog.json`, rows whose `type` is `guided project` | same |
| `localisations` | `frontend/data/courses-arabic.json`, row count - the Arabic-language catalogue, not translations of English rows | same |
| `coursesAcrossCatalogues` | **gone.** The two lists are the facts (`courses`, `localisations`); the only consumer that needed their total, the map’s check that it drew every row, works it out from the two where it draws. A stored total can only disagree with its parts. |
| `providers` | `frontend/data/providers.json`, row count | same |
| `providersWithCourses` | `frontend/data/provider-courses.json`, keys | same |
| `providersNamedByCourses` | the distinct provider names the drawn course rows carry, across `frontend/data/courses-catalog.json` and `frontend/data/manual-postings.json`. Not summed into `providers`: two lists that overlap cannot be added, so each is its own figure | same |
| `trackFamilies` | `frontend/data/courses-catalog.json`, distinct `track` values | same |
| `internships` | what the page draws: `frontend/data/opportunities.json`'s rows plus the internship rows in `frontend/data/manual-postings.json` | same |
| `handAddedInternships` | `frontend/data/manual-postings.json`, its internship rows | same |
| `drawableInternships` | what the board draws: `frontend/data/opportunities.json`'s rows plus the hand-added internship rows whose link still answers - `internships` minus the rows recorded dead | same |
| `drawableHandAddedInternships` | `frontend/data/manual-postings.json`, its internship rows minus the ones recorded dead | same |
| `logos` | `frontend/data/provider-logos.json`, `byName` keys | same |
| `countries` | `frontend/data/providers.json`, distinct `country`, minus "other" and "not recorded" | same |
| `providersWithCountry` | `frontend/data/providers.json`, rows carrying a country | same |
| `jobs` | `frontend/data/jobs-live.json`, distinct postings by `apply_url` (or `title` when there is none) | same |
| `jobsPageChecked` | `frontend/data/jobs-live.json`, postings whose `verification` says the page loaded | same |
| `jobsAtsFeed` | `frontend/data/jobs-live.json`, postings whose `verification` says a feed returned them | same |
| `jobsByCountry` | `frontend/data/jobs-live.json`, the same distinct postings by country; no country is "Remote / global" | same |
| `sources` | not a figure: the map from each figure above to the files it summed. `backend/lib/counts-from-files.js` writes it in the same return as the numbers, so a figure can be traced to its files without reading the producer | same |

`generated` is the catalogue's own date: the day the run that wrote the course, provider and
internship rows finished. `backend/lib/dataset-files.js` reads it from
`database/registry/ingestion-run-report.json`, the report the publishing run writes beside the data it
published. It used to be copied out of the `dataset-meta` document, which the seed fills from
counts.json itself, so the field could only ever repeat the date it already held: a rebuilt catalogue
carried the previous run's stamp, and a page that read it dated fresh rows with an old day.
`jobsGenerated` is the jobs feed's own generated date, written from `jobs-live.json`'s meta block and
recomputed from no file of its own. Neither date is quoted here: read them from
frontend/data/counts.json, because a date typed into prose goes stale exactly like a number typed into
an assertion. `tests/date-fields.test.js` fails when counts.json's `generated` and the report's own
date disagree, and when a page reads a date field its subject does not own.

## The date on a figure

A count with no date is a claim about right now that nobody can check, so every surface that prints
one of the figures above dates it, at render time, from the file it counted. The date is
`counts.json`'s `generated`: `frontend/js/counts-date.js` for the pages that use the shared filler
(providers, internships, search, student, admin, and one provider's own page), the home page's own
counts pass for the band and the snapshot note under its courses heading, and `js/galaxy.js` for the
map strip. Nothing prints the date as a literal; a date typed into a page goes stale exactly like a
number typed into an assertion.

Two things this rule cannot do, both said on the page rather than papered over:

- The map strip's discipline count is `tracks-hierarchy.json`'s own structure, and that file records
  no day. The strip prints the date for the catalogue figures and names the discipline count as
  undated, instead of dating it from a neighbouring file's stamp.
- A file that does not answer leaves the sentence saying the day is unrecorded (`as of an unrecorded
  day`) rather than printing a count with no date at all.

`tests/date-fields.test.js` holds the shape: the two date fields counts.json may carry, which file
may read which, and the date node on every surface that prints one of these figures.

## A rebuild and an export can revert a merged data fix

A cold rebuild drops the database and re-seeds it from `database/registry/*.json`. `npm run data:export`
then writes `frontend/data` from that database. So the database is not a neutral party: it is a copy of
the registry as of whichever commit last seeded it, and an export publishes whatever that copy holds.

That makes one accident easy. A merged change fixes a value in the registry and in the shipped files.
The local database was seeded before that merge. Export from it and the pre-merge value is written back
over the shipped file, inside a patch that looks like it only touches the rows you meant to change, and
`npm run data:check` prints `frontend/data matches the database` afterwards, because it does.

The drift line cannot tell which side is right. It compares the file to the database, so it is satisfied
by moving either one, and exporting is the way it usually gets satisfied. The mirror-image case is just
as quiet: on 5bff30cf a fresh seed reported no drift at all while ten scrape-separator titles sat in all
three catalogue copies, because the database and the files had both been written from the same registry.
A green drift line means the two agree, not that either is correct.

So rebuild from the commit you are about to patch, before you repair anything, and read the drift line
before the repair as well as after. Drift in a file you did not mean to touch is a stale database, not a
defect to fix. Seen on 5bff30cf on 11 December 2026: a database seeded at fd6c0413 reported
`DRIFT providers.json: row 627: website`, which was #1570's provider-links fix, and the export would have
carried the old website back into the shipped file.

## Floors

`database/registry/data-floor.json` records the lowest each shipped count may fall. There is no
tolerance: a floor equals the count it ships with, a green nightly run raises it in the commit that
moves the data, and a person lowers it in a commit that says why.

| Floor | Value | Measured from |
| --- | --- | --- |
| `courses` | 10,241 | `frontend/data/courses-catalog.json` |
| `providers` | 5,346 | `frontend/data/providers.json` |
| `jobs` | 2,500 | `frontend/data/jobs-live.json` |
| `internships` | 309 | `frontend/data/opportunities.json` |
| `arabicEditions` | 1,757 | `frontend/data/courses-arabic.json` |
| `descriptionEntries` | 5,721 | every entry in `frontend/data/descriptions/*.json` |
| `jobDescriptions` | 2,500 | every entry in `frontend/data/job-descriptions/*.json` |
| `countryKeys` | 137 | `frontend/data/country-courses.json`, keys |

Recompute: `node scripts/ci/data-floor.js --check`. Raise after a green run:
`node scripts/ci/data-floor.js --raise`. The providers floor is also the floor the export applies
before it writes `providers.json` (`scripts/export/frontend-data.js`), so there is one number and not
two.

## The jobs block

`frontend/data/jobs-live.json` carries a `meta` block of counts over its own rows.

Recompute: `node scripts/ci/recompute-jobs-meta.js --check`. The command rebuilds the block with the
ingestion's own `buildMeta` and fails when the shipped block disagrees with something the rows can
prove. The run counters (`board_allocation`, `stale_check`, `row_budget`) are carried from the file,
because no row remembers a run.

## Manual rows

`frontend/data/manual-postings.json` holds the rows an administrator added by hand, all of them
courses. They are not part of `counts.json` and are checked and counted in a line of their own by
`node scripts/ci/verify-data-counts.js`, which prints how many there are. The rules they pass
live in `scripts/ci/manual-checks.js`.

## Connectors

`frontend/data/provider-connectors.json` is one row per connector, not per provider: 5,347 rows for
the 5,346 providers, because Anthropic carries both a platform connector and its own ATS board. The
four connector kinds sum to the row count: unknown 4,128, site-crawl 860, platform-partner 302, ats
57.

Recompute: `node scripts/ci/verify-data-counts.js` ("ok connectors"). The same check holds the file's
own tally equal to its rows, and looks for anything shaped like a credential in the JSON and the CSV
written beside it.

## Where a page gets its number

| Surface | Figure | File |
| --- | --- | --- |
| Home band and courses section | courses, guided projects, providers, track families, internships, Arabic-language courses, providers with courses, logos, countries, providers with country | `counts.json` |
| Home map strip | disciplines 16 | `frontend/data/tracks-hierarchy.json` |
| Home map strip | courses 10,080 | `counts.json` courses minus guided projects, the split the home card makes |
| Home map strip | providers 5,346, internships 309 | `providers.json`, `opportunities.json` |
| `providers.html` | 5,346 providers, 1,156 with courses | `providers.json`, `provider-courses.json` |
| `search.html` | "Providers in these results (N)" | the catalogue the page loaded: providers matching this search, not the directory's total |
| `/api/v1/stats` | totals | the shipped dataset, same files |
| `/api/v1/search` | `counts` (rows matched), `returned` (this page), `pageSize` | the dataset the process serves |

## What fails the build

All three run in the `npm test` chain, which `.github/workflows/ci.yml` runs on every pull request to
`main`, and `daily-catalog-sync.yml` runs the first two on every nightly before it commits.

- `node scripts/ci/verify-data-counts.js` checks every count in `counts.json` against the files it
  counts, the floors, the manual rows, the connector tally and the connector export's credentials.
- `node scripts/ci/data-floor.js --check` checks the eight shipped counts against
  `data-floor.json`, and `tests/data-floor.test.js` holds every floor equal to the count the files
  ship, so a stale floor fails instead of printing ok.
- `node scripts/ci/recompute-jobs-meta.js --check` checks the jobs block against its own rows.

## A figure has three states, and never a fourth

A figure on a page has three honest states: a number it earned, a dash meaning not known yet or
could not be read, and a reason in words when the reason is knowable ("no CV uploaded yet", "the
applications could not be read just now"). It has no fourth state that is a number nobody measured -
not a zero painted before the read starts, not a zero standing in for a file that did not answer, not
a placeholder that looks like a count. The same rule governs the age beside a figure: a number that
cannot say when it was counted, or why it cannot, is a claim about right now that nobody can check.

Two corollaries that keep getting missed:

- **A read that has not answered is not an empty result.** `0` may only be printed from a list that
  came back; `idle`, `loading` and `failed` are all a dash. A page that hides its tiles and says
  "nothing here yet" before the read has finished is the same zero written in words.
- **A number read from a cache says that it is a cache.** In demo mode the browser is the account, so
  its count is the number. In server mode the same count is a copy of the account, and it is printed
  either with its state (unread, synced at a time, failed) or not at all - never as a bare figure
  wearing the account's name. A browser copy and the account it mirrors are two different claims, and
  a page that prints the first under the second's name is wrong even when the numbers agree.

Where a surface cannot meet this, it says so in the sentence rather than leaving the reader to
assume: the map strip names its undated discipline count, the jobs page dates its status line as
well as the sentence under the list, and a snapshot note carries the day the snapshot was taken.
