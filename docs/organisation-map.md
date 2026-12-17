# The same thing, written more than once

This is the map behind the clean-up you asked for: everything repeated across the site, what it
costs today, and what each kind gets for a parent. The numbers are counted from the tree at commit
`219818a` on 17 December 2026, not estimated. The commands to re-count them are at the end.

The goal, in your words: anything repeated across pages finds a parent to return to, so that
changing it one day changes everywhere, and the thing stays coherent and fast and not heavy. Every
proposal below is judged against that sentence, not against "less duplication".

---

## 1. What repeats

### The pages (HTML)

24 pages, 1.79 MB of HTML. Three of them are most of it: `admin.html` 463 KB, `student.html` 222 KB,
`index.html` 182 KB.

| What | Number |
| --- | --- |
| Lines of substance (20+ characters) | 19,430 |
| Of those, identical in at least one other page | 3,006 (15.5%) |
| Stylesheet and script tags across all pages | 953 |
| Distinct files those tags point at | 140 |
| Files loaded by 15 pages or more | 27, and they account for 535 of the 953 tags (56%) |
| Tags on one page | 7 (`invite.html`) to 74 (`student.html`) |
| Pages that share a head with another page | none: 24 pages, 24 different heads |
| Inline `<script>` lines inside the pages | 17,739 (admin 5,212, employer 3,314, student 2,657) |
| Inline `<style>` lines inside the pages | 1,912 |

The blocks that appear on more than one page, by name:

- **The core list.** `system.css` on 23 pages, `boot-loader.css` on 22, `style.css` on 22,
  `motion.css` on 22, `dock.css` on 21, `appearance-boot.js` on 23, `count-up.js` on 23,
  `boot-loader.js` on 22, `api-config.js` on 22, `local-api.js` on 22, `api.js` on 21,
  `dock-model.js` and `dock.js` on 21, and 14 more. Every page writes that list out by hand.
- **The theme boot.** Six lines reading `hyt_theme` and setting `data-theme` before first paint,
  pasted into 23 pages. Those same 23 pages also load `js/appearance-boot.js`, which does that job
  and more. The same logic exists twice in 23 files.
- **The favicon version.** `assets/favicon.svg?v=2` is typed by hand in 22 pages.
- **The public bar.** Static markup in 13 pages: `index` 65 lines, `courses` 39, `auth` 31,
  `invite` 22, `search` 19, `provider` 11, `internships` 11, `jobs` 9, `providers` 9, `employer` 9,
  `admin` 7, `student` 6, `students` 5. The nav list inside it exists in 10 pages in 6 different
  versions. And `js/shared-shell.js` draws a second copy of the same bar at runtime for the
  workspace pages, so the bar has two implementations that have to be changed together.
- **The 404 page's styles.** 527 lines of CSS inside `404.html`, generated from five stylesheets by
  `scripts/ci/inline-404-styles.js`, which has a `--check` because a copy like that drifts.

### The stylesheets (CSS)

32 files. 80 rules are defined in two or more of them: 36 are shared between `topbar.css` and
`workspace-dock.css` (`topbar.css` is loaded by one page), 13 between `admin.css` and `screens.css`,
13 between `landing.css` and `style.css`. 181 of the rules written inline in pages also exist in a
stylesheet, so a change to those has to be made twice.

The order is not neutral, and it is not the same everywhere. The catalogue set loads in three
different orders today:

| Page | order of the shared set |
| --- | --- |
| `courses.html` | for-you, catalog-stream, popover-menu, filter-rail, motion |
| `internships.html` | for-you, catalog-stream, motion, popover-menu, filter-rail |
| `jobs.html` | for-you, catalog-stream, motion, filter-rail, popover-menu |

Three pages, three orders, one set of stylesheets. That is how the same control ends up looking
different on two pages. `search.html` goes further and loads `search-rail.css` before `style.css`.

### The data (JSON)

617 JSON files, 555 of them under `frontend/data`, 64 MB.

