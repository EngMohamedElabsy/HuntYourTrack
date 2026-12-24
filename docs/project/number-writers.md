# Numbers written by more than one pass

A list, not a fix. It records every place where one slot on a page is written by more than one
pass, because that is the shape that produced the header band showing 10,080 courses and then
10,241 a few seconds later. Both passes were doing what they were written to do. The defect is
that there are two of them.

Found by accident on 9 December 2026 while shooting something else. Recorded here so the next one
is looked for on purpose.

## The figures in this document, and what they are

Every number below is from the day it was measured, and several of them are from a catalogue a third
the size of the one that ships now. What the files hold on 24 December 2026, each with the file it
came from, so a reader can tell current from historical:

| Figure | Value | File |
| --- | --- | --- |
| courses (drawn: catalogue plus hand-added rows) | 35,046 | `frontend/data/counts.json` `courses`, from `courses-catalog.json` + `manual-postings.json` |
| catalogue rows | 34,589 | `frontend/data/courses-catalog.json` length, `counts.json` `catalogueCourses` |
| guided projects (rows inside the catalogue) | 2,059 | `counts.json` `guidedProjects`, from `courses-catalog.json` |
| providers | 5,476 | `counts.json` `providers`, from `providers.json` |
| track families | 31 | `counts.json` `trackFamilies` |
| internships | 301 | `counts.json` `internships`, from `opportunities.json` |
| Arabic-language courses | 1,757 | `counts.json` `localisations`, from `courses-arabic.json` |

A reference that prints a figure without naming its file is a second copy of a value, which is the
disease this page is about.

## The shape

A slot is a single element that shows a figure. Two passes write it:

- a fast pass that reads `data/counts.json`, a few hundred bytes, so the number is on screen
  before the big files parse;
- a slow pass that recomputes the same figure from the data files once they land.

Each pass reads a different source, so the figure depends on which pass finished last, and it
changes under someone reading the page. The numbers can also disagree, because the two sources
count different things.

## The list, on `main` at 08dca48, 9 December 2026

The figures below are that commit's, read from `counts.json` at 08dca48: 5,297 providers and 1,970
marks. `counts.json` on main has moved since, to 5,346 providers and 1,937 marks, and the rest of this
file records what two passes wrote on that day rather than what they write now. Where a figure here and
the file disagree, the file is right.

All of these are on the home page, `frontend/index.html`, in the two blocks that begin at
`json('data/counts.json')` (line ~1646) and `startHeavyLoads()` (line ~1690).

| Slot | Fast pass | Slow pass | Today |
| --- | --- | --- | --- |
| `[data-count="courses"]`, three elements | `counts.courses` = **10,241**, through `setCatalogueCourses()` | `courses-catalog.json` length = **10,241**, cross-check only | **one writer since 9 December 2026.** The fast pass used to paint `counts.courses - counts.guidedProjects` = 10,080 and the catalog pass painted 10,241, so the home page's most visible number changed under the visitor at about 6s. `counts.json` owns it now, and the courses section sentence says "161 of them guided projects" so the subset is named rather than added on top |
| `#hunter-tracks-counter` | counts.json: `10,080 courses · 21 track families · 5,297 providers` | catalog plus Arabic: `11,998 courses · 21 · 5,297` | the element no longer exists in the markup, so both passes write to nothing. This is the pair that would show the largest disagreement |
| `[data-count="tracks"]`, the strip item labeled "track families" | `counts.trackFamilies` = 21, through `setTrackFamilies()` | distinct `track` values in the catalog = 21, cross-check only | **one writer since 9 December 2026.** `counts.json` owns the figure; the catalog pass warns in the console when the two differ and does not repaint the slot. The label was "tracks" beside a count of families and now reads "track families" |
| `[data-count="arabic"]`, two elements | `counts.localisations` = 1,757 | `courses-arabic.json` length = 1,757 | agree today |
| `[data-count="internships"]` | `counts.internships` = 309 | `opportunities.json` length = 309 | agree today |
| `[data-count="provmap"]` | `counts.providersWithCourses` = 1,156 | keys of `provider-courses.json` = 1,156 | agree today |
| `[data-count="marks"]` | `counts.logos` = 1,970 | keys of `provider-logos.json` `byName` = 1,970 | agree today. No element carries this key |
| `[data-count="countries"]` | `counts.countries` = **200** | distinct provider countries minus the four regions and disputed areas = **196** | disagree by 4 today. No element carries this key |
| `[data-count="withcountry"]` | `counts.providersWithCountry` = 5,084 | providers with a country = 5,084 | agree today. No element carries this key |
| `[data-count="jobs-pagechecked"]` and `jobs-ats` | `counts.jobsPageChecked` = 1, `counts.jobsAtsFeed` = 2,499 | `HYT_TOTALS.load()` from the server | the server is the intended owner. No element carries either key |

