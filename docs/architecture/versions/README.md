# HuntYourTrack architecture

Architecture is the parent here, and the schema is what it is written around. Below are the fourteen
versions of it, oldest first, one folder each, named with the version and its date.

Read in this order and you walk the database from a sketch in October to 49 tables in December. V12 is
the first version whose document covers the whole system rather than only the schema: the pages, the
API, the stores, the pipeline, the console, the build and the tests, with what is still missing named.

Every version folder holds the same things: the PlantUML source, a PDF and a PNG of every diagram in it,
and a README that shows the drawing and says what changed from the version before.

## The versions, in date order

### V0 - Design only, no database &nbsp; <sub>21 Oct to 22 Nov 2026</sub>

no schema yet | no issue, no SQL | commit `ad566b34`

[Open V0](v00-2026-10-24-design-only/README.md) | [his first ERD](v00-2026-10-24-design-only/v00-erd-first-sketch.pdf) | [all three V0 drawings](v00-2026-10-24-design-only/README.md)

### V1 - First schema &nbsp; <sub>23 Nov 2026</sub>

5 tables, 0 views, 38 columns | issues #120, US34 | commit `9f91a880`

[Open V1](v01-2026-11-23-first-schema/README.md) | [ERD PDF](v01-2026-11-23-first-schema/v1-erd.pdf)

### V2 - Modular backend &nbsp; <sub>23 Nov 2026</sub>

9 tables, 0 views, 72 columns | issues US38 | commit `46d94f9c`

[Open V2](v02-2026-11-23-modular-backend/README.md) | [ERD PDF](v02-2026-11-23-modular-backend/v2-erd.pdf)

### V3 - Sprint 2 hybrid &nbsp; <sub>2 Dec 2026</sub>

8 tables, 0 views, 82 columns | issues #158, US35 | commit `0f6f910b`

[Open V3](v03-2026-12-02-sprint2-hybrid/README.md) | [ERD PDF](v03-2026-12-02-sprint2-hybrid/v3-erd.pdf)

### V4 - The project tree &nbsp; <sub>8 Dec 2026</sub>

29 tables, 0 views, 315 columns | issues #197, US74 | commit `77d9db6c`

[Open V4](v04-2026-12-08-project-tree/README.md) | [ERD PDF](v04-2026-12-08-project-tree/v4-erd.pdf)

### V5 - Same-day build-out &nbsp; <sub>8 Dec 2026</sub>

36 tables, 0 views, 406 columns | issues #402, #448, #483, #495, #531 | commit `a0ca5dda`

[Open V5](v05-2026-12-08-same-day-buildout/README.md) | [ERD PDF](v05-2026-12-08-same-day-buildout/v5-erd.pdf)

### V6 - Accounts and two views &nbsp; <sub>8 to 9 Dec 2026</sub>

38 tables, 2 views, 445 columns | issues #533, #551, #577 | commit `7dda71f5`

[Open V6](v06-2026-12-09-accounts-and-two-views/README.md) | [ERD PDF](v06-2026-12-09-accounts-and-two-views/v6-erd.pdf)

### V7 - Service actions &nbsp; <sub>9 Dec 2026</sub>

39 tables, 2 views, 462 columns | issues #581, #601, US249, US277, US301 | commit `4d9f32ed`

[Open V7](v07-2026-12-09-service-actions/README.md) | [ERD PDF](v07-2026-12-09-service-actions/v7-erd.pdf)

### V8 - The forty-table plateau &nbsp; <sub>9 to 12 Dec 2026</sub>

40 tables, 2 views, 477 columns | issues #858, US372 | commit `75e9ef81`

[Open V8](v08-2026-12-12-forty-table-plateau/README.md) | [ERD PDF](v08-2026-12-12-forty-table-plateau/v8-erd.pdf)

### V9 - Messages and sharing &nbsp; <sub>12 Dec 2026</sub>

42 tables, 2 views, 489 columns | issues #1809, #1928 | commit `2ddbbb6e`

[Open V9](v09-2026-12-12-messages-and-sharing/README.md) | [ERD PDF](v09-2026-12-12-messages-and-sharing/v9-erd.pdf)

### V10 - Achievements and the admin hierarchy &nbsp; <sub>13 Dec 2026</sub>

44 tables, 2 views, 507 columns | issues #2031, #2032, #2033, #2053, #2132 | commit `355277b8`

[Open V10](v10-2026-12-13-achievements-and-admin/README.md) | [ERD PDF](v10-2026-12-13-achievements-and-admin/v10-erd.pdf)

### V11 - Employer team, media and CV files &nbsp; <sub>14 Dec 2026</sub>

48 tables, 2 views, 541 columns | issues #2417, #2472, #2473 to #2484 | commit `a0c341b3`

[Open V11](v11-2026-12-14-employer-team-media-cv/README.md) | [ERD PDF](v11-2026-12-14-employer-team-media-cv/v11-erd.pdf)

### V12 - The whole system &nbsp; <sub>22 Dec 2026</sub>

49 tables, 2 views, 583 columns, 60 foreign keys | commit `740dc1bb`

[Open V12](v12-2026-12-22-whole-system/README.md) | [ERD PDF](v12-2026-12-22-whole-system/v12-erd.pdf) | [the document as one PDF](v12-2026-12-22-whole-system/v12-architecture.pdf)

