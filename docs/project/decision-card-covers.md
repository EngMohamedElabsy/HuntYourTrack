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

## The identity rule, and the three times it caught a mistake

The employer's identity comes from the posting, never from a search result: `hiringOrganization.sameAs`
in the posting's own schema.org block, otherwise the employer's own link on the ATS page, otherwise the
board's company record. The mark comes from that domain, or from `hiringOrganization.logo` where the
posting publishes it, because that file is the employer's own asset uploaded by the employer.

Three cases where the search result would have shipped the wrong company's logo:

| company in the feed | search resolved it to | the posting says |
| :--- | :--- | :--- |
| Applied | beapplied.com, a hiring-software company | Applied Intuition, appliedintuition.com |
| Anthropic (ODE) | anthropic.com | Ode with Anthropic, ode.com |
| Mistral AI | a page whose first image was the ASML logo | Mistral, mistral.ai |

A fifth of the files pulled by a homepage heuristic were the wrong company's mark. Each mark is looked
at before it goes in, and the record says what was seen.

## The 21 unmatched companies, settled

Five carry a mark that was inspected and tied to the employer, each resized to a 400x200 box on
transparency with its own aspect ratio and checked at 40px: **Applied Intuition, Chatbase, Cognition,
Cohere, qlub**. Their postings are 212 of the 672, and the count of postings resolving to a mark went
from 1,762 to 1,974 of 2,500. Cognition is the weakest of the five at 40px, where its hexagonal
cluster reads as a dark blob rather than a mark; it is kept anyway, because it is still that company's
own mark and a rule that rejects on taste is worse than one weak mark.

Four were rejected on sight:

| company | reason |
| :--- | :--- |
| Payrails | white P on a solid black square, a baked background that fights the card |
| Sarjai | white wordmark on solid black, same reason |
| Thndr | black bolt on solid yellow: on brand, but a tile rather than a mark |
| Ziina | the file is 579 bytes and renders blank |

Nine keep the monogram, each for a stated reason: WPP Media, Welo Global, AHS Properties, Akeed, Dopay,
Scale AI, UXBERT Labs and Ode publish no logo in their own posting, and Jasara PMC's site fails TLS with
an expired certificate, so there is nothing to take a mark from that can be validated. Mistral and Lean
Technologies publish their marks only as SVG and no converter was available on the box that gathered
them; they stay monograms until someone rasterises and inspects them.
