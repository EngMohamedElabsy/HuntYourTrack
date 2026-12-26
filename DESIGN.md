# HuntYourTrack design rules

The rules the interface is built on, for anyone writing a screen, a component or a patch in this
repository. Each rule names the file that owns it.

This file names the owner instead of copying values into itself on purpose. A document that repeats
the palette drifts from the stylesheet the first time either side changes, and then two answers exist
for one question. The values live in `frontend/css/system.css`, which defines the palette, the
spacing, the radii and the type scale, and `frontend/css/style.css`, which maps them to the roles a
page uses (`--color-background`, `--color-card`, `--color-foreground`, `--color-border`). Those two
files are the source of truth whether or not this page is read.

## 1. Colour comes from a token, never from a hex in a component

A rule in a page or component stylesheet names `var(--color-…)`, `var(--brand-…)`, `var(--neutral-…)`
or a `color-mix()` of them. `frontend/css/system.css` is the only file that writes a colour value, and
`scripts/ci/style-guard.js` fails a change that writes one anywhere else, along with a font stack, a
radius or a shadow. The theme is chosen on `<html>`: `data-theme` (`light`, `dark`, `ember`) and
`data-accent` (`blue`, `indigo`, `violet`, `emerald`, `amber`, `rose`, `custom`), plus `data-palette`
for the paper tones. A colour the theme cannot answer is a bug, not a shade.

## 2. The semantic chips keep their colours

Track is purple, provider is blue, skills are sky blue, completed is green with a tick, Follow is
red. Level is green (beginner), orange (intermediate), red (advanced), blue with a graduation cap
(academic). These carry meaning, so they are not restyled and not reused for decoration.

## 3. One card template for courses, internships and jobs

Logo beside the title; Follow at the top right of the title line with the source line under it; the
COURSE / INTERNSHIP / JOB badge at the top right of the card; one fixed card size in every row, front
and back, with a long back scrolling inside the card; the track shown by its purple colour without
the word "TRACK"; the same button lengths on all three types. Saved and My Track draw the same card,
at the same size, in both grid and list view. The template lives in `frontend/css/screens.css` with
the card code in `frontend/js/` (`card-identity.js`, `catalog-store.js`).

## 4. The dashboard cards keep their shape

Icon, the label beside it, the number under it. No added buttons, no second line, no explanatory
sentence in the card. A figure that could not be read shows `—`, not `0`.

## 5. No filler

No sentence that describes the page above the page, no marketing line in a console section, no red
error paragraph where a quiet line will do, and no card without a number. If a line does not tell the
reader something the screen does not already show, it does not go in.

## 6. The interface is English

Every label, message and empty state is English. The language a student picks in onboarding is
profile data (the languages they speak), not a switch for the interface. Right-to-left layout exists
for Arabic content inside a field, not as a site mode.

## 7. Motion is a response, not decoration

`frontend/css/motion.css` owns how controls answer a press and a hover, and it is loaded last on
every page. It changes transform, filter and timing only, never a colour, a size or a radius at rest.
Anything that moves respects `prefers-reduced-motion: reduce`, which is honoured across the
stylesheets and must be honoured in new ones.

## 8. Focus dims what is behind it

A modal, a sheet or a popover dims the surface under it (the scrim in `frontend/css/admin.css` and
`frontend/css/style.css`) so the front layer reads as the front layer. A card is never raised by
shrinking what surrounds it.

## 9. Images are links, data is in the database

A card loads its picture from the source link and shows a placeholder tile when that link fails.
Nothing but rows goes into storage: no image files added to the repository, no data file per page.

## 10. A screen is not delivered before it is seen

Who the reader is, what they are trying to do, then the wireframe, then the design tokens, then a
look at it in a browser, at 375, 390, 768 and 1280 wide, in both themes. A patch that reads well and
has not been looked at is unfinished.

## Where the rest is written down

- `docs/design/UI_UX_DESIGN.md` — the academic write-up: Figma links, palettes, the design history.
- `docs/design/ui-ux-by-version.md` — what each version changed.
- `docs/design/roadmap-canvas-shapes.md`, `docs/design/header-search.md` — the two surfaces with
  their own shape rules.
- `frontend/css/system.css` — the tokens themselves.
