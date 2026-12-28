# HuntYourTrack ingestion

Two layers live here. The provider layer is the one that grows the catalogue; the Coursera pipeline
is the older one and still runs nightly for Coursera and the verified open-course list.

## Which source uses which route

A reader looking for "how do we collect" should find the answer here rather than by searching the
workflow. Each source reaches us by one of three routes, and each route is a different file:

| Source | Route | Script | Where it runs |
| :--- | :--- | :--- | :--- |
| Coursera | public REST catalogue API (`api.coursera.org/api/courses.v1`) | `reverse-api-ingestion.js` | nightly, `daily-catalog-sync.yml` step "Run Multi-Provider Ingestion Pipeline" |
| MIT OpenCourseWare | REST, keyless (`api.learn.mit.edu/api/v1/courses/`) | `providers/mit-learn.js` | nightly, step "Fetch provider catalogues" (`run-providers.js`) |
| OpenLearn | linked-data SPARQL (`data.open.ac.uk/sparql`) | `providers/openlearn.js`, `providers/openlearn-dataset.js` | nightly, step "Fetch provider catalogues" |
| Coursera Arabic rows | the same API, filtered by language | `reverse-api-ingestion.js` | nightly, same step as Coursera |
| Almentor, Rwaq, Edraak, Hsoub Academy, MaharaTech | the curated Arabic list (1,757 rows: Almentor 1,346, Edraak 253, Rwaq 132, Hsoub Academy 9, MaharaTech 1), merged with the Coursera Arabic rows | `mergeArabicCatalogue` in `backend/lib/arabic-catalogue.js`, called from `reverse-api-ingestion.js` | nightly, inside the same pipeline step; nothing fetches these pages |
| Job boards (Greenhouse, Lever, Ashby, Workable and the rest) | each board's own JSON feed | `ats-jobs-ingestion.js` | nightly, step "Refresh live jobs board" |

The inventory of what each company offers as structured data - endpoint, fields, what access it
takes, and whether that was verified - is `docs/project/reverse-api-engineering/`, one file per
company, with an index that says which of them already run here.

The workflow itself is `.github/workflows/daily-catalog-sync.yml`; the steps that collect are the
four named in the table, in that order, and every one of them writes through the same catalogue
writer.

### Two scripts nothing runs, retired 26 December 2026

`read-pages.js` was a general "read this list of URLs" runner writing
`database/registry/page-reads/<source>.json`. The five providers it was written for reach the
catalogue through the curated Arabic list now (the table above), and the one boundary that outlives
that - no new fetching from Almentor course pages - makes a page reader for them the wrong tool.
Nothing called it: not the nightly, not a check, not another script.

`stale-probe-controls.js` asked each of its control postings twice, once by reading the page and once
through the ingestion's own `probeForGone`, to hold three claims: a dead control is marked and a live
one is not, a row carrying the feed's sighting sentence still reaches the probe, and a 403 is a board
that refused rather than a posting that has gone. Those three claims are asserted in
`tests/jobs-ingestion.test.js` (the live/gone/refused/timeout block), which runs in CI every night
rather than when a person remembers. Its own controls had gone stale too: a live posting that closed
reads as a stale control, not as a probe failure. A harness a person runs beside a test that runs is
a second copy of one rule, so the harness went.

## Nightly, on demand, or not at all

Three of the scripts in this folder read other people's pages. Reading a page is not free and it is
not ours: it costs the site a request and it costs us the site's patience. So a script that reads
pages says here how often it is meant to run, and what it does when a site refuses.

| script | what it is | how often | why |
| :--- | :--- | :--- | :--- |
| `harvest-posting-images.js` | producer: the picture each posting's own page publishes, written to `database/registry/posting-images.json` and onto the rows | on demand, bounded, after a job-board ingest that added postings | a page is read once and the answer is kept, so the work is the delta and never the file |
| `read-postings.js` | probe: what a posting's page says about itself, written to `database/registry/page-reads/<source>.json` | a person runs it, per source, with `--limit` | nothing ships from its output; it is evidence a person reads |

**The harvest is not a nightly crawl.** On 26 December 2026 the registry answered all 2,266 postings
in `frontend/data/jobs-live.json` - 0 never read, 2,226 with a picture, 572 with a settled "this page
publishes none" - so a nightly run would fetch 2,266 pages of other people's sites to learn nothing.
What it does nightly-shaped work for is the postings a board ingest added since: `--plan` prints how
many are left, and a bounded run reads only those (`--minutes 8 --chunk 200`). It is polite by
construction rather than by intention: pages through the pipeline's own reader at 90 requests a
minute, files at three a second to any one host, a host that answers 401, 403, 429, 451 or 503 is
dropped for the rest of the run instead of retried, and the registry is written after every chunk so
a run that is stopped keeps what it read. A picture the board publishes for every employer it lists
is refused, at the one place a picture is chosen, so a later run cannot bring it back.

