# Search counts: three surfaces, two implementations

A visitor who searches "data" sees one number in the header dropdown, one on the results page
tabs, and one on the catalog page's result line. They are produced by two different pieces of
code and, for the API, a third. This note says where each number comes from and what the
differences are, so nobody has to rediscover them from a bug report.

Measured at `c66aef34` (the commit the lite server was running for these numbers).

## Where each number comes from

| Surface | Code | What it counts |
| --- | --- | --- |
| Header search dropdown | `frontend/js/catalog-store.js`, `HYT_SEARCH.searchAndRank` | the catalog the browser has loaded, plus the admin rows |
| Results page tabs (`pages/search.html`) | same scorer, run again on the results page | the same arrays, so it agrees with the dropdown |
| Catalog page result line (`pages/courses.html`) | `filteredCourses.length` | the rows it can page through, at 24 per page |
| `GET /api/v1/courses?q=` | `backend/routes/catalog.api.routes.js`, `courseFilters(q)` | `MATCH ... AGAINST (... IN BOOLEAN MODE)` plus `LIKE` on title and provider name, over the `courses` table |

The page scorer matches whole words: `tokenMatchesField` wraps each token in `\b...\b` and has
special cases for `ai` and `ccna`. The API matcher is MySQL full-text boolean mode plus a `LIKE`,
which matches substrings. The two also see different row sets: the page includes the 457 rows in
`frontend/data/manual-postings.json`, and the API never loads them.

## The numbers

Courses for the same query, page versus API:

| Query | Page (dropdown, tabs, catalog line) | `GET /api/v1/courses?q=` | Difference |
| --- | --- | --- | --- |
| `data` | 950 | 962 | API +12 |
| `python` | 192 | 138 | API -54 |
| `zzzznotathing` | 0 | 0 | none |

The disagreement runs in both directions, so it is not a fixed offset that a caller can correct
for. A client that trusts the API total will sometimes over-count and sometimes under-count
against the list a visitor can actually page through.

## Which one is right

The page. Its number is the length of the array it paginates, so the total it prints is the
number of rows a visitor can reach: for "data", the last page is 40 and reads
"Showing 937-950 of 950 records"; with no query the last page is 446 and reads
"Showing 10,681-10,698 of 10,698 records". The API total is a separate count query over a
different row set with a different matcher.

The results page's own arithmetic holds: Courses + Internships + Jobs + Providers equals All
(950 + 51 + 748 + 209 = 1,958 for "data"). `tests/search-count-agreement.spec.ts` pins that, and
pins the dropdown against the results page's Courses tab, for `data`, `python` and
`zzzznotathing`, so a build where one surface drifts from the other fails in CI instead of
shipping.

## Planned

After the submission: make `?q=` report the same total the page would show for the same query,
by sharing the scorer with the API (one ranking implementation) and having the API load the
admin rows the way the page does. That is a change to the API's matching, not to its response
shape, and it is deliberately not being done in the days before the deadline.
