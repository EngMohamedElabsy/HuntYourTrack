# Schema versions of HuntYourTrack, and what earlier history holds

Read-only survey of `EngMohamedelabsy/HuntYourTrack`, `main` at `503607a7`, 15 December 2026.
Nothing was changed or pushed.

## The rule I used for "a version"

A version is a change to the **set** of tables and views: a box appears, disappears, is renamed, or a table
becomes a view. That is the point where an ERD looks different, not just fuller.

Column-only changes do not start a new version. The ERD for a version is drawn at that version's **last
commit**, so it carries every column that version ended with. One exception, stated below: the achievements
revert.

I did not use one version per migration. 61 migrations are a changelog; several of them move one column, and
three of them land on the same afternoon.

## The count

**12 versions, `V0` to `V11`.** Eleven have SQL to draw. `V0` predates the database entirely: its ERD is the
conceptual one from October.

| # | Name | Dates | Tables, views, columns at the end | Commits and issues behind it |
| --- | --- | --- | --- | --- |
| V0 | Design only, no database | 21 Oct – 22 Nov 2026 | none | `48e402e3` initial README (21 Oct), `ad566b34` the architecture documents (24 Oct) |
| V1 | First schema | 23 Nov 2026 | 5 tables, 38 columns | `9f91a880` US34, #120 |
| V2 | Modular backend | 23 Nov 2026 | 9 tables, 72 columns | `46d94f9c` US38 |
| V3 | Sprint 2 hybrid | 2 Dec 2026 | 8 tables, 82 columns | `0f6f910b` #158, US35. The first schema file, `01_schema_init.sql`, is deleted here |
| V4 | The project tree | 8 Dec 2026 | 29 tables, 315 columns | `77d9db6c` US74, #197 |
| V5 | Same-day build-out | 8 Dec 2026 | 36 tables, 406 columns | #402, #448, #483, #495, #531 |
| V6 | Accounts, and two views | 8–9 Dec 2026 | 38 tables, 2 views, 445 columns | #533, #551, #577 |
| V7 | Service actions | 9 Dec 2026 | 39 tables, 2 views, 462 columns | #581, #601 US249, US277, US301 |
| V8 | The forty-table plateau | 9–12 Dec 2026 | 40 tables, 2 views, 477 columns | #858 US372 and the 694 commits that followed |
| V9 | Messages and sharing | 12 Dec 2026 | 42 tables, 2 views, 489 columns | #1809, #1928 |
| V10 | Achievements and the admin hierarchy | 13 Dec 2026 | 44 tables, 2 views, 507 columns | #2031, #2032, #2033, #2053, #2132 |
| V11 | Employer team, media, CV files | 14 Dec 2026 | 48 tables, 2 views, 541 columns | #2417, #2472, #2473 to #2484 |

Today's schema is V11 and has not changed since `a0c341b3` on 14 December at 12:50.

## The two judgement calls

1. **V5 is five merges on one afternoon.** 30, 32, 33, 35 and 36 tables, all on 8 December. Each is a real
   shape, but they are one push, so they get one ERD drawn at the last of them.
