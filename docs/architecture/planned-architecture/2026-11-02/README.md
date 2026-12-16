# 2 November 2026: the planned architecture

This is the architecture as it was designed before the schema existed, kept byte for byte as it was
committed on 2 November 2026 and deleted from the tree on 8 December 2026. It is here so the planned
design and the built one can be read side by side. It is not the current architecture and it is not a
schema: for the schema as it actually landed, version by version, read [../../versions/](../../versions/).

| File | What it is |
| --- | --- |
| [DESIGNS.md](DESIGNS.md) | the index that shipped with the set: use cases, domain model, state diagrams |
| [PROVENANCE.md](PROVENANCE.md) | where each file came from and how it was produced |
| [diagrams/](diagrams/) | five PlantUML sources: architecture, component diagram, database, ERD, UML classes |
| [pdf_exports/](pdf_exports/) | the five rendered PDFs |

Two facts worth knowing before you compare these with the current set:

- The PDFs are dated 24 October 2026. The PlantUML sources were edited on 2 November 2026 and never
  re-rendered, so where a source and its PDF disagree, the PDF is the older artefact and the source is
  the newer intent.
- These drawings describe a plan. The table counts, the column lists and the service names in the
  current [versions](../../versions/) are measured from the migrations at each commit, not drawn by hand.

Recovered from commit `cff7c95b` (`docs/designs/`), byte-identical to that commit.
