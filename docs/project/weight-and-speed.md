# Weight and speed: what was measured, what was fixed, what was reverted

Written 11 December 2026, before judging. Every number here names the profile it was taken on.
Profiles used:
- **P1**: 390x844 phone, 5 Mbps down / 1 Mbps up / 80 ms RTT / 4x CPU, cold cache, live URL.
- **P2**: 390x844 phone and 1440x900 desktop, 10 Mbps / 40 ms RTT / 4x CPU, cold cache, click-nav.
- **P3**: no throttling, click-nav (the navigation lane's harness). Its readiness rule stops at
  1,500 characters of text, which lands on the shell before the grid, so its numbers are a floor
  and are not comparable with P1 or P2.

## 1. What shipped

**Courses first paint (live, P1, three cold runs).** The courses page's default view is a
session-seeded shuffle of all 10,270 catalogue rows, so page 1 was defined over the whole file and
the grid could not paint until 1.7 MB gzipped had arrived and 11.3 MB had been parsed.
- First titled card: **4,657-4,939 ms before, 2,026-2,108 ms after**. Spread across three runs
  after the change: 82 ms.
- The first card paints 2.6-3.4 s before the catalogue lands. Page 1 is byte-identical before and
  after the full load (same first three titles, three runs); only the count line
  ("Loading the catalog..." -> "Showing 1-24 of 10,727 records ...") and the filter dropdowns
  (34 options -> 1,314) fill in. Nothing is replaced under the reader.
- Cost that remains: the 1,725 KB catalogue still arrives 2.6-3.4 s after the page is readable,
  2.49 MB over 49-50 requests per visit.
- Trade accepted: page 1 now draws from one of sixteen hash shards, about 1/16 of the catalogue,
  so a given course is reachable on page 1 one visit in sixteen instead of every visit. The mix
  itself still varies per visit (verified across two fresh sessions). One line to revert.

**Jobs, internships, providers (live, P1).** No change made; none has the courses problem.
- jobs: first job title 2,155-2,364 ms, LCP 768-824 ms, 0.77 MB over 46 requests; bounded by
  data/jobs-live.json (248 KB gz). Blocking provider-logos.json and the logos manifest changed it
  by 33 ms, so the logo data is not on the critical path.
- internships: first card 1,664-1,798 ms, 212 KB of JSON before it.
- providers: first card 1,343 ms, 143 KB before it; providers.json (249 KB) and
  provider-courses.json (118 KB) both arrive after the grid paints.

**Data files: one request and one parse per file.** student.html read opportunities.json twice
(second read at 13.7 s, re-parsing 423 KB), admin.html read manual-postings.json twice (740 KB
each) and counts.json twice. All three now go through data-cache.js, which every one of those pages
already loaded. Rendered text byte-identical before and after on both pages.

**Home: js/story-animation.js removed.** 8,806 B that drove a four-scene story through ids that
exist on no page (story-target-stuck-1/-2, story-target-bullseye-arrow, story-guide-arrow,
story-stage, story-sound-toggle appear only in the script and in css/landing.css). Frames, full
viewport, reduced motion: 390x844 identical (0 differing pixels); 1440x900 56 differing pixels
against a run-to-run noise floor of 68 on the unchanged tree.

## 2. The home page: what its 2.1-2.7 s actually is

P2, three runs each side: FCP 312-432 ms, first card 1,382-1,661 ms, "usable"
(readyState complete + >1,500 chars + cards) 2,561-3,056 ms, 127-131 requests, 1.19 MB,
9-13 long tasks totalling 965-1,426 ms with the longest at 246-486 ms.

1. **The completion point is the last image, not the catalogue.** The request mix is 11 CSS,
   37 JS, 66 images, 10 JSON, 3 fonts. In the traced run the last two requests are
   assets/logos/databricks.png and vodafone.png, both starting at 2,518 ms and ending at 2,519.
   The cards are already on screen at 1.4 s.
2. **Main thread** (CDP profile, 1440): browser-internal paint/layout 2,277 ms, drawImage 409,
   opportunities.js sizeCardImages 264, getBoundingClientRect 250, logo-form.js classify 133,
   dock.js fitRow 133, hero-galaxy.js drawRail 123, project 67. Phone: 1,422 ms internal,
   getBoundingClientRect 207, sizeCardImages 170, classify 93.
3. **The deferred heavy batch** (catalogue, providers, arabic, logos, jobs, opportunities) is real
   but not the bulk: blocking every one of those files moved phone usable 2,561 -> 2,024 ms (0.5 s)
   and made the cards later, 1,382 -> 2,295 ms, because the row needs the catalogue.

**The honest sentence:** nothing single-file gets home from 2.8 s to 1.5 s. Its number is the tail
of about 130 requests (66 of them images) plus about a second of script work on a throttled CPU,
not one slow payload.

## 3. Two experiments that were reverted (do not re-try without new evidence)

**sizeCardImages batching.** The loop measured a box and wrote the image's size in the same pass, so
each write invalidated the layout the next read needed: one forced reflow per image, 264 ms of self
time on desktop. Batched reads then writes. Three runs each side, medians:
phone home 3,082 -> 3,188 ms; desktop home 3,096 -> 2,573 ms; phone courses 1,455 -> 1,664 ms;
desktop courses 1,951 -> 1,833 ms. Spreads overlap completely. Reverted.

**Dropping courses-arabic.json (132 KB gz) from the home heavy batch.** The file was fetched only
to read `.length` for a count counts.json already carries as `localisations`, and
scripts/ci/verify-data-counts.js recomputes that number from the file, so the check survives at
build time. Medians: phone home 3,082 -> 3,291 ms; desktop home 3,096 -> 3,144 ms; courses
1,455 -> 1,528 and 1,951 -> 2,067 ms. No win on the metric. Reverted. It remains a 132 KB byte
saving if anyone wants it for bytes alone, but the Arabic catalogue was in flight in another lane.

## 4. Levers that remain, with their numbers

- **66 image requests** on home, mostly logo PNGs from the provider strip. They are the last
  requests to finish, so they define the completion point.
- **37 separate JS files** before first paint. One of them was dead (removed, see above); the other
  35 earn their place.
- **Deferring the heavy batch further**: measured at 0.5 s of completion time, paid for by the
  cards arriving 0.9 s later.

## 5. Three files that look dead and are not (the near-misses)

A future cleanup will see no export and no markup and delete the starfield. These three sentences
are why it should not:

- **js/ocean-background.js (27 KB)**: it has no export and no markup in index.html, but it
  **creates its own container and canvas if #ocean-bg-container is missing** - it is the starfield
  the hero sits on.
- **js/components.js (30 KB)**: home references none of its dialog functions, but it is **the only
  definition of showToast that index.html calls, on two paths** (line 1601, and 1658 when an
  opportunity is published), plus the apply overlay.
- **js/mobile-nav.js (8.8 KB)**: its header says home ships its own hamburger and it still runs on
  home on purpose - **the guard skips the builders, not the file**, so the bottom bar still gets
  measured on the one page that carries it in its own markup.

## 6. One number that needs its revision

Distinct provider names in courses-catalog.json: **1,184 before ae5536a3** (11 Dec 05:25, "the
labels the card prints"), **1,179 after** - seven trailing-space names were trimmed and two unspaced
twins appeared. Trimmed count 1,176 across both revisions. The site's provider figure is 1,156 at
every revision because the seed trims before lookup. Never quote the distinct-name number without
its revision.

## 7. Method notes worth keeping

- Any number without its profile and its measurement window is not usable: a too-short wait once
  turned a -23% into a real +32% heavier page.
- Dead-field byte costs must be measured by strip-and-regzip, never by summing serialized lengths.
- A before/after claim needs rendered text and pixels compared, not just bytes.
- Blocking a resource to test whether it is on the critical path is cheap and decisive: it killed
  the logo hypothesis on jobs (33 ms) before anyone wrote a change for it.
