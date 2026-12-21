# 4. The ingestion pipeline

One run, as `.github/workflows/daily-catalog-sync.yml` executes it:

```
registry -> connectors -> normalizer -> gate -> dedupe -> publish -> report -> guard -> commit
```

There is no orchestrator service. The schedule is the cron in the workflow, and the workflow runs the
stages in order as shell steps.

| Stage | Where it lives | What it does |
| --- | --- | --- |
| Source registry | `database/registry/providers/providers.json`, `BOARDS[]` in `scripts/ingestion/ats-jobs-ingestion.js`, `VERIFIED_INTERNSHIP_SOURCES[]`, `CANONICAL_OPEN_COURSES[]` | which providers and boards are read, and which are paused |
| Connectors | `scripts/ingestion/reverse-api-ingestion.js`, `scripts/ingestion/ats-jobs-ingestion.js` | one function per source family, each with its own paging and its own failure mode: Coursera `courses.v1` and `partners.v1`, canonical open-course pages, and the ATS boards (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Amazon.jobs) |
| Normalizer | `backend/lib/shapes.js`, `toRow()`, `makeRow()` | one row shape for every source; a field the source does not state is left empty, never filled in |
| Gate | the HTTP 200 and image checks, `isSoft404()`, `isGenuineInternshipTitle()`, `scripts/ci/verify-data-counts.js` | a record that fails is counted and dropped, never published |
| Dedupe | `normaliseUrl()`, `slugOfUrl()`, `backend/lib/job-identity.js` | one posting, one canonical URL, one row; a refetched row replaces its copy, a row not fetched tonight keeps the copy it had |
| Publish | the write block in `reverse-api-ingestion.js`, then `npm run data:export` | all catalogue copies in one run |
| Report | `meta.boards` in `jobs-live.json`, `ingestion_logs`, `sync_log`, `.data/sync-log.json` | per-source run history, so a broken source is visible the next morning |
| Guard | `scripts/ci/data-floor.js`, `scripts/ci/data-diff.js`, `npm run data:check`, `scripts/ci/verify-data-counts.js` | nothing is committed unless every step is green, so the site keeps the last good data |

There is no model call anywhere in this path. Every field is read from the source or left empty.

## The numbers the last shipped run carries

Read from `meta` in `frontend/data/jobs-live.json`, which is dated 11 December 2026:

| Figure | Value |
| --- | --- |
| boards in the run | 57, across 7 ATS systems |
| postings the boards offered | 2,499 |
| rows the per-board cap left out | 11,433 |
| postings fetched this run | 2,491, with 8 duplicate URLs skipped |
| rows the file ships | 2,500, because a posting not fetched that night keeps the copy it had |
| rows that state a salary | 578 |
| rows that carry skills from the posting's own words | 2,161 |

The repository's `docs/architecture/README.md` also quotes figures for this file, and they come from an
earlier run than the one shipped. They are not repeated here: the table above is the file as it ships, and
`meta` in the file is where each value comes from.

## What a run asks the network

Everything here is plain HTTP through `node`'s own `http`/`https`, in
`scripts/ingestion/providers/lib/http.js`: one request helper that follows up to four redirects, retries
three times with a 750 ms backoff and times out at 20 seconds, so a provider that needs a different client
later is one change in one file. Pages are parsed with cheerio (`scripts/ingestion/lib/page-reader.js:127`)
plus the schema.org `JobPosting` block when a page publishes one. A headless browser exists as the second
tier of that reader, for pages the HTTP tier marks unreadable - no `JobPosting` and under `MIN_TEXT_CHARS`
after the markup is stripped - and it is measured rather than assumed: on 30 live posting pages across 9 ATS
hosts, tier 1 produced the same 18 records in 3.2 s that tier 2 produced in 37.9 s, and tier 2 was needed on
2 of the 30 (`apply.workable.com`).

What that means per run, in the order the workflow runs it:

| Step | Requests | What it reads |
| --- | --- | --- |
| `reverse-api-ingestion.js --max-pages=0` (workflow :110) | every page: 0 means unlimited, and the 21 December run read 26,632 course rows | the JSON, and the open-course pages |
| `ats-jobs-ingestion.js` (:117) | 57 board calls and 2,491 posting fetches | the board's JSON, then the posting page through the reader |
| `run-providers.js --concurrency=4` (:125) | four connectors, four at a time | MIT OCW, MIT verified pages, OpenLearn; the OpenLearn dataset is read from disk |
| `npm run manual:health` (:189) | 457, one per distinct URL, sequential | **the body**: title and first 4,000 characters |
| `npm run opportunities:health` (:198) | one per board, a handful | the board's own inventory API |
| `node scripts/ci/run-report.js` (:204) | 200 rotating + 457 hand rows | **no body**: `Range: bytes=0-2048`, status only |

