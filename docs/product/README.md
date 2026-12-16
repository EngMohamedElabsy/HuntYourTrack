# Pictures of the built thing

These are captures of the running product, not designs. Design work lives in [../design/](../design/), and
so do the pictures now: they are filed by the version they were taken at, under
[../design/versions/](../design/versions/README.md).

| Version | Folder | What it holds |
| --- | --- | --- |
| V0, 2 Nov 2026 | [../design/versions/v00-2026-11-02-figma-designs/](../design/versions/v00-2026-11-02-figma-designs/README.md) | the six Figma frames, drawn before the build |
| V8, 10 to 13 Dec 2026 | [../design/versions/v08-2026-12-10-build-frames/](../design/versions/v08-2026-12-10-build-frames/README.md) | eight page captures of the build |
| V10, 13 to 14 Dec 2026 | [../design/versions/v10-2026-12-13-states-and-audit/](../design/versions/v10-2026-12-13-states-and-audit/README.md) | the 404 and For you states, and the ten audit frames |

Nothing here is called "screenshot": each folder names its version and its date, and the index at
[../design/versions/README.md](../design/versions/README.md) reads in date order.

## The card audit set was removed on 15 December 2026

`docs/card-audit/` held 61 files of card evidence: course, internship and job card fronts and backs at
390 and 1280, the flip and hover states, the row and plate captures, and three walkthrough videos. The
owner asked for it to go. It is not lost: every file is still readable at the commit before the
restructure,

    git show fddf0f32:docs/card-audit/

Four pairs in that set were byte-identical - `img-scroll-1280.png` with `img-hover-1280.png`,
`11-internship-plate-1280.png` with `03-internship-front-1280.png`, `mx-front-390.png` with
`f3-front-390.png`, and `404-prefix.png` with `404-root.png`. In the audit those identical bytes are the
finding, not a filing mistake, which is why the set was never deduplicated. The last of those pairs is the
one still in the tree, in [../design/versions/v10-2026-12-13-states-and-audit/](../design/versions/v10-2026-12-13-states-and-audit/README.md).