2. **V10 folds a revert.** `e2ca89fe` (#2031) put the achievements table on the schema, `24ca9e09` (#2032)
   took it back out an hour later, and `8bcb97c4` (#2033) put it back keyed to `accounts`. The middle state
   existed on `main` for about an hour. Drawing it would give a version nobody ever saw; V10 records it in
   its notes instead.

## What earlier history holds, beyond the current tree

The repository is older than its structure suggests. Five things came up before the schema existed:

| When | What | Where it lives now |
| --- | --- | --- |
| 21 Oct 2026, `48e402e3` | the first commit is a README with one line: `# huntyourtrack` | same path, `README.md`, now 30 KB |
| 24 Oct 2026, `ad566b34` "Add project documentation" | the five architecture `.puml` files and their five PDFs, plus the course guidelines PDF | moved to `docs/designs/` on 2 Nov, deleted from the tree on 8 Dec, still in git |
| 24 Oct 2026, `219bde88` "Sync all current project files" | a React boilerplate (`frontend/src/App.tsx`, `index.tsx`, `public/`), `CLAUDE.md`, `backend/package.json` | deleted the same day by `34584c27`, "Remove premature boilerplate and prepare for architecture phase" |
| 24 Oct 2026, `d5badc43` | the five `.puml` files edited to remove comments | superseded; the copies at `cff7c95b` are the 2 November revision |
| 23 Nov 2026, `9f91a880` | the first SQL file, `database/sql/01_schema_init.sql`, five tables | deleted on 2 Dec by `0f6f910b`, which replaced it with separate migration files; the 8 Dec project tree replaced those again with the set that grew into today's `database/sql/core/` |

Two things that surprised me and are worth knowing:

- **The five old PDFs are the 24 October render, not the 2 November one.** The PDF blobs are byte-identical
  from `ad566b34` through `cff7c95b`; the `.puml` sources beside them changed on 2 November and the PDFs were
  never re-rendered. So the old set's pictures and its sources disagree, which is the same defect the current
  repository's `render-diagrams.sh` was later written to prevent. This corrects what I told you earlier: the
  old set is dated 24 October, not 2 November. Same files, earlier date.
- **There has never been a database dump in this repository.** No `.db`, `.sqlite`, `.bson` or dump file in
  any commit on any branch. Before 23 November the only "database" material is the conceptual
  `DataBase.puml` / `ERD.puml` / `UML.puml` from 24 October.

## Next step, if this is the right definition

Twelve ERDs, one per version, each drawn from the migrations replayed **at that version's last commit**, not
from today's schema: vector PDF plus SVG plus PNG, an icon in every table header, the version and its issue
numbers in the title and the file name, and every count printed in the diagram checked against the replay at
that commit. `V0` uses the 24 October conceptual diagram, which is a different kind of drawing and will be
labelled as such.

## Design, UI/UX and screenshot material, by version

172 distinct paths under `docs/` in the whole history; 27 of them are no longer in the tree. Counted at
`503607a7`.

| Version | Design and UX documents | Screenshots |
| --- | --- | --- |
| V0, 2 Nov 2026 (`675d1b97`) | `DESIGNS.md`, `UI_UX_DESIGN.md`, `REQUIREMENTS.md`, and the five architecture `.puml` with their PDFs | `docs/design/mockups/01` to `06`: six design mockups (landing, authentication, student hub, employer, admin, mobile) |
| V5, 8 Dec 2026 (`406eec27`) | `docs/architecture/planned-architecture/2026-11-02/DESIGNS.md`: the use-case, domain-model and state diagrams | none |
| V8, 10–13 Dec 2026 | — | `docs/product/screenshots/01` to `08`: eight frames taken from the running build |
| V10, 13–14 Dec 2026 | `docs/design/admin-dashboard-comparison.md` | `docs/product/media/` 15 files (404 pages, signed-in states, audit frames) and `docs/card-audit/` 61 files (the card walkthrough) |
| V11, 14 Dec 2026 (`80c5eac7`) | `docs/design/UX&UI New/README.md` | none |

### The "UX&UI New" folder holds no screens

`docs/design/UX&UI New/` exists and contains exactly one file: a README added on 14 December. It sets the
naming rule (`01-overview.png`, `03-saved-empty.png`) and lists the twelve student screens it was written
against: Overview, Catalogue, Saved, My track, Roadmaps, CV & ATS, Achievements, Support chat, Profile,
Settings, Entry, Every control. It also asks for employer and admin frames in their own subfolders.

No image was ever committed to that folder, at any commit. The twelve screens are named there and not
pictured. The screenshots that do exist are the six design mockups in `docs/design/mockups/` from 2 November
and the eight build frames in `docs/product/screenshots/` from 10 to 13 December.

### Duplicated and superseded

- The 24 October architecture set exists twice in history: `docs/{diagrams,pdf_exports}` and
  `docs/designs/{diagrams,pdf_exports}`. Same bytes, moved on 2 November. One set, not two.
- `DESIGNS.md` and `REQUIREMENTS.md` were moved on 2 November too; `DESIGNS.md` was deleted on 8 December and
  its content survives as `docs/architecture/planned-architecture/2026-11-02/DESIGNS.md`.
- Four duplicate pairs among the files that are still in the tree, identical bytes: the two 404 frames, and
  three card-audit pairs (`f3-front-390` with `mx-front-390`, `img-hover-1280` with `img-scroll-1280`,
  `03-internship-front-1280` with `11-internship-plate-1280`). Eight files, four pictures.
- The six UI/UX screens were re-shot the day they landed: four of them were byte-identical in the first
  commit and were replaced within hours, so only the final set is in the tree.
