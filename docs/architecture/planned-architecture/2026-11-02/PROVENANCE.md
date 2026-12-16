# Where the old set came from

The source and PDF files in this folder are byte-for-byte copies from the repository
`EngMohamedelabsy/HuntYourTrack`. They were moved and renamed in git history, but their bytes were not
changed by that move.

## The commit

| Item | Value |
| --- | --- |
| Repository | `EngMohamedelabsy/HuntYourTrack` (public) |
| Commit the files were taken from | `cff7c95b` (the last commit that still carried them, 8 December 2026) |
| Original files first added | `ad566b34`, 24 October 2026, "Add project documentation" |
| Last source content change | `d5badc43`, 24 October 2026, removed comments from the five `.puml` files |
| Commit that moved them into `docs/designs/` | `27ff3b69`, 2 November 2026, "refactor(docs): Structure docs into dedicated folders, eliminate Arabic text, and integrate high-fidelity UI screens" |
| Commit that removed them | `b8e95a36`, 8 December 2026, "Rebuild the documentation around the code, and tidy the repository root" |
| Path in the repository | `docs/designs/` |

The .puml sources last changed on 24 October in `d5badc43`; the 2 November commit `27ff3b69` renamed and moved the files without changing their bytes, and the PDFs were never re-rendered after the 24 October source change. The 24 October change removed comments only; the diagram statements stayed the same.

The PDFs were produced by PlantUML itself (`Producer: OpenPDF 3.0.5`, one page each), from the five
`.puml` sources in `diagrams/`. Their page sizes are in the table below.

| PDF | Pages | Page size (points) |
| --- | --- | --- |
| `Architecture.pdf` | 1 | 744 x 619 |
| `ComponentDiagram.pdf` | 1 | 1791 x 898 |
| `DataBase.pdf` | 1 | 1309 x 877 |
| `ERD.pdf` | 1 | 1670 x 1429 |
| `UML.pdf` | 1 | 1021 x 740 |

## Check it yourself

In a clone of the repository:

```bash
git log --all --oneline --date=short --pretty='%h %ad %s' -- docs/designs
git ls-tree -r --name-only cff7c95b docs/designs
git show cff7c95b:docs/designs/pdf_exports/ERD.pdf > /tmp/ERD.pdf
cmp /tmp/ERD.pdf pdf_exports/ERD.pdf && echo identical
```

On GitHub, the folder is browsable at a pinned commit:
`https://github.com/EngMohamedelabsy/HuntYourTrack/tree/cff7c95b/docs/designs`

## What was searched for anything newer

- This archive contains the five PDFs from the pre-schema plan. The current `docs/architecture/` and
  `docs/architecture/versions/` folders contain separate, later diagram PDFs; those are not part of this
  archive.
- The old `docs/designs/pdf_exports/` path was removed from the tree on 8 December. The copies here retain
  the files from the last commit that carried that set.

The folder's 2 November date records the move into `docs/designs/`, not a new drawing or render. The
PDFs and source files in this archive are the older pre-schema set; the current diagrams and versioned
schema snapshots live elsewhere in the repository.
