# Decision: the rows with no named source stay, and the number may only fall

**Date:** 2026-12-11
**Status:** decided; the removal was built, measured on 22 December 2026 and closed (see
[Reconsidered on 22 December](#reconsidered-on-22-december-2026-the-removal-is-closed))
**Applies to:** the catalogue, the connections panel, the README figures, and anything a demo says
about where a course came from

## The question

2,528 catalogue rows were recorded on 10 Dec as belonging to no connector in the repository. A row
the repository cannot re-read is a claim it cannot back: if the page behind it moves or dies, the
catalogue keeps asserting the course. The choice was to remove those rows or to say in the
repository where they came from.

## What was measured

On the 10,069-row catalogue at 1012d466, every row falls in exactly one class:

| class | rows | what it means |
| :--- | ---: | :--- |
| backed by a collector | 7,529 | a connector in this repository produces the platform: MIT OpenCourseWare (`scripts/ingestion/providers/mit-learn.js`), OpenLearn (`openlearn.js`, `openlearn-dataset.js`), Coursera (the reverse API) |
| platform named, no collector | 827 | `frontend/data/provider-connectors.json` names the platform, so the repository can say where the row came from, but nothing here reads it: edX 699, FutureLearn 99, Udemy 10, Lecturio 4, Codecademy 4, DataCamp 3, Grow with Google 2, Pluralsight 2, four platforms with one row each |
| no named source | 1,713 | neither a connector nor the platform map names it: 1,706 carry no platform at all, 7 carry a spelling the map does not hold (edX / Harvard CS50 3, Microsoft Learn 3, Cisco NetAcad 1) |

The 2,528 from 10 Dec is the last two rows of that table on a catalogue that then held 10,241
rows: 827 plus 1,713 is 2,540 today, and the difference is the catalogue moving under it, not a
different finding. Two numbers for one question is how a figure stops being trusted, so this
decision uses one: **1,713 rows with no named source, printed on the site, held by a ceiling.**

The count is not a new one. It is what `backend/lib/pipeline-connections.js` already computes for
`/api/v1/connections`, and what `scripts/verify/records.js` computes a second way with a test
keeping the two in agreement. The README states it in prose. What was missing is that nothing
stopped it from growing.

## Decision

1. **The rows stay.** They are the catalogue, and cutting 1,713 of 10,069 rows is not a correction,
   it is a different site with a different number on every page. The site already says how many of
   its rows no connector explains, in the README and on the connections panel, so a reader is not
   being told the catalogue is fully traceable when it is not.
2. **The number is held by a ceiling that may only fall.** `database/registry/unbacked-catalogue-rows.json`
   records the ceiling and the measurement it came from; `scripts/ci/verify-unbacked-rows.js`
   recomputes the count with the pipeline's own function and fails when it is higher. When it comes
   out lower, the ceiling comes down in the same commit with the reason.
3. **The removal is not a patch to shipped files.** It was built as a pipeline job, with the
   acceptance criteria below, and then closed on the numbers: see the next section. It is still not
   done by editing shipped files, for the reason after that.

## Reconsidered on 22 December 2026: the removal is closed

The removal was built against the 34,454-row catalogue of that morning, in the shape the scheduled
job describes: the 1,704 rows with no platform at all, recorded one by one in
`database/registry/course-corrections.json`, the two catalogue copies pruned, every derived file
rebuilt. The branch was measured and then dropped without a pull request. The four numbers a
visitor would have seen the morning after are the reason.

| | before | after |
| :--- | ---: | ---: |
| courses | 34,454 | 32,750 |
| providers | 5,476 | 5,476 |
| providers with courses | 1,263 | about 495 |
| country chips | 134 | 38 |

The rows are 5% of the catalogue and 61% of the providers that have courses, because the
institutions with no connector are the small ones: 768 of the 814 providers the removal touched
would have lost every course they had, among them the Technical University of Valencia, the
University of Hamburg, Syracuse, Masaryk, Vilnius, Monterrey Tech, JPMorgan Chase and Fortinet.

And the country filter loses more than a count. Ninety-six of the 134 chips rest on rows no
connector can re-read, so the chip goes with the rows: Egypt from 18 courses to none, and with it
Kenya, Nigeria, Ghana, Cameroon, Ethiopia, Uganda, Tunisia, Algeria, Bangladesh, Pakistan, Sri Lanka,
Indonesia, Peru, Ecuador and Colombia. The African continent leaves the filter entirely, and so does
South Asia. Of the 134 chips, 34 are mixed and only three countries are backed end to end (Qatar,
Sudan, Uruguay; the fourth fully backed key, "Central Asia", is a region label that the country
filter is holding as if it were a country).

That is not a correction of the data, it is the loss of the coverage, and a site that removes a
country because it cannot re-read it is less honest than one that prints the number and says where
its coverage comes from. So the removal is closed. A row leaves the catalogue only when a link
sweep proves the page behind it is gone, one row at a time, with the evidence recorded per row: a
dead page is a fact about the course, while "no connector here reads it" is a fact about this
repository.

### What the ceiling means

The ceiling is not a temporary embarrassment to be engineered away. It is the price of the
geographic coverage: almost every country outside the platforms this repository reads is carried by
a row no collector here can re-read, and the ceiling is the record of how many rows that is. It may
still only fall, and it falls in two ways, both of them work: a connector built for those
institutions, or a page proven dead. It does not fall by deleting the rows that carry the map.

## Why the removal is not a patch

The shipped JSON is output: `scripts/export/frontend-data.js` writes it from the database, and
`npm run data:check` fails when a file on disk is not what the database would produce. A row deleted
from `frontend/data/courses-catalog.json` and not from the database is restored by the next export,
and the counts, floors and README figures around it disagree in the meantime. That is the same
defect that closed the 1.040 duplicate PR on 11 Dec: a change the pipeline undoes is a divergence
with a countdown on it.

## What would make a row backed

A collector for its platform. `scripts/ingestion/providers/` is where that goes; the platform map
already names most of these platforms, so the work is a connector per platform (edX and FutureLearn
first, 798 of the 827 named rows) and, for the 1,713, finding the harvest that produced them in the
first place. `backend/lib/board-names.js` records that the opportunities harvest is not in this
repository; this is the same gap on the course side.

## The scheduled job, and how it is judged

Remove a class of rows only when the pipeline can do it, in this order:

1. A connector, or an explicit drop rule in the seed, that decides per platform whether its rows
   stay. The decision is recorded per platform, not per row.
2. The seed change, then `npm run data:export` so the catalogue, `counts.json`, `providers.json`,
   `provider-courses.json`, `country-courses.json` and the description shards are written by the
   pipeline. No derived file is edited by hand in that commit.
3. `data-floor.json` floors lowered in the same commit, with the reason, and `README.md`'s figures
   updated in the same commit: the courses total, the page total, the empty-startDate count, and the
   sentence that carries 1,713.
4. `npm run data:check` on the post-migration tree, `verify-data-counts`, `data-floor --check`,
   `verify-course-shards`, `recompute-jobs-meta`, and this ceiling lowered to the new number.
5. One commit, with the before and after counts in its message.

Acceptance: `npm run data:check` reports 0 files changed on the migrated tree, the ceiling equals the
measured number, and the site prints the number the catalogue holds.