Roughly 3,300 to 3,800 requests for the run, and the only ones that pull a page body are the 457 in
`manual:health`. Neither link pass spaces its requests: `manual-link-health.js` is sequential with no
delay and no retry, `run-report.js` runs eight at a time with no delay and no retry. What protects a
provider from the pass is not a rate limit, it is the mass-dead guard: when a host's refused rows exceed a
quarter of its own rows or 20, whichever is smaller, the pass writes nothing, keeps last night's verdicts
and fails loudly, because a provider that refuses us does it in one night and a provider that dies takes
weeks.

## The overlap worth knowing about

The same 457 hand-written rows are checked twice in one run, by two scripts with two different rules.
`scripts/ci/manual-link-health.js` decides by where the request landed and whether the row's title is on
the page: `course`, `sign_in`, `listing`, `dead`. `scripts/ci/run-report.js` decides by the status code
alone: `alive`, `blocked`, `dead`, `unknown`. Both run in the same workflow.

They can disagree about the same row on the same night, and nothing reconciles them: the row's verdict in
`data/manual-postings.json` and the report's `deadLinks` and `blockedLinks` counts are two answers to two
slightly different questions, and neither is marked as the authority. The question this raises, and it is
not answered here: which rule should be the one, or should the report stop re-checking rows that
`manual-link-health.js` has already judged that night. It wants a decision, then either a merge of the two
rules or one of them dropping the second check.

## The schedule is off, on purpose

The `schedule:` block in `daily-catalog-sync.yml` is commented out at `503607a7`. The only trigger is
`workflow_dispatch`, so a run happens when somebody starts one. The file says why, and it is worth reading
before assuming the catalogue refreshes overnight:

- 13 December 2026, a scheduled run: the database seed refused the fetched registry because
  `opportunities.json` carried the id `opp-nvidia-2027` twice, once curated and once fetched.
- 14 December 2026, a hand-dispatched run with the new guard in place: the fetch and the database disagreed
  by 205 MIT OpenCourseWare rows. The guard stopped the run before it committed anything.

Two conditions are written into the file as the price of turning the cron back on: a fetch that drops rows
must fail loudly and leave the shipped files alone (proven since `98fbf853`), and the opportunities merge
must key a row by its id rather than its `applyUrl`. Until then the catalogue is a snapshot that carries
its own date.

## Full mode: MySQL sync

`npm run sync` runs `backend/sync/run.js`: page the Coursera catalogue, append the rows the dataset lacks,
then `reconcile.js` against MySQL, which inserts new rows, updates changed ones and marks vanished rows
`stale = 1`. It never deletes. The run writes `sync_log` in Mongo and `.data/sync-log.json`, and prints the
counts before and after.

## The connector registry

`backend/seed/connectors.js` fills `provider_connectors` and `provider_connector_runs`: one row per provider
saying how its data can be read or why it cannot, classified from `frontend/data/provider-coverage.json`,
with the ATS board on the same row where the provider runs one. `secret_ref` holds the name of a secret and
never the secret; every feed behind these connectors is public, so it is empty today.
`GET /api/v1/admin/connectors` lists them and is admin-only.

## What it refuses to do

Nothing is scraped behind a login and no source is read through a browser. If a board starts requiring
authentication, its postings stop arriving rather than being worked around.

A page is only allowed to fill a row it is plausibly about. The gate is
`scripts/ingestion/lib/page-identity.js`: the row's title, provider and canonical URL against the
page's title, headings, canonical link and the URL that answered. A page passes when its own words
name the row, or when it answered at the row's own address and names the provider; a page whose words
say nothing about the row is refused, and the refusal is recorded with the row id and the URL rather
than the row being dropped. The address alone is not enough, because the page that carried the
gambling copy on 13 December was served from the row's own host at the row's own URL.

An image is only allowed on a card when it belongs to the page the record points at: the page's own
site, an address that names it, or a CDN recorded for that site in
`database/registry/image-cdns.json`. `scripts/build/card-images.js` applies that rule to the whole
map, and the nightly run re-checks every image URL (`scripts/build/check-card-images.js`) and rebuilds
the map from the verdicts.

A row is a course, an internship or a job by the list it arrived on, not by anything inside it.
`scripts/ci/verify-seed-kinds.js` asks the page behind every internship seed row whether it reads like
a course page; a finding stops the run, because which list a row belongs on is the owner's decision.

## Diagram

`ingestion-sequence.pdf`, one run end to end, including the guard and the commit.