**The probe is not a pipeline step.** `read-postings.js` reads the same pages to answer a different
question - does the page still show the role and the company the row claims - and writes it where a
person can read it, not where a build can. Two reasons it stays on demand: its output feeds nothing,
and the nightly already refuses a page that does not show the posting, so the harvest cannot mistake
a dead posting for one without a picture. Run it per source when the question is "are these postings
still live": `node scripts/ingestion/read-postings.js --source=lever --limit=50`.

The cards do not wait for either. `scripts/build/card-images.js` reads the registry as the record of
what each posting's page published, so an answered posting draws its picture whether or not the row
was ever stamped with it, and a posting the registry says publishes none draws its plate - which is
the true thing to draw, because it was looked at.

## Provider connectors (`providers/`)

One module per provider, each answering the same contract, so a new provider is a file plus a line in
`providers/index.js` and never a change to the orchestrator:

| verb | what it does |
| :--- | :--- |
| `spec()` | what the provider can produce, the fields a row must fill, what its terms allow |
| `discover()` | the keys the run will read (course URLs today) |
| `read({urls, state})` | one result per key: `fetched`, `not-modified` or `error` |
| `transform(raw, ctx)` | one catalogue row from one recorded response |

`requiredFields` sits on the module. A row that does not fill them is counted with the field it was
missing and dropped; the catalogue keeps the row it already had for that course.

### Run it

```bash
node scripts/ingestion/run-providers.js                       # every provider
node scripts/ingestion/run-providers.js --only=mit-learn        # one provider
node scripts/ingestion/run-providers.js --dry-run             # fetch and report, write nothing
node scripts/ingestion/run-providers.js --no-state            # ignore the ETag cache, refetch all
```

One line per provider on stdout, the same lines plus per-provider detail in
`database/registry/ingestion-run-report.json`:

```
[mit-learn] ok · fetched 2587 · accepted 2587 · rejected 0 · not-modified 0 · errors 0 · retries 0 · 8s
[catalogue] 8789 -> 9353 rows (564 added, 2023 updated)
```

`database/registry/ingestion-state/<provider>.json` holds the ETag per URL, so the next run asks
"has this changed" and a course that answers 304 costs no bytes.

### The providers and what their terms allow

| provider | rows | reuse | source |
| :--- | ---: | :--- | :--- |
| MIT OpenCourseWare (MIT Learn API) | 2,587 | **permitted** — CC BY-NC-SA 4.0: attribution, non-commercial, share-alike. The API states `license_cc: true`; each row carries the licence and its deed, and the card and details page print both. | https://ocw.mit.edu/terms/ · https://api.learn.mit.edu/api/v1/courses/ |
| OpenLearn (The Open University) | 936 | **built, not enabled** — the RDF states no licence on the course resources; the OpenLearn terms make CC BY-NC-SA the default for free courses "unless otherwise stated", and part of the set carries plain copyright. Nothing is published on that assumption. | https://www.open.edu/openlearn/about-openlearn/terms-and-conditions · https://data.open.ac.uk |
| OpenLearn dataset (data.open.ac.uk) | 936 | **enabled, metadata only** — the openlearn2 graph is named CC BY 3.0 on the dataset page, which satisfies the platform's "unless otherwise specified" clause. Covers the records, not the course material: no description field, no image, no language/level/duration because the records state none. Carries `isFree: true` on every row: that claim comes from the platform's course pages, which read "Free course" and "Free statement of participation on completion", not from the records, which state no price. | https://data.open.ac.uk/datasets · https://data.open.ac.uk/howto · https://www.open.edu/openlearn/education-development/exploring-innovative-assessment-methods/content-section-overview |
| edX | — | **dropped** — ToS §11.6 forbids access through any tool, agent, spider, robot or crawler; the catalogue API is beta and needs OAuth client credentials scoped to edX. | https://www.edx.org/edx-terms-service |
| FutureLearn | — | **dropped** — terms (a)5 forbid scripts that scrape the site and (a)3 forbids adapting or distributing their content; their API is partners-only. | https://www.futurelearn.com/info/terms |

### Rules the connectors keep