| What | Number |
| --- | --- |
| Shard files | 512: 128 course shards, 256 description shards, 64 provider shards, 64 job-description shards |
| Course shards | 10,121 rows, 11 MB: the whole catalogue again, row for row |
| Provider shards | 5,372 rows, 2.9 MB: the whole provider directory again |
| Job-description shards | 2,480 rows, 13 MB: every row of `jobs-live.json` |
| Description shards | 5,795 rows, 5.9 MB |
| Byte-identical files in two places | 7 pairs between `frontend/data` and `database/registry`, plus `courses-catalog.json` in `database/registry` and `database/nosql` |
| JavaScript files that are generated copies of data | 4: `card-images.js` (1.9 MB from a 3.3 MB JSON), `course-ids.js`, `home-covers.js`, `cv-engine.js` (a bundle of `backend/cv/match.js` and `analyse.js`) |

### The scripts (JavaScript)

110 files. Only 3.0% of the lines are verbatim copies (1,180 of 39,386), so the JavaScript is not
copy-paste bulk. The duplication is small things re-invented per file:

| What | Number |
| --- | --- |
| `import` / `export` statements in the frontend | 0 |
| `window.HYT_*` globals used to pass things between files | 132 names |
| `apiBase()` defined | 10 files, 8 different implementations |
| `escapeHtml()` defined | 6 files, 4 different parameter names |
| `'hyt_token'` written as a string literal | 23 files (`hyt_session_user` 15, `hyt_user` 10, `hyt_mock_user` 7) |
| Identical function bodies in two or more files | 6 (`token()` in three admin files, plus `assetPrefix`, `withDeadline`, `fitNavIcons`, `claimMenuId`, `apiOffMessage`) |
| `fetch(` calls | 108 across 37 files, though `api.js` has a request wrapper and `data-cache.js` has a JSON loader |

The `apiBase` case is the clearest. One question, "what is the API base?", answered ten times with
eight rules: some read `HYT_API_BASE`, some `HYT_API_CONFIG.baseUrl`, some fall back to `/api/v1`,
some return an empty string. Changing how the base resolves means ten edits and reconciling eight
behaviours.

---

## 2. Three changes that touched ten files or more

All three are commits on main, so they can be checked with `git show`.

1. **`c95ef73`, 17 December, "One Home in the bar, not two".** Deleting one nav row needed 10 files:
   `index.html`, `404.html`, `courses.html`, `details.html`, `internships.html`, `jobs.html`,
   `providers.html`, `search.html`, `student.html` and `js/shared-shell.js`. The row was in the
   static markup of eight pages and in the runtime bar as well.
2. **`b16714a`, 17 December, home covers on inner-page cards.** Adding one generated module,
   `home-covers.js`, needed six pages hand-edited to put the tag before `catalog-store.js`
   (`index`, `courses`, `employer`, `internships`, `search`, `student`), plus four JavaScript files
   and the build script.
3. **`e042786`, 17 December, "Match a skill as a whole word".** One change to how skills are matched
   touched **139 files, 134 of them JSON**: the catalogue in `database/registry` and
   `database/nosql`, all 128 course shards, and the files beside them.

Two more, counted above rather than from a commit:

4. **Changing how the API base resolves** needs 10 files and reconciles 8 behaviours.
5. **Correcting provider data** needs the six derived files in `scripts/build/rebuild-derived.js` to
   be rebuilt. That is the mechanism that lost the provider merge twice and left `earth-pins` red:
   one of the six was not run.

---

## 3. The parent for each kind

### HTML: a layout with slots

**Shape.** `layouts/page.html` holds what every page shares: the doctype, the theme boot,
the meta and Open Graph block, the favicon, the five stylesheets and the two scripts that must be
first, the bar, the dock pair at the end. `layouts/bar.html` holds the public bar once,
`nav.json` holds its destinations, and the page that is open is marked from its own file name.
A page keeps only what is its own: three marked regions (head extras, top of body, body) and a
small config in `layouts/config/<page>.json`.

**Generator.** `scripts/build/pages.js`. `npm run pages:build` writes the pages, `npm run pages:check`
fails when a committed page and the layout disagree. The check runs in the existing page-verify
workflow next to the 404 styles check, so it is the same contract as the copies the repository
already keeps honest.

