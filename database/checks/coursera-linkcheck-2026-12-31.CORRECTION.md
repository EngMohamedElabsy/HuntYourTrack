# Correction to coursera-linkcheck-2026-12-31.csv

The 31 December run of `scripts/ci/coursera-linkcheck.js` asked all 26,654 distinct Coursera URLs
the shipped catalogue carries and reported 5 rows as `404`. Four of those five were live pages.

## What was wrong

The script asks with a HEAD request, and it confirms a 404 with a page fetch whose verdict it
records in `confirmed_by` as `browser`. On 31 December all five 404s carried `confirmed_by=browser`,
so the confirmation step did not save the file from the same error the 23 December correction
described: Coursera answers this tool's requests with a 404 page for courses that load normally in
a reader's browser. The failure is one-directional again - a false 404 for a live page - and a 200
remains a verdict the tool could not have got wrong.

## The four rows that were corrected in place

Each was re-asked by fetching the page and reading what came back; each returned its own course page
with its title and provider. The rows now read `200`, `final_url` set to the url asked,
`confirmed_by=page`:

- https://www.coursera.org/learn/information-systems-management - "Information Systems Management" | Pearson
- https://www.coursera.org/learn/managing-cash-and-credit - "Managing Cash and Credit" | Pearson
- https://www.coursera.org/learn/product-management - "Product Management" | Universidad de Palermo
- https://www.coursera.org/learn/opioid - "Impacting the Opioid Crisis: Prevention, Education, and Practice for Non-Prescribing Providers" | University of Michigan

## The one that stays 404

https://www.coursera.org/learn/strategy-business-intelligence-and-information-systems -
"Strategy, Business Intelligence, and Information Systems" | Pearson. Two independent page fetches
returned `CRAWL_NOT_FOUND` with no title, which is the same verdict the 23 December correction
recorded for the one row it could not save. It is recorded as a dead link rather than corrected.

## What a future reader should not conclude

That this file is evidence of 26,649 live pages because only one row reads 404. It is evidence that
the tool asked all 26,654 and that one answered nothing; the other 26,649 were not each re-checked by
the page-reading method, exactly as the 23 December note says of its own file. The pattern to carry
forward is the one both corrections found: a 404 from this tool is a question, not an answer.
