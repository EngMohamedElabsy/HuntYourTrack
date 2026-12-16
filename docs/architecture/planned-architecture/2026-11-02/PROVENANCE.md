# Where the old set came from

Every file in this folder is a byte-for-byte copy of a file in the repository
`EngMohamedelabsy/HuntYourTrack`, taken out of git history. Nothing was re-exported, re-rendered or
renamed.

## The commit

| Item | Value |
| --- | --- |
| Repository | `EngMohamedelabsy/HuntYourTrack` (public) |
| Commit the files were taken from | `cff7c95b` (the last commit that still carried them, 8 December 2026) |
| Commit that created them | `27ff3b69`, 2 November 2026, "refactor(docs): Structure docs into dedicated folders, eliminate Arabic text, and integrate high-fidelity UI screens" |
| Commit that removed them | `b8e95a36`, 8 December 2026, "Rebuild the documentation around the code, and tidy the repository root" |
| Path in the repository | `docs/designs/` |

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

- every commit on every branch (`git log --all`) for a PDF added at any time: the only architecture
  PDFs the repository has ever held are these five (plus the course guidelines PDF and two CV test
  fixtures);
- every commit that touched `docs/` between 11 and 15 December 2026: documentation work on those days
  regenerated the ERD and added screenshots, card walkthroughs and design images, and added no PDFs;
- the file trees of all branches at their tips: no branch still carries `docs/designs/pdf_exports`.

So this set is dated 2 November 2026, not 13 or 14 December. If the version you remember from two days
ago was on your own machine rather than in the repository, it is not in git, and it is not here.
