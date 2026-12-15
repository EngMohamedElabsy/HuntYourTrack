# Pictures of the built thing

These are captures of the running product, not designs. Design work lives in [../design/](../design/).

| Folder | What it holds |
| --- | --- |
| [screenshots/](screenshots/) | the eight page captures: landing, catalogue, student, employer, admin, mobile, and two admin catalogue states |
| [media/](media/) | 404 pages, signed-in and signed-out states, and [media/audit/](media/audit/) with the copy and layout audit frames |

## The card audit set was removed on 15 December 2026

`docs/card-audit/` held 61 files of card evidence: course, internship and job card fronts and backs at
390 and 1280, the flip and hover states, the row and plate captures, and three walkthrough videos. The
owner asked for it to go. It is not lost: every file is still readable at the commit before the
restructure,

    git show fddf0f32:docs/card-audit/

Four pairs in that set were byte-identical - `img-scroll-1280.png` with `img-hover-1280.png`,
`11-internship-plate-1280.png` with `03-internship-front-1280.png`, `mx-front-390.png` with
`f3-front-390.png`, and `media/404-prefix.png` with `media/404-root.png`. In the audit those identical
bytes are the finding, not a filing mistake, which is why the set was never deduplicated. The media
pair survives here.
