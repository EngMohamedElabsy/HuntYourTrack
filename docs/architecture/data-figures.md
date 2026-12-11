# The shipped figures

Every number the site prints about how much data it holds, what file it is counted from, and the
command that recomputes it. This page exists so that a number can be checked by someone who did not
write it, and so the next person adds a row here instead of hard-coding a figure in a page.

Nothing below is typed into a page. The band, the courses section, the map strip, `providers.html`,
`/api/v1/stats` and `/api/v1/search` all read one of these files at render time. A figure that
disagrees with the file it names is a defect, and `scripts/ci/verify-data-counts.js` fails the build
when one does.

Values are the ones shipped on 2026-12-10, at `85a8f98`.

## counts.json

`frontend/data/counts.json` is the one statement of the directory's size. The export writes it from
the database (`npm run data:export`), and the arithmetic lives in `backend/lib/counts-from-files.js`
so the writer and the checker cannot be two opinions.

| Figure | Value | Counted from | Recompute |
| --- | --- | --- | --- |
| `courses` | 10,241 | `frontend/data/courses-catalog.json`, row count | `node scripts/ci/verify-data-counts.js` |
| `guidedProjects` | 161 | catalogue rows whose `type` is `guided project` | same |
| `localisations` | 1,757 | `frontend/data/courses-arabic.json`, row count | same |
| `coursesWithLocalisations` | 11,998 | catalogue rows plus Arabic editions | same |
| `providers` | 5,346 | `frontend/data/providers.json`, row count | same |
| `providersWithCourses` | 1,156 | `frontend/data/provider-courses.json`, keys | same |
| `trackFamilies` | 21 | distinct `track` values in the catalogue | same |
| `internships` | 309 | `frontend/data/opportunities.json`, row count | same |
| `logos` | 1,937 | `frontend/data/provider-logos.json`, `byName` keys | same |
| `countries` | 200 | distinct provider `country`, minus "other" and "not recorded" | same |
| `providersWithCountry` | 5,084 | provider rows carrying a country | same |
| `jobs` | 2,500 | `frontend/data/jobs-live.json`, distinct postings by `apply_url` (or `title` when there is none) | same |
| `jobsPageChecked` | 1 | postings whose `verification` says the page loaded | same |
| `jobsAtsFeed` | 2,499 | postings whose `verification` says a feed returned them | same |
| `jobsByCountry` | 64 keys | the same distinct postings, by country; no country is "Remote / global" | same |

`generated` (2026-12-08) is the catalogue's harvest date, written by `backend/lib/dataset-files.js`
from the dataset's own metadata. `dataGenerated` (2026-12-10) is the jobs file's generated date.
Neither is a count, and neither is recomputed from a file.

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

`frontend/data/manual-postings.json` holds the rows an administrator added by hand: 457, all courses
on 2026-12-10. They are not part of `counts.json` and are checked and counted in a line of their own
by `node scripts/ci/verify-data-counts.js` ("ok manual: 457 hand-added row(s)"). The rules they pass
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
| Home band and courses section | courses, guided projects, providers, track families, internships, Arabic editions, providers with courses, logos, countries, providers with country | `counts.json` |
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
