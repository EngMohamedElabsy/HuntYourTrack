# Course enrichment: filling the fields the cards are missing

Most catalogue rows ship a title, a provider and an enrolment link, and nothing else: on the commit
this was built against, 3,728 of 10,063 rows had no description and 9,246 had no skills, which is why
the cards show no detail. This directory reads each course's own provider page and records what that
page says, so the empty fields can be filled from the page instead of from a guess.

Three steps, each with its own file, so a run can stop anywhere and the next one continues:

```bash
node scripts/enrichment/read-course-pages.js --limit=200      # fetch pages -> database/registry/page-reads/courses.json
node scripts/enrichment/build-course-enrichment.js            # page reads -> database/registry/course-enrichment.json
node scripts/enrichment/apply-course-enrichment.js --write    # document -> the three catalogue copies, the description shards, the course shards
```

On a machine with the database the third step is not needed: the seed reads the same document
(`backend/lib/course-enrichment.js`), so `npm run seed && npm run data:export && npm run shards:build`
writes the same rows. The applier exists so the projection can be produced and checked without one,
and it replays the seed's own rule over the whole tree before it writes anything.

## Where to pick up

```bash
node scripts/enrichment/read-course-pages.js --limit=2000   # continue from where the last run stopped
node scripts/enrichment/coverage.js                         # how many rows carry each field now
node scripts/enrichment/coverage.js --refused               # every host the reader does not read, and why
```

The first command is the whole resume: a page already in
`database/registry/page-reads/courses.json` is not fetched again, so `--limit` counts new pages, not
work already done. After reading, the second and third steps at the top of this file turn the reads
into the catalogue; `coverage.js` then says what the cards hold. Nothing needs to be cleaned up
between runs.

## What a field may be filled from

| field | where the value comes from | refused when |
| :--- | :--- | :--- |
| `description` | schema.org `Course.description`, else `og:description`, else `<meta name="description">` | shorter than 60 characters, longer than 4,000, carrying markup, or already on another row |
| `level` | schema.org `Course.educationalLevel`, else a line labelled Level / Study level / Course level | longer than 90 characters, or not starting with a capital or a digit |
| `duration` | a line labelled Duration / Course length / Length of course | the ISO-8601 machine form (`P4Y`), or anything that is not the page's own words |
| `certificate` | schema.org `Course.educationalCredentialAwarded` **when the page itself prints it**, else a line labelled Certification / Credential / Award / Certificate | an access claim ("free audit", "verified option"), which is the label the build guard exists to stop |
| `skills` | the items of a list under a heading that names itself: "Skills you'll gain", "What you'll learn", "Learning outcomes", "Topics covered" | fewer than 2 or more than 12 items, or items that are sentences |

Nothing is summarised, split out of prose, translated or mapped. A paragraph is never mined for
skills, and a page that states no duration produces no duration: an empty field is the answer, and a
plausible one is a claim nobody can check. A fact only ever fills a field the row leaves empty, so a
row that already states a value keeps the catalogue's own.

## Politeness and the terms of the sites being read

* `database/registry/enrichment-terms.json` records, per host, whether it may be read and the
  evidence for that decision. A host recorded `do-not-read` is never fetched, however empty its
  rows are: **edX** (robots.txt disallows `/learn/`), **FutureLearn** (terms forbid scraping),
  **open.edu** (OpenLearn carries no licence on the course resources) and **udemy.com** (answers 403).
  MIT OpenCourseWare is read: its content is CC BY-NC-SA 4.0 and every MIT row already ships the
  licence and its deed. **Coursera** is read by this reader in the test build; what it takes from a
  page is held in the page-reads file and is not shipped.
* robots.txt is read for every host and obeyed, longest match wins, `Allow` beats `Disallow`.
* One request at a time per host, `--min-interval` between them (2 s by default), at most
  `--concurrency` hosts in flight (2 by default).
* A 429 waits out its `Retry-After`; a 403/401/451 is a refusal and the host is skipped for the rest
  of the run rather than retried; three failures in a row skip the host too. Skips are written to the
  state file with the reason, and `--retry-refused` asks once more.

## What the run leaves behind

* `database/registry/page-reads/courses.json` — one record per page: the URL, the status, the day,
  and the values the page stated with the words they were read from. This is the run's state, so it
  is also its resume point.
* `database/registry/course-enrichment.json` — the facts the catalogue may take, one entry per
  course, each naming the page, the day and the quote. This is the file a reviewer reads.
