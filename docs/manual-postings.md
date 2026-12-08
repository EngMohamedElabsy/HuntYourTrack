# Adding a course, an internship, a job or a provider by hand

Some providers will never be reachable from a collector. For those, an administrator can add the
row by hand, and this page says how, what it is allowed to contain, where it lands and what it
cannot do.

## Why it is a local screen and not a page on the site

The deployed site is static files on GitHub Pages and the API origin it points at does not resolve,
so a form on the site has nowhere to write: a row saved into MySQL would change nothing a visitor
sees. What reaches a visitor is a file in this repository, because Pages serves the repository.
The screen therefore runs on the machine that holds the checkout and writes the real file:

```bash
npm run admin:manual          # http://127.0.0.1:4400
```

The same tool from the command line, for a row kept in a file:

```bash
npm run admin:manual -- --list
npm run admin:manual -- --check
npm run admin:manual -- --add row.json --as you@example.com
npm run admin:manual -- --remove manual-course-1a2b3c4d5e
npm run admin:manual -- --publish -m "Add the MaharaTech Java course"
```

## What he actually clicks

1. `npm run admin:manual` prints a localhost address. Opening it shows the form and every row that
   currently ships.
2. Pick Course, Internship, Job or Provider, fill the fields, press **Check the link and save**. The tool
   opens the URL, records the HTTP status and the final address after redirects, builds the row,
   runs the rules below, and writes `frontend/data/manual-postings.json`.
3. **Publish** runs `scripts/ci/verify-data-counts.js` and, only if it passes, commits that one file
   and pushes it. GitHub Pages redeploys from the push in about a minute.
4. Editing is the same form (press Edit on a row); removing is the Remove button on the row.

## The minimal factual card

For a course the form asks for the title, the provider, the link out, and optionally the language,
the level, the subject and the price. It does **not** ask for a description or an image, and the row
it builds carries neither: the Egypt research found no Egyptian or Arab platform that grants a
republication licence, so a card for those providers is facts we read plus a link to their page,
never their prose or their artwork. The description field, when used for an internship or a job, is
capped at 600 characters and is meant to be the administrator's own sentence, not a paste.

Every row records where it came from: `manual.addedBy`, `manual.addedAt`,
`manual.factsReadFrom` (the page the facts were read on, defaulting to the link out) and
`verification` with the HTTP status and date of the check.

## What a row has to pass

`scripts/ci/manual-checks.js` holds the rules, and both the admin screen and the build guard call
it, so a row cannot be saved that the build would reject:

- a title, a provider and an `http(s)` URL that resolves when the row is saved;
- the catalogue's own rules: no field the source never stated (a rating, an enrolment count, a
  start date, a verification tick), a region only from the list a provider record carries, no
  workplace word in a pay field;
- `source: "manual"`, an id beginning `manual-`, and the provenance above;
- no duplicate of a collected row: the same id or the same canonical URL already in
  `courses-catalog.json`, `opportunities.json` or `jobs-live.json` is refused, because a manual copy
  would double the posting and move a number the collector owns.

A job row is built by the jobs ingestion's own `makeRow()`, so it carries the same cleaned text, the
same skill rule (only words the posting itself uses) and the same country read as a collected one.

## Where the row lands

| File | What changes |
| --- | --- |
| `frontend/data/manual-postings.json` | the only file the tool writes: one object per row, with its provenance |
| `frontend/data/counts.json` | **nothing**. Counts are built from the collected files alone |

The pages read the manual file beside the collected data: `frontend/js/manual-postings.js` loads it,
the courses directory, the internships list and the jobs board merge it in, and each card is marked
`Added by admin` with the author and date. The admin panel's **Hand-added postings** table lists
every row that ships with its link check, on any device.

## What it cannot do

- It cannot write `courses-catalog.json`, `opportunities.json` or `jobs-live.json`; the tool has no
  code path that opens them for writing, and the guard fails the build if a manual marker ever
  appears inside one.
- It cannot change a count. `counts.json` is rebuilt from the collected files, and the guard fails
  if the number ever equals the collected rows plus the manual ones.
- It cannot rescue a collector regression: the floors and the no-drop check compare the collected
  files with the last commit, so a night that fetches nothing still fails however many rows were
  added by hand.
- It cannot bypass the gate: the screen and the guard run the same function.

## The cost

The screen needs Node 18+, this repository checked out, and a git credential that can push, which
is the same thing needed to work on the project at all. Every change is a commit and a Pages
redeploy, so a row is live in about a minute rather than instantly.

## Providers

A provider is added the same way, and it is the one kind where a hand-added row carries no
catalogue counts of its own: `course_count` is 0, `has_courses` is false and `coverage_source` is
`manual`, because nobody has collected a course from it yet. It appears in the provider directory
with the same "Hand-added" badge, and it is not linked to a provider page that does not exist.
Fields: name, provider type (university, company, individual publisher, platform, other), country,
region, language, website, and the page its facts were read from.

## The provider and connector picture, and its CSV

The admin shows one row per provider the site knows, and the same rows are downloadable as a CSV:

- on the site: the admin page's "Provider and connector picture" card, which downloads
  `frontend/data/provider-connectors.csv`;
- locally: the same card, plus **Rebuild the file**, which reruns the generator;
- from the command line: `node scripts/admin/manual-admin.js --export out.csv` or
  `node scripts/admin/manual-admin.js --rebuild-connectors`.

