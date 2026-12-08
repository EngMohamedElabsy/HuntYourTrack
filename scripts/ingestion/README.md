# HuntYourTrack ingestion

Two layers live here. The provider layer is the one that grows the catalogue; the Coursera pipeline
is the older one and still runs nightly for Coursera and the verified open-course list.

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
| OpenLearn dataset (data.open.ac.uk) | 936 | **enabled, metadata only** — the openlearn2 graph is named CC BY 3.0 on the dataset page, which satisfies the platform's "unless otherwise specified" clause. Covers the records, not the course material: no description field, no image, no language/level/duration because the records state none. | https://data.open.ac.uk/datasets · https://data.open.ac.uk/howto |
| edX | — | **dropped** — ToS §11.6 forbids access through any tool, agent, spider, robot or crawler; the catalogue API is beta and needs OAuth client credentials scoped to edX. | https://www.edx.org/edx-terms-service |
| FutureLearn | — | **dropped** — terms (a)5 forbid scripts that scrape the site and (a)3 forbids adapting or distributing their content; their API is partners-only. | https://www.futurelearn.com/info/terms |

### Rules the connectors keep

- No invented values. A field the source does not state is left empty, and the build guard
  (`scripts/ci/verify-data-counts.js`) fails if a rating, review count, date, enrolment count or
  verification stamp appears without a page behind it.
- Descriptions are plain text at the boundary: tags stripped, entities decoded, markdown markers
  removed. `publishCatalogue()` applies the same rule to every row it writes, including rows this
  run did not fetch.
- A merge keeps the keys the provider does not produce (the site's own `track` and `faculty`
  labels), so a refresh cannot silently relabel a course.
- Nothing shrinks: rows merge by course URL, so a thin or failed run changes nothing.

### Tests

`tests/providers.test.js` pins each provider to one recorded real response
(`tests/fixtures/providers/`), plus the contract: isolation between providers, the retry count, the
validation gate, the merge, and the terms refusal of the two blocked providers. It runs in `npm test`.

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
