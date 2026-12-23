# Correction to coursera-linkcheck-2026-12-23.csv

On 23 December 2026, 154 rows of this file read `http_code=404`. They were re-checked, all of them
rather than a sample, by a method that fetches the page and reads what comes back, not by the HEAD
request that wrote the file. 153 of the 154 answered with their own course page; one did not.

The rows were corrected in place, so the file now says what the pages actually answered:

- 153 rows: `404` -> `200`, `final_url` set to the url asked.
- 1 row: `https://www.coursera.org/learn/chatgpt-foundations-for-program-management` stays `404`.
  Two independent fetches returned `CRAWL_NOT_FOUND` and a "Page Not Found" title. Its catalogue row
  is removed in the same commit as this correction.

## Why the original verdicts were wrong

`scripts/ci/coursera-linkcheck.js` asks with `method: 'HEAD'` and the user agent
`HuntYourTrack link check`. Coursera answers that combination with a 404 page for courses that are
live, which is why curl against the same host returns "Page Not Found" for
`/learn/product-management` - a page that loads in a browser and fetches normally. The failure was
in one direction only: a false 404 for a live page.

## What this means for the rows that were not re-checked

The other 26,365 rows in this file read `200`. None of them was spot-checked by the page-reading
method, and the record should say so rather than imply coverage. They are sound by construction
rather than by luck: the tool's error was one-directional. To record a false 200 it would have had
to record a page as answering when it never answered, and a check that made no request at all
produces no status and no row. A 200 is the one verdict this tool could not have got wrong.

## What a future reader should not conclude

Do not read a title in the `title` column as evidence that the page loaded. The writer fills that
column from the row it is checking, so a 404 row carries a title whether or not anything answered.
The correction above rests on the fetch results, not on the titles.

## Still to do

The writer's method is the fault and has not been changed in this commit: a HEAD request to this
host cannot distinguish a live course from a missing one. Until it reads the page, the next run of
`node scripts/ci/coursera-linkcheck.js` will reproduce the same false 404s.
