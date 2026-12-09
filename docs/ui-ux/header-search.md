# Header search: what Enter does on each page

The header search box behaves in two ways on purpose. Read this before filing a bug about it,
and measure the filter box and the count line, not just the URL.

| Page | Enter with a term | Why |
| --- | --- | --- |
| jobs.html | Filters the list on the page: the term is copied into `#hyt-job-q` and the count line changes. The URL stays on jobs.html. | The visitor is looking at job results. Taking them to the unified search page would lose their place and their filters. |
| providers.html | Filters the provider list on the page: the term is copied into `#hyt-prov-q`. The URL stays on providers.html. | Same reason: the page already has a provider filter. |
| index, courses, internships, roadmap, profile, details | Goes to `pages/search.html?q=<term>`. | These pages have no list filter of their own, so the unified search page is the answer. |

`tests/jobs-header-search.spec.ts` and `tests/providers-header-search.spec.ts` assert the
filter-in-place behaviour. Do not change those specs to make the header navigate; that
inverts a decision made for the visitor's sake.

## How to measure it without fooling yourself

On jobs and providers the URL does not change and the card count per page stays the same
(12 either way), so both signals look identical before and after Enter. That is not a dead
control. The two things that move are the page's own filter input value and its count line:

- jobs: `#hyt-job-q` goes from `""` to the term, and `#hyt-job-count` goes from
  "Showing 1-12 of 1461 live postings" to "Showing 1-12 of 513 live postings".
- providers: `#hyt-prov-q` takes the term and the provider rows drop to the matches.

Two signals that cannot move are not two confirmations.

## Phone widths

Below the nav breakpoint the header control is collapsed by the layout, so the same field is
mirrored into the hamburger drawer (`.hyt-drawer-search`, 46px tall) with the same callbacks.
It filters in place on jobs and providers and navigates everywhere else, exactly like the
header box.

## Shared modules a page must load

A card's button label comes from shared code, so any page that renders cards has to load two
files, in this order:

- `js/opportunity-label.js`, which holds the rule as `window.HYT_OPP_LABEL`
- `js/catalog-store.js`, which builds the cards and calls the rule

A page that loads only the second still renders, and every card quietly falls back to the old
two-way label. That is how courses.html shipped for a day with the rule merged and never applied:
the test passed, the patch was in, and the page where a course card actually renders had no
script tag for it. The failure is silent, so check the tags rather than the cards.

A third file sits under the same rule: `js/data-cache.js`, which defines `window.HYT_FETCH_JSON`
and `window.HYT_FETCH_RESP`. `catalog-store.js` reads the catalogue through those two functions and
swallows the failure if they are missing, so a page without the tag shows the five-course
`VERIFIED_CORE_SEED` and never asks for `data/courses-catalog.json` at all. It has to load before
the other scripts.

The checks, from the repo root:

    grep -L 'opportunity-label.js' $(grep -l 'catalog-store.js' frontend/pages/*.html frontend/index.html)
    grep -L 'data-cache.js' $(grep -l 'catalog-store.js' frontend/pages/*.html frontend/index.html)

Each prints every page that builds cards without that module. Both should print nothing. A new
page that renders cards needs all three tags, and these commands run again before the patch goes
out.

## Which catalogue a measurement was taken on

Both the local build and the deployed site serve the same file: 10,241 rows in
`frontend/data/courses-catalog.json`. The five-course set is `VERIFIED_CORE_SEED`, the constant
inside `catalog-store.js` that the store keeps when it cannot read the file. It is not a smaller
catalogue for local work, and seeing it is a symptom rather than a difference between the two
sites.

Any number reported about the courses page still has to say what produced it, because
"Showing 1-5 of 5 records" and "Showing 1-24 of 10,698 records" are the same file read two ways:
5 is the seed the page falls back to, 10,698 is the 10,241 catalogue rows plus the 457 hand-added
courses. A count without that distinction does not tell you which one you measured.