- **A free claim names the page that says it.** `isFree` may be true only on a platform listed in `database/registry/free-platforms.json`, and a platform on that list may not ship a row without the claim. `tests/free-claims.test.js` fails on either direction and on any copy of the catalogue that disagrees, so adding a platform is a deliberate edit that names a page a person can read. The rule exists because three fields have already outlived the code that wrote them: a certificate label no source states, 25 Coursera rows whose free claim the feed had stopped returning, and 936 OpenLearn rows that were free and carried no claim at all.
- No invented values. A field the source does not state is left empty, and the build guard
  (`scripts/ci/verify-data-counts.js`) fails if a rating, review count, date, enrolment count or
  verification stamp appears without a page behind it.
- Descriptions are plain text at the boundary: tags stripped, entities decoded, markdown markers
  removed. `publishCatalogue()` applies the same rule to every row it writes, including rows this
  run did not fetch.
- A merge keeps the keys the provider does not produce (the site's own `track` and `faculty`
  labels), so a refresh cannot silently relabel a course.
- Nothing shrinks: rows merge by course URL, so a thin or failed run changes nothing.
- A free claim is only what the course's own source states. `isFree: true` goes on a row when the
  source states the course is free (or states an audit option, which the ingestion reads as free);
  a provider-level assumption is not a source, and a blank is the honest answer when the source
  says neither. A label the code no longer derives must not survive in a stored row: a stored row
  only changes when a run reaches it, so `verify-data-counts.js` fails on any certificate label that
  reads as an access claim and is not one the ingestion can produce.
- A re-fetch keeps every stored value the incoming record has nothing for. Absence is not a value:
  the two exceptions are `isFree` and `certificate`, whose clearing is the point, and nothing else
  may be dropped by omission.

### Tests

`tests/providers.test.js` pins each provider to one recorded real response
(`tests/fixtures/providers/`), plus the contract: isolation between providers, the retry count, the
validation gate, the merge, and the terms refusal of the two blocked providers. It runs in `npm test`.

## What the nightly no longer writes: provider marks

The nightly used to fetch up to forty provider logos a night into `frontend/assets/logos/`, from
Google's favicon proxy for any provider whose domain it could guess and from the Coursera partner logo
URL when the API carried one. It stopped on 27 December 2026, for two reasons and both are the owner's:

- **A favicon is not a provider's mark** (23 December). A 128px site icon standing in for an
  institution's mark is the wrong thing drawn at the right size.
- **It wrote no provenance.** A mark's source is one string in
  `frontend/assets/logos/manifest.json`, and `scripts/ci/mark-source.js` refuses a drawn mark with no
  manifest entry at all. The fetcher wrote none, so every night it manufactured files the repository's
  own guard is written to reject the moment anything draws them.

The 2,273 files already in the folder stay, and so does every `logo_file` that names one. They are what
the mark rendering draws from and what the marks work measures legibility against, and
`tests/image-paths.test.js` fails when a page references a path that does not exist - so their fate
moves with the rows or not at all. When the three-axis floor settles where a mark comes from, that
decision brings its own writer and its own provenance.

**So: the logos folder looking empty is not a fault to fix.** Before re-enabling anything, read the
comment where the fetcher was in `reverse-api-ingestion.js`, then read `scripts/ci/mark-source.js`.

## Coursera pipeline (`reverse-api-ingestion.js`)

Paginates the Coursera public API with rate limiting, verifies the canonical open-course URLs, and
merges what it fetched into the three catalogue copies. The files are a union: a record fetched today
replaces the same record from yesterday, and a record not fetched today is kept.

```bash
node scripts/ingestion/reverse-api-ingestion.js            # one-off sync
node scripts/ingestion/reverse-api-ingestion.js --daemon   # runs every SYNC_INTERVAL_HOURS
```

## Jobs (`ats-jobs-ingestion.js`)

Pulls postings from employers' own ATS feeds (Greenhouse, Lever, Ashby, Workable, SmartRecruiters,
Recruitee, Amazon.jobs) into `frontend/data/jobs-live.json`. Every field is read from the feed or left
empty; rows merge by key, so a partly failing run never shrinks the board.

### Where each board publishes the posting

A card and the details page print one plain-text description per posting. Five of the seven boards
split that text across more than one field, so the row keeps every block the board publishes, in the
order it publishes them, and drops a block that only repeats one already kept.

| board | the posting lives in | what the row keeps |
| :--- | :--- | :--- |
| Greenhouse | `content` on the board list (`?content=true`) | the whole HTML body |
| Lever | `descriptionPlain` (opening and body), `lists[]` (heading plus HTML), `additionalPlain` | all three; reading `descriptionPlain` alone drops the requirements |
| Ashby | `descriptionHtml` | the whole HTML body |
| Workable | `description` (the whole posting), and `requirements` where a board fills it | both |
| SmartRecruiters | nothing on the list endpoint; `jobAd.sections.{companyDescription,jobDescription,qualifications,additionalInformation}` on the posting itself | all four sections, one request per posting kept |
| Recruitee | `description`, `requirements`, and the same text again under `translations.en.description` | description and requirements, the repeat dropped |
| Amazon.jobs | `description`, `basic_qualifications`, `preferred_qualifications`, and `description_short` (a one-line teaser) | the posting and both qualification blocks; the teaser only when the posting is missing |