**Cost.** One generator (about 250 lines), four small files in `layouts/`, one config per converted
page, one CI step. No compiler is added and the deploy does not change: GitHub Pages still uploads
`frontend/` as it stands, and the deploy workflow already runs node before it uploads.

**What it breaks.** A converted page becomes output: editing its head, bar or tail by hand is
overwritten on the next build, and its first conversion is a whole-file diff. A page that is not in
the manifest is untouched, so this is adopted one page at a time.

**What it changes in the served bytes, stated plainly.** The heads are not regular today, so a
layout that reproduced each page's own order would keep the duplication it exists to remove. The
layout therefore owns a canonical head. For the two pages converted so far the render is identical
pixel for pixel at 1440 and 375 in light and dark, including the open country menu, and the file
grows by 205 bytes on `jobs.html` (0.9%) and 1,268 on `invite.html` (6.7%), of which about 690 is the
Open Graph and Twitter block that `invite.html` never had and the other 22 pages do.

### CSS: one layer order

**Shape.** `layouts/assets.json` gives every stylesheet a layer, and a page declares the
set it needs. The order comes from the layers, once: tokens (`system.css`), chrome (`dock.css`,
`boot-loader.css`), type (`fonts.css`), base (`style.css`), the page's own layout and feature
stylesheets, shared components (`popover-menu.css`, `filter-rail.css`, `nav-pending.css`), motion
last. A stylesheet with no layer is an error rather than a guess, so a new file has to be given its
place in one edit instead of a decision made again on every page.

**The canonical order for the catalogue set** is the one `courses.html` already had: for-you,
catalog-stream, filter-rail, popover-menu, motion. `internships.html` and `jobs.html` converge to it
when they are converted, which is a real behaviour change and the fix for the fault above.

**Cost.** The layer table, 32 lines. Already in place.

### JSON: a manifest, and one copy of each row

**Shape.** One machine-readable manifest, `frontend/data/sources.json` (about 40 entries), naming for
every shipped data file its parent, its builder and its check. It is generated from the list in
`scripts/build/rebuild-derived.js` and the `NOT_EXPORTED` map in `scripts/export/frontend-data.js`,
so it cannot drift from either. Then one copy of each file: the seven byte-identical pairs between
`frontend/data` and `database/registry`, and the catalogue in `registry` and `nosql`, collapse to one
each, with the export writing the copy the site serves.

**Cost.** One small file and one deletion per duplicate, each guarded by the check that file already
has (`data:check`, `verify-course-shards`, `earth-pins --check`).

**Not in this pass.** The shards. A row stored three times (the catalogue whole, the 128 shards, the
registry copy) is a data model change and it shows up across the whole catalogue if it is wrong.
That is the piece you called the database and Mongo half of the same complaint, and it runs after
the layout has proved itself.

### JavaScript: one shared core

**Shape.** `frontend/js/shared-core.js` defining the four things that are re-invented per file:
`apiBase()`, `escapeHtml()`, the storage keys as named constants, and the JSON loader. Each file
that duplicates one of them reads it from there instead. Files are converted one at a time, and a
grep-style test in the manner of `scripts/ci/style-guard.js` fails when a tenth copy appears.

**The one caution.** Eight implementations of `apiBase` are eight decisions somebody made, and at
least one of them is load-bearing. The ten call sites are written down with what each one does
before any of them is converted, and the ones whose behaviour differs are not touched until that
document exists.

---

## 4. What is generated, and what is source

| Generated | From | By |
| --- | --- | --- |
| `frontend/data/courses-catalog.json` | the database | `scripts/export/frontend-data.js` |
| `course-shards/`, `skill-courses.json`, `cv-index.json`, `js/cv-engine.js`, `earth-pins.json`, `track-ladders.json`, `course-instructors.json` | the catalogue | `scripts/build/rebuild-derived.js` (six builders) |
| `descriptions/` | the database | the same export |
| `check-status.json` | the CI run | `scripts/ci/write-check-status.js` |
| `card-images.json`, and `js/card-images.js` from it | the catalogue and the cover store | `scripts/build/card-images.js` |
| `js/course-ids.js`, `js/home-covers.js` | `merged-course-ids.json`, `home-covers.json` | the merge pass, `scripts/build/card-images.js` |
| the 527 CSS lines inside `404.html` | five stylesheets | `scripts/ci/inline-404-styles.js` |
| `pages/invite.html`, `pages/jobs.html` | the layout | `scripts/build/pages.js` |