One table added since V11 - `student_skills` - and seven column migrations. The document is the whole
system as it stands at `740dc1bb`: 24 pages, 169 endpoints, 70 migrations, the nightly run, the admin
console, the seven workflows and the tests, with the gaps named rather than left out.

### V13 - The whole system, re-measured &nbsp; <sub>24 Dec 2026</sub>

50 tables, 2 views, 594 columns, 56 foreign-key columns, 77 migrations | commit `561bbb49`

[Open V13](v13-2026-12-24-whole-system/README.md) | [ERD PDF](v13-2026-12-24-whole-system/v13-erd.pdf) | [the system map](v13-2026-12-24-whole-system/v13-system-map.pdf)

One table added since V12 - `for_you_renders` - and seven migrations. The document is the whole system
as it stands at `561bbb49`: 24 pages, 179 route registrations, 77 migrations, the nightly run's 40
steps, the admin console, the nine workflows and the tests, with the three flows that matter most, a
register of the values that have two writers, a register of what each check catches and misses, and a
separate section for what is planned rather than built. Every number in it was re-measured at that
commit; nothing is carried over from V12.

## How a version was decided

A version is a change to the **set** of tables and views: a box appears, disappears, is renamed, or a table
becomes a view. That is where an ERD looks different rather than just fuller. Column-only changes do not start
a version, and each drawing is made at its version's **last commit**, so it carries every column that version
ended with. One version per migration was rejected: 61 migrations are a changelog, several move one column,
and three land on the same afternoon.

Two judgement calls, both recorded in the folder they affect:

- **V5** is five merges on one afternoon (30, 32, 33, 35 and 36 tables, all 8 December). One drawing, made at the
  last of the five.
- **V10** folds a revert. `#2031` added `student_achievements`, `#2032` took it out about an hour later, `#2033`
  put it back keyed to `accounts`. The middle state is described in V10's README instead of being drawn.

## How the drawings were made

Each ERD from V1 to V12 is drawn from the migrations replayed at that version's last commit, not from today's
schema. The version README beside each drawing records its date, boundary, shape, issues and commit. Those
labels stay in the README rather than in the diagram image, so diagrams remain clean when opened or printed.
The shape is the replay's own count, so a README cannot claim a number the migrations do not produce.
PlantUML 1.2024.7 is pinned. Icons are OpenIconic glyphs drawn as vector paths; PDFs contain no raster
image, so zooming does not pixelate.

```bash
java -jar plantuml.jar -tsvg v07-2026-12-09-service-actions/v7-erd.puml
java -jar plantuml.jar -tpng -Sdpi=140 v07-2026-12-09-service-actions/v7-erd.puml
python3 -c "import pymupdf; d=pymupdf.open('v7-erd.svg'); open('v7-erd.pdf','wb').write(d.convert_to_pdf())"
```

Versioned diagrams keep their descriptive labels and commit metadata in the adjacent README, not in the
rendered image or PDF. Run `python3 docs/architecture/tools/check-versioned-titles.py` to check that sources
have no top-level title directive, their hashes match the last rendered source, and all SVG, PNG and PDF
renders exist. After changing a source, regenerate its renders and update `versions/render-sources.txt`.

## V0 is a different kind of drawing

No SQL exists before 23 November, so V0 has nothing to replay. It holds the three drawings made on 24 October:
the conceptual database, the first ERD, which is a hand-arranged sketch of seven numbered boxes with their
attributes and relationship hexagons rather than a schema, and the UML class model. Their raw source files are in [`sources/v00-original/`](../sources/v00-original/).

## Design, UI/UX and screenshots

These are not diagrams of the schema, so they are not copied into every version. Each version's README lists
the ones that landed while that version was current, and they live where the repository keeps them:

| Version | Design and UX | Pictures of the build |
| --- | --- | --- |
| V0 | `DESIGNS.md`, `UI_UX_DESIGN.md`, `REQUIREMENTS.md` | `docs/design/versions/v00-2026-11-02-figma-designs/` six frames of the Figma canvas, exported at 2x |
| V5 | `docs/architecture/planned-architecture/2026-11-02/DESIGNS.md`, the use cases and state models | none |
| V8 | none | `docs/design/versions/v08-2026-12-10-build-frames/` eight build frames |
| V10 | `docs/design/admin-dashboard-comparison.md` | `docs/design/versions/v10-2026-12-13-states-and-audit/` the 404 and signed-in states, plus ten audit frames |
| V11 | `docs/design/UX&UI New/README.md` | none |

All three picture folders live under [`docs/design/versions/`](../../design/versions/README.md), which is the
design's own version index: one folder per version, oldest first, the designs drawn before the build kept
apart from the captures taken from it. Nothing there is called "screenshot".

The `UX&UI New` folder holds no screens. It exists, added on 14 December, and contains one file: a README that
names the twelve student screens it was written for. No image was ever committed to it.

`INVENTORY.md` is the survey this came from: every version boundary, every design and screenshot artefact,
and what the repository's earlier history holds.

Source: `EngMohamedelabsy/HuntYourTrack` at `503607a7`, read on 15 December 2026. Nothing in the repository was
changed or pushed.