Both files are written in one run by `scripts/admin/build-provider-connectors.js`, which reads the
same places the backend seed reads: `database/registry/provider-coverage.json` (the harvest's own
classification: 246 platform partners, 904 providers with their own course pages, 4,181 with
neither), the shipped provider file, the connector modules under `scripts/ingestion/providers`, and
the ATS board list in `scripts/ingestion/ats-jobs-ingestion.js`.
They are written together so the file he downloads and the file the site reads cannot disagree.

Columns, and what each one actually means:

| column | meaning |
| --- | --- |
| Provider, Provider slug, Provider type | the provider as the catalogue holds it |
| Country, Region, Website | its own record; region uses the site's region names |
| Connector type | the best route to the provider, most specific first: `ats` (a company's board on an applicant tracking system), then `platform-partner` (through a platform's own catalogue), then `site-crawl` (our crawler hits the provider's own pages), then `unknown` (nothing in the repository reaches it) |
| Also reachable via | every other route the harvest records for that provider, semicolon-separated; empty when there is only one. A provider reached both through a catalogue and from its own pages reads `platform-partner` above and `site-crawl` here, so one value never loses a fact |
| Source / board reference | for an ATS board, `source:slug`; for a platform connector, the platform and connector name |
| Endpoint, Auth | the address and the auth style the connector declares |
| Secret registered | `yes`, `no` or `unknown`. **Never a value.** `unknown` means nothing is attached, so the question is unanswered |
| Secret name | the name of the variable a connector reads, at most. Never a value, never a fragment of one |
| Last checked at, Last status, Consecutive failures, Next check at, Next status | the run history, or `unknown` where no run has been recorded |
| Reason source unknown | why the connector type is unknown: `listed only; nothing reaches it` or `reached only through the platform catalogue` |

Two things the file says out loud rather than hiding:

- An `ats` row is a **board**, not a vendor: one row per provider that has a board, so 57 boards
  across 7 systems (greenhouse, lever, ashby, workable, smartrecruiters, recruitee, amazon).
- `unknown` is not a guess at "no connector". It means this repository holds no connector that
  reaches that provider. Anything the backend knows and this checkout does not would be marked
  `unknown` here, which is why the guard fails on a stale CSV and why the generator should read the
  seed's own input once the connector table lands.

No value of any credential is in either file, and the code path that builds them cannot read one:
the registry stores names, and `scripts/ci/verify-data-counts.js` scans both files for anything
key-shaped (GitHub tokens, `sk-`, AWS key ids, private keys, bearer tokens, long hex runs) and fails
the build rather than ship one.

## Importing a CSV of cards

A file of factual cards is imported through the same validator as the form, because typing hundreds
of rows by hand is not a thing anyone will do:

```bash
npm run admin:manual -- --import cards.csv --as you@example.com            # course rows by default
npm run admin:manual -- --import cards.csv --kind provider --as you@example.com
npm run admin:manual -- --import cards.csv --dry-run                       # check every row, write nothing
```

On the admin screen it is the **Import a CSV of cards** card: choose the file, pick the kind, press
Import. The page reports every line, `ok` or `FAIL` with the reason.

What the file needs: a title, a provider and a url column. A header may name them however it likes
as long as one of the known words is in it (`title`/`name`/`course`, `provider`/`institution`/
`company`, `url`/`link`/`website`), and it may also carry `subject` (which becomes the card's
category), `language`, `level`, `region`, `country`, `free`, `provider type`, `source` and `note`.
A level or region written in the wrong case is matched to the vocabulary the validator enforces;
a value that is not in that vocabulary is left exactly as the file wrote it and fails visibly.

The rules, which are the same ones a typed row meets:

- **All or nothing.** Every row is validated and every link opened before anything is written. One
  bad row means no rows are written, and the report names the failing line and why. A partial
  import is never silent.
- **Provenance is a field, not a note.** Each imported row records `addedBy`, `addedAt`,
  `importedFrom` (the file name), `importBatch`, and `factsReadFrom` (the page its facts came from,
  the row's own url unless the file names a source column).
- **A link must answer.** The row is refused if its URL does not resolve, if the page says it does
  not exist, or if it lacks a title or a provider.
- **A title the page contradicts blocks the row.** The importer compares the title in the file with
  the page's own `<title>`. When they share almost nothing, the line is refused and the report quotes
  what the page calls itself. A plausible wrong title on a card is the failure this path exists to
  prevent, and a warning that scrolls past is not protection in a batch of hundreds.
- **Unless the check could not run.** Course pages often redirect to a login or enrolment page, whose
  title has nothing to do with the course. So: if the final URL is the same page as the requested
  URL, a mismatch blocks the row; if the site redirected somewhere else, the row is marked
  **unverifiable** rather than wrong, it is listed separately with the final URL it landed on, and it
  still lands. Nothing ships with a title we checked and found wrong; nothing is blocked by a check
  that could not run.
- **A human can accept a named line.** `--accept 12,40` (or the accept list on the API) carries those
  lines through a mismatch, and the row records who accepted it and when in its provenance.
- **Re-importing the same file updates.** A row's id comes from its URL, so a second import replaces
  those rows, keeps the original author and date, and records who edited it and when. No duplicates.
- **A manual row still cannot shadow a collected one.** The guard runs over the merged file before
  it is written, exactly as it does for a typed row.