Two more of the same shape, outside the home page:

- **Admin tiles**, `frontend/pages/admin.html` around line 1968. Read from the code path, not
  exercised. `renderAdminNumbers()` writes each
  tile from `counts.json` when it loaded, and from a local recomputation when it did not:
  courses, providers with courses, provider marks, and the track figure. One writer, two sources,
  so a failed `counts.json` silently changes both the figure and what it counts. The track tile is
  labeled "Course track tags" and prints `counts.trackFamilies`, which is a count of families,
  not of tags.
- **Courses page note**, `frontend/pages/courses.html` around line 361. Read from the code path,
  not exercised. "N courses in the
  catalog" is computed from the pool the page lists, minus localizations and hand-added rows,
  while the home band states the same sentence from `counts.json`. Two pages, two sources, one
  claim.

## The two that were fixed: the course figure and the track-family strip item

`frontend/index.html` line 141 printed a bare "tracks" beside `counts.trackFamilies`, which counts families,
and two passes wrote that slot: `counts.json` at first paint and `Object.keys(tracks).length` off
`tracks-hierarchy.json` at about 11s. They agreed on 9 December 2026 (21 and 21) and nothing made them agree.

One writer now, the `counts.json` pass, through `setTrackFamilies()`; the catalog pass keeps computing the
figure but only to warn when it differs. The sentence in the same block reads the same variable, so the
figure and the words cannot drift apart. This is the shape to copy for the rows above: pick the pass that
paints first and owns the number, and turn the other into a check.


The course figure is the same repair and it matters more, because it is the biggest number on the page. The fast
pass painted `counts.courses - counts.guidedProjects` (10,080) and the catalog pass painted the catalog length
(10,241) at about 6s, so every visitor watched the headline change. `counts.json` owns the figure now through
`setCatalogueCourses()`; the catalog pass only warns when the two differ. On 9 December the courses section sentence
read "10,080 courses and 161 guided projects", which added a subset to its own total once the slot carried 10,241, and
it was changed that day to read "10,241 courses, 161 of them guided projects". That sentence no longer exists on any
page; the figures above are what the files hold now. Same rule either way: the number and its label describe the same
rows.
The label is "track families" in the strip as well as in the sentence. Measured before choosing it: the strip
is a four-column grid at 1440 (110px per item) and a two-column grid from 769 to 1100, and the whole holds
panel is `display: none` at 768 and below, so the strip never renders at 390. "track families" sets 64px wide
on one line at 10.24px, 46px spare at the tightest width. It was a measurement, not a guess.

## What was measured, and what was only read

Measured on the deployed site in a browser: the `courses` slot showing 10,080 at 1.9s and 10,241
at 11.2s on 9 December 2026.

Read from the code on `main` at 08dca48 against the shipped data files in `frontend/data/`: every
pass value in the table above. That is arithmetic on the same files the browser reads, not an
observation of the page, so a value could differ if the deployed data lags the repository.

Read from the code path only, never exercised: the admin tiles and the courses page note. Both
depend on `counts.json` failing to load or on a pool the page builds, and neither case was run.
Treat those two entries as a description of a path rather than a defect seen.

## The case that was fixed, as the model

`frontend/js/providers.js` around line 198 carries a comment about the header reading 5,277 while
the count line beside it read 5,279. The repair was to count both from the rows the page lists, so
the sentence and the list cannot disagree. That is the shape of the fix: one source per slot,
chosen so the sentence describes the list under it.

`frontend/js/galaxy.js` around line 231 is the only place a disagreement is caught at runtime: it
computes its own counts and warns to the console when the two lists in counts.json
(`courses` plus `localisations`) differ from what it drew. Worth keeping in mind as a way to notice
the next one without a person spotting a number change.

## Finding the next one

Run these from the repository root.

The first lists every slot, with how many elements carry it:

    grep -rho --include='*.html' 'data-count="[a-z-]*"' frontend | sort | uniq -c

The second lists the files that read the fast source, so the passes can be found by file:

    grep -rln --include='*.html' --include='*.js' 'counts\.json' frontend

The third lists every write to a slot on the home page, which is the count that matters:

    grep -rn --include='*.html' 'setCount(' frontend/index.html

Then take each key with more than one write, read the two calls, and check which source each one
counts from. One slot, one writer, or two writers reading the same source.
