# Documentation

HuntYourTrack matches Egyptian students to courses, internships and jobs. This folder is the written
record of how it is built and what it was built from. Where a document and the code disagree, the code
wins; the fix is to change the document.

## Three things, in one line each

- **What the system is.** One static site, one Node process that answers `/api/v1`, and one nightly
  collector. The site is what a visitor loads; the process serves it locally and answers the API from
  MySQL and MongoDB, or from the shipped dataset when no database is reachable; the collector writes
  that dataset, and the catalog pipeline makes no model call.
- **How the data reaches the page.** A provider row is written into the database by a connector, leaves
  the database on two paths (the nightly dataset export and the API), the page loads the card from one
  of them, and a card opens a detail page and a roadmap step. The student's own facts live in four
  places and feed the match score. [architecture/data-paths.md](architecture/data-paths.md) walks both
  paths end to end and says where each one is fragile.
- **Where the twelve versions came from.**
  [architecture/versions/](architecture/versions/) holds V0 to V11, one folder per shape of the schema.
  Each was cut by replaying the migrations in `database/mysql/manifest.json` in manifest order and
  counting what existed at that commit, not by reading the documents of the day; every version README
  names its boundary commit. [architecture/versions/INVENTORY.md](architecture/versions/INVENTORY.md)
  says which versions exist, how many commits and issues sit behind each, and what design material
  landed alongside it.

## What is in here

| Folder | What it holds |
| --- | --- |
| [architecture/](architecture/) | the built system in seven files, one per system - the static site, the API process, the data stores, the ingestion pipeline, accounts and permissions, the CV engine, deployment and CI - with every diagram in PlantUML, SVG, PNG and vector PDF |
| [architecture/versions/](architecture/versions/) | V0 to V13 of the architecture and the schema, each with a PlantUML source, SVG, PDF, PNG and a README that names its boundary commit and its table count; [V13](architecture/versions/v13-2026-12-24-whole-system/README.md) is the whole system at `561bbb49` |
| [architecture/planned-architecture/2026-11-02/](architecture/planned-architecture/2026-11-02/) | the planned architecture as drawn on 2 November 2026, kept byte for byte so the plan and the build can be read side by side |
| [design/](design/) | the design system: tokens, layouts, the screen specifications, the Figma frames and the exported mockups, plus [ui-ux-by-version.md](design/ui-ux-by-version.md) (the whole design record by version, with the pictures inside it) and [figma-element-inventory.md](design/figma-element-inventory.md) (the element inventory per screen) |
| [product/](product/) | pictures of the running product: page captures, 404 and signed-in states, the copy and layout audit |
| [project/](project/) | the log, the state of play, the decisions, the demo script, the metrics and the run reports |
| [build-log.md](build-log.md) | the build ledger: the rules that cannot be broken, what each area of the product does now, and one entry per landed change with how it was proved and its commit. Read it before starting work on the product |
| [reference/](reference/) | what the system must do and how to run it: the API contract, the failure catalogue, the requirements, the specs, the roadmap tree, the course guidelines, deployment, local running, persistence |

## Reading order

If you have five minutes: this page, then [project/project-state.md](project/project-state.md), then the
[system map](architecture/system-map.md). If you are checking whether a number in a document is true,
[architecture/data-figures.md](architecture/data-figures.md) names the file each figure is counted from
and the command that recomputes it.
