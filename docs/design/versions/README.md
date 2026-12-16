# UI/UX, by version

The design work, filed the way the architecture is: one folder per version, oldest first, named with the
version and its date. What is inside a folder was drawn or captured while that version was current.

Two sets, kept apart on purpose:

- **old** - drawn before the build, on the Figma canvas. There is one folder of these: V0.
- **new** - captured from the running product. V8 and V10.

Everything here is sorted by date. Nothing is called "screenshot": a folder says which version it is and
what it holds.

| Version | Date | Folder | What it holds | Where it came from |
| --- | --- | --- | --- | --- |
| V0 | 2 Nov 2026 | [v00-2026-11-02-figma-designs](v00-2026-11-02-figma-designs/README.md) | six exported frames at 2x: landing, authentication, student hub, employer, admin, mobile | the Figma file, frames 01 to 06 (old) |
| V8 | 10 to 13 Dec 2026 | [v08-2026-12-10-build-frames](v08-2026-12-10-build-frames/README.md) | eight page captures of the built product, two of them admin catalogue states | the running build (new) |
| V10 | 13 to 14 Dec 2026 | [v10-2026-12-13-states-and-audit](v10-2026-12-13-states-and-audit/README.md) | the 404 pages, the signed-in and signed-out states, and the copy and layout audit frames | the running build (new) |

A version with no folder had no design or capture material of its own. The architecture's own version
folders ([../../architecture/versions/](../../architecture/versions/README.md)) list, per version, which of
these landed while it was current.

## The Figma canvas, and what is missing from it

The design work was drawn on one canvas,
[HuntYourTrack - UI UX Wireframes & Mockups](https://www.figma.com/design/1IRQUalpMLnDsrWdByB0uW)
(file key `1IRQUalpMLnDsrWdByB0uW`), twenty frames on a single page, plus a FigJam board,
[HuntYourTrack - System State & Lifecycle Diagram](https://www.figma.com/board/LZD5TcXR4hOkupzCyXfzoq)
(file key `LZD5TcXR4hOkupzCyXfzoq`).

Six of the twenty frames were exported at 2x when they were drawn and are the six images in V0. The other
fourteen have never been in this repository, and as of 16 December 2026 they cannot be captured either: the
file page asks an anonymous viewer to sign up or log in, and the embed viewer returns a 404. Checked on
16 December 2026 in a fresh browser session with no Figma account.

So the fourteen are recorded, not pictured: [../figma-frames.md](../figma-frames.md) maps all twenty frames
to the page each one became and marks which rows are a read off the canvas and which are an inference. To
get them as images, the file's link sharing has to be set back to anyone-with-the-link, or the frames have
to be exported from an account that can open the file and dropped into
[v00-2026-11-02-figma-designs](v00-2026-11-02-figma-designs/).

A `.fig` file cannot be committed from here for the same reason: exporting one needs an account that can
open the file. What a new project can be linked to today is the file key and the two links above, which is
what each folder's README records.