| Their own source | Why |
| --- | --- |
| `world-countries-110m.json`, `earth-landmask.json` | authored geometry |
| `strip-marks.json`, `constellation.json` | authored content |
| `providers-registry.json`, `provider-identity.json`, `provider-connectors.json` and its CSV | the harvest registry and the connector inventory |
| `manual-postings.json` | the admin's queue, edited by hand |
| `provider-logo-order.json` | an editorial choice |
| `jobs-demo.json`, `students.json` | demo fixtures |
| `covers-manifest.json`, `company-logos.json`, `sync-diff.json` | build artefacts of other pipelines |

`scripts/export/frontend-data.js` already carries that list as prose (`NOT_EXPORTED`). What is
missing is not the knowledge, it is the machine-readable form: today the answer to "who is this
file's parent?" lives in a comment a script does not read.

---

## 5. The order this runs in

1. **The layout.** The generator, the manifest and the check. Proved on `invite.html` (seven tags,
   the smallest page), then on a page that carries the bar, because the bar is what made a one-line
   nav deletion touch ten files. Then the remaining pages, one per commit.
2. **The JSON duplicates.** The seven byte-identical pairs and the catalogue pair. The cheapest real
   win, and it needs no new guard.
3. **The shared JavaScript core.** One module, converted file by file, with the ten `apiBase` sites
   written down first.
4. **Deferred: the shards and the database side.** A data model change, after the layout has proved
   itself.

Every step is proven by a guard that already exists, or by the `--check` that ships with the step,
and every conversion is one page or one file so a regression is attributable.

---

## 6. Two questions that are decisions, not accidents

**The theme boot.** Two things do the same job before first paint. The inline snippet in the layout
reads `hyt_theme` and sets `data-theme`, nothing else. `js/appearance-boot.js` reads
`hyt_ui_prefs_v1` (theme, palette, accent), resolves "system" against the OS, sets three attributes
on `<html>`, and falls back to `hyt_theme` when no preference is stored. So the inline snippet is
the older, smaller half of what the file already does, and it runs before the file loads. Whether it
is still needed depends on whether anything can paint between the inline snippet and
`appearance-boot.js`, which is a question about first paint and not about tidiness. It is now one
copy in one file, so the answer can be decided once and tried on one page.

**The shards.** Deferred, but not lost: the catalogue ships whole (11.7 MB) and again as 128 shards
(11 MB), and a row is stored three times. Either the catalogue keeps only the fields a list needs
and the shard keeps the rest, or the shards become the store and the catalogue is trimmed. That is
the database and Mongo half of the same complaint.

---

## 7. What has landed so far

- `layouts/page.html`, `bar.html`, `nav.json`, `assets.json`, `pages.json` and one config
  per converted page.
- `scripts/build/pages.js` with `--check`, wired into the page-verify workflow next to the 404
  styles check.
- `pages/invite.html` and `pages/jobs.html` converted, both pixel-identical to before at 1440 and
  375 in light and dark, with the country menu open included.
- The canonical stylesheet order in one file, which fixes the three-orders fault for the two
  converted pages and for every page converted after them.

---

## 8. How to re-count any of this

```
git clone --depth 1 https://github.com/EngMohamedElabsy/HuntYourTrack.git
# pages: duplicated lines, the asset lists, per-page tag counts
# data:  shard rows
python3 -c "import json,glob;print(sum(len(json.load(open(f)).get('providers',{})) for f in glob.glob('frontend/data/provider-shards/*.json')))"
# scripts: helper definitions
grep -c "function apiBase" frontend/js/*.js
grep -l "function escapeHtml" frontend/js/*.js
# the three commits
git show --name-only c95ef73 b16714a e042786
# the layout
npm run pages:check
```
