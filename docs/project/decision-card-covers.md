# Decision: card covers come from the employer's own mark, not from the page

**Date:** 2026-12-10
**Status:** decided
**Applies to:** the job and opportunity cards, `frontend/data/company-logos.json`, and the page reader

## What was measured

- 2,500 postings, 57 distinct companies. 1,762 postings match `company-logos.json` exactly, 66 more
  match a file in `frontend/assets/logos`, and 672 postings across 21 companies match nothing.
- The rendered card does draw the mark where one exists, and draws an initials monogram where it does
  not: checked on the served site at 1440 wide, LEONI and Sutherland carry their employer's mark
  (images loaded, naturalWidth 300 and 500), Dopay draws "DO". So the renderer is correct and the
  bare cards are a data gap of 21 companies, not a rendering defect.
- A page image is not a cover. Of the 175 opportunities that ship with no image, 166 pages had an
  image, those resolved to 6 distinct files, and 48 of the 50 pages with a non-logo candidate were
  sharing a handful of generic job-board banners. A rule that takes the largest image would put the
  same banner on 25 cards.
- The strict rule in `scripts/ingestion/lib/cover-image.js` (main content only, alt text that is not
  the provider's own name, no furniture in the path, 400 px or 20 KB minimum) picks a cover on 3 of
  309 opportunities. All three are real photographs: a Vodafone frontline team, two Figma employees,
  an MLH event background.

## Decision

1. The cover rule stays in the repo, behind the same flag, and is **not switched on for the shipped
   data**. Three covers out of 309 does not justify regenerating the catalogue, and the rule is worth
   keeping for a source that publishes usable imagery.
2. A card's image comes from the employer's own mark, resolved from the employer's own site, with the
   source URL and the date recorded per mark in `company-logos.json`. Where no legitimate mark can be
   pointed at, the card keeps its monogram. No board logos, no favicons on a board host, nothing
   generated.
3. Page-published images are recorded by the reader and not promoted to covers.

## The shape a mark is recorded in

```json
{
  "sourceKind": "own-site",
  "shows": "what the image actually depicts",
  "original": "the URL the file was taken from",
  "note": "anything a reader needs to judge it, including the date it was read"
}
```
