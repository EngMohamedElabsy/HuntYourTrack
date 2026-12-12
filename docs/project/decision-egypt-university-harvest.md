# Decision: the Egyptian university harvest stops here, and the reason is recorded

**Date:** 2026-12-12
**Status:** measured and stopped; one question open for the owner
**Applies to:** the course catalogue, any future Egyptian harvest, and the sentence the product uses
about why Egypt reads small

## The question

The landing panel said Egypt 21 while the provider directory lists 158 providers based in Egypt. The
gap was not a counting error: 149 of those providers hold no collected course row, 117 of them have a
site, and 126 are reachable. So the question was whether those sites could be harvested into course
rows - and, if they could, whether the rows would be worth having.

## What was checked

On 12 December 2026, against the live sites, nothing stored:

- **All 149 zero-course Egyptian providers** (`frontend/data/providers.json`), asked three questions
  each: is there a sitemap, does the page carry schema.org `Course` or `CourseInstance` markup, and
  does it link to a course or programme catalogue. 117 have a website; 32 have none in the directory.
- **The 25 whose sitemap looked course-bearing** were re-read page by page, because a path heuristic
  over-counts: `publications/comparative-study-...` is a paper, `case-study/...` is a client story.
- **Future University in Egypt**, in a browser: one faculty course list,
  `https://engineering.fue.edu.eg/Course_List_Inner.aspx?SSDId=67219&WID=2`, read in full, plus the
  programme links the faculty page offers.
- **British University in Egypt**, twice: `https://www.bue.edu.eg/masters-programmes/` answered a
  plain fetch with 200, and a headless browser with **403**.

## What was found

| what | count |
| :--- | ---: |
| Egyptian providers with no collected course | 149 |
| of those, universities / companies / other | 117 / 30 / 2 |
| with a website in the directory | 117 |
| publishing schema.org `Course` or `CourseInstance` markup | **0** |
| with a sitemap whose URLs include course-ish paths | 25 |
| of those 25, one page per course or programme | **4**, and none of the four is a course record: BUE masters programmes, FUE faculty course lists, Teleperformance L&D pages, and one false positive (Jumia press releases containing the word "Programme") |
| catalogue or faculty pages with no sitemap signal | 31 more universities |
| home pages with no course or programme catalogue link found | 48 |
| sites that returned no usable HTML to a fetch | 10 |
| providers with no website URL at all | 32 |

On FUE specifically, the browser pass found the reason its 1,551 sitemap URLs cannot become rows:

1. **No per-course address.** The course blocks on a faculty list carry no link of their own. The
   only address is the faculty page, which is a list, not a course.
2. **One title over every block.** The faculty list repeats the name "History & Theories of
   Architecture" for each block, with different sub-facts under each - instructor, area of study,
   course outcomes, course topics. A parser reading that page would write the same title hundreds of
   times. That is worse than writing nothing, because every one of those rows would be a claim about
   a course that the page does not support.

FUE does publish programmes at their own addresses - `departmentmembers.aspx?aid=0&cid=2964`
(Architectural Engineering), `cid=2975` (Biomedical), `cid=2986` (Electrical), `cid=2997`
(Mechanical), `cid=3008` (Petroleum), and a postgraduate site at `engineeringpostgrad.fue.edu.eg`.
Those are programmes: a degree a student enrols in, not a course a catalogue lists.

## What was NOT concluded

- **BUE is unmeasured, not empty.** It answered 403 to a headless browser and 200 to a plain fetch on
  the same day. Nothing here says whether its programme pages state a level, a duration, a start date
  or a mode. Saying "BUE has nothing" would be a claim the evidence does not support.
- **The other ten providers were not opened.** Their state is the fetch-level state in the table
  above, and nothing more.
- **No course row was written for either provider.** Zero rows from FUE, zero from BUE, and the 457
  manual rows are unchanged by this work.

## Decision

1. **The university harvest stops.** Not because it is hard, but because on today's evidence these
   sites publish programmes, faculties and course outlines embedded in faculty pages, and not course
   records with their own addresses. The same shape was measured across 149 providers, so one more
   site is unlikely to change it.
2. **A programme is not a course.** If programmes become a row, they become their own kind of card,
   with their own word on it, and that is a decision for the owner rather than a side effect of a
   harvest. A programme row must not be filed as a course to make a country count look better.
3. **Egypt reads what it holds.** The product says the true sentence: the catalogue carries the
   Egyptian courses whose providers publish course records (MaharaTech, NTI, ITI, Creativa, the
   universities that publish per-course pages), and the universities are where the programmes are.
   A number that grows because a faculty list was parsed into rows would be the same class of false
   claim as a report pill reading OPEN for a posting that has closed.
4. **The card stays the manual card.** Title, provider, level, link, and only the fields the page
   states. No copied prose, no invented description, no placeholder image. If a future harvest copies
   a description, the "Added by admin" badge stops meaning what it says.

## The one question left for the owner

Do programmes become their own kind of card (a different word, a different shape, not counted as
courses), or does the page say the true sentence and leave programmes out of the catalogue entirely?
Either answer is defensible; what is not defensible is a programme counted as a course.

## How to re-open this

The measurement is reproducible without scraping: `scripts/build/earth-pins.js` counts the directory,
`frontend/data/providers.json` holds the country for every provider, and the fetch checks above need
nothing but a user agent. If a provider starts publishing schema.org `Course` markup or a terms page
that permits reuse, this decision is worth revisiting for that provider alone.