Skills are only what the posting itself names: the words in its own text that the vocabulary in
`database/mongodb/ats_keywords.json` matches. None of the seven boards publishes a skills list on its
feed. What they publish beside the text is a category (Ashby `department`/`team`, Workable
`function`/`industry`, SmartRecruiters `function`/`industry`/`experienceLevel`, Amazon
`job_category`/`job_family`, Lever `categories.team`), and a category is not a skill the role wants.
The one board that publishes tags is Recruitee, in `tags`.

### The picture a posting publishes (`harvest-posting-images.js`)

A posting card had no picture because nothing had looked: the jobs file carried no image field and
the build's job loop wrote tier 2 for every row. Measured on 163 live posting pages across the seven
boards plus 25 internship pages (2026-12-20), no page publishes a poster. What they publish is the
employer's own mark, and the board decides the shape: greenhouse and lever serve the employer's logo
file, smartrecruiters a 300x300 social logo, workable a square "We're hiring" card, ashby either an
org-theme-logo or a wider org-theme-social card, recruitee a 1280-1920px careers banner. Amazon and
part of workable serve one image for every employer they list; that is the board's furniture and it
is refused, because a card showing it would show the board's brand on the employer's posting.

```bash
node scripts/ingestion/harvest-posting-images.js --plan
node scripts/ingestion/harvest-posting-images.js --source=greenhouse --limit=50
node scripts/ingestion/harvest-posting-images.js --stamp-only     # write the answered ones onto the rows
node scripts/ingestion/harvest-posting-images.js --run            # every posting in the file
```

It writes `database/registry/posting-images.json` (the url, its kind, the rule that chose it, the page
it was read from, its pixels and the sha256 of the bytes that url served), mirrors the surviving ones
into `frontend/data/card-images-og.json` as `job:<id>` / `internship:<id>`, and with `--stamp-only` or
`--write-rows` puts `thumbnail` and `image` on the rows themselves. The nightly ingest carries both
fields forward on a re-fetch, the way it carries a page read.

The page reader runs on the http tier only. That is not a shortcut: the picture is in the page's
head, and a board that serves a JavaScript shell still publishes its og:image in the HTML it sends -
measured on 25 workable pages, every one carried it in the served head while the reader marked the
page unreadable for text. `--browser=auto` is there for a board that turns out not to.

### Salary, and what is not one

A figure in a posting is not pay by being a figure. The same blurb carries the company's funding
round, its revenue, how many clients it has and how much it has under management, and taking the
first currency figure in the text made all of them salaries: a Series B amount shipped as `$67.5`
and a Fortune 500 firm's revenue shipped as `$16.1`, printed under "Salary" on the card, the
details page and the comparison table. `salaryFromText` now takes a figure only when the figure
carries a pay period or a salary word sits within 140 characters of it, and never when a magnitude
suffix (`M`, `B`, `K`, `million`, `billion`) sits against it.

The rows already shipped were cleaned by that rule on 2026-12-11: 169 of the 747 postings that
stated a figure had it cleared, in `frontend/data/jobs-live.json` and in the registry copy, and
`meta.with_salary_stated` was recomputed with `scripts/ci/recompute-jobs-meta.js`, so the block now
says 578. `docs/project/DATA_RUN_REPORT.md` still prints 747 in its jobs field table, because that page is
written by `npm run report` and no harvest has run since. The next run corrects it; nothing else
should, since the page's own note says it is not written by hand.

### Run it

```bash
node scripts/ingestion/ats-jobs-ingestion.js                                     # the nightly run
node scripts/ingestion/ats-jobs-ingestion.js --refresh-only --max-per-board=5000
```

The posting's own words live outside the jobs file, the way the course catalogue keeps its full
text in `frontend/data/descriptions/`. `frontend/data/jobs-live.json` carries a 240-character
excerpt per posting plus `description_shard`, the shard file that holds the rest; the details page
fetches the one shard it needs. The shard is chosen from the posting's `apply_url`, its stable key,
so a row keeps its shard across runs.

`--max-per-board` caps how many postings of each board become rows, and the cap is applied before a
row is built: a board with 4,500 postings must not build 4,500 rows to keep 25. `--refresh-only`
re-reads the postings the file already holds and adds none, so a run that exists to fill in a field
cannot change the population the site's counts are keyed to.
