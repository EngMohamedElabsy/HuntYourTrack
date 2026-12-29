# The phone dock and the phone bar: decisions and measurements

Three things about the bottom of a phone screen that were measured rather than guessed, and the
decisions that came out of them. Written 2026-12-10 against main `56825b7e`. If you are picking
this up later, every number below was read off a running page at the width named beside it.

## 1. There are two bars, and that is not a defect

`mobile-shell.js` is loaded by exactly three pages: `pages/student.html`, `pages/employer.html`
and `pages/admin.html`. Those pages get `#hyt-mnav-bar`, the workspace dock, and
`html.hyt-mnav-on`. Every other page - `index.html`, `courses.html`, `internships.html`,
`jobs.html`, `provider.html` - renders the older `.mobile-bottom-nav` injected by
`mobile-nav.js`.

So a measurement of "the dock" is only meaningful with the page named. The two bars were
measured on main at 349 and 360:

| | workspace dock (`#hyt-mnav-bar`) | legacy bar (`.mobile-bottom-nav`) |
|---|---|---|
| height | 64 | 64 |
| radius | 32px | 32px |
| icon | 24px | 24px |
| reserved page padding | 104px | 82px |
| content clearance at the end of the page | 126px above the bar | 71px above the bar |

Both clear the page end. Neither is broken. They were aligned on appearance (patch
`p7-legacy-bar-surface-and-labels.patch`: opaque surface, the workspace border and shadow, a
fixed 10px label) so that moving between the home page and the dashboard does not visibly swap
the furniture. Migrating the catalog pages onto the shell is a real unit - the shell needs
nav items, pins and a grouped sheet that a public page has no data for - and it is deliberately
not done. That migration is the follow-up.

## 2. The dock keeps covering content mid-scroll, by decision

A fixed bar that content slides under is normal on a phone, and a frame showing content under
the bar is not evidence of a clipped page. What matters is the end of the page, and it clears:
the workspace dock reserves 104px (`calc(64px + safe-area + 40px)` on `.hyt-workspace-main`) and
the last card ends 126px above the bar at 349 and 360; the legacy bar reserves 82px and leaves
71px. Do not "fix" the overlap. If you need to check it, scroll to the end and compare the last
element's bottom with `#hyt-mnav-bar`'s top edge.

One boundary note: `mobile-shell.js` claims the page at width `<= 960` (`PHONE_MAX`), so at
exactly 960 the phone shell owns the layout and the rail is `display: none`. The rail's CSS
blocks are `min-width: 961px` so that exactly one system owns that pixel. Before that change
they said 960, and a zero-height rail panel at exactly 960 was measured and read as a clip-path
fault; it was the shell winning. Do not move those values back.

## 3. Six labels at 320dp, and the follow-up that was deferred

At 320 the legacy bar's pill is 296px inside 12px insets. Six labels at the 9.5px floor measure
Home 27, Courses 38, Internships 52, Jobs 23, Roadmap 43, Providers 44 - 227px of word, plus
five separations and 14px of pill padding. The tightest pair, Roadmap and Providers, is 3px
apart. At 349 it is 7px, and at 360 - where the label is the full 10px - it is 9px.

Nothing overlaps and nothing is truncated, so this was left as it is: it is not a regression,
and raising it needs more than a declaration. The deferred fix, if someone wants 320 to feel
right:

- **Show five destinations plus a More control at 340 and below.** Five words in 296px are
  comfortable at 10px, and the sixth destination moves one tap away only on the narrowest
  phones. This is a markup change in `mobile-nav.js` plus a rule, and the More control needs a
  home, which is the phone sheet.
- Do **not** drop the label below 9.5px to make six fit. At 8.5px it stops being a label.

## 4. The account name in the top bar

At 360 the account chip was capped at `calc(100vw - 238px)` = 122px, which left the name 52px
of the 65px "Mohamed" needed; at 349 the cap was 111px and the name 41px. The cap was the
binding constraint, not the row: with the cap lifted, the chip takes 135px (avatar, the full
65px name, the caret) and the row grows from 209 to 222 inside a 334px container, leaving 112px
of the bar empty. Nothing else in the row had to give way, so neither the bookmark nor the
theme toggle had to move.

The reserve is now `calc(100vw - 210px)`. After: the name reads in full at 360 and 349, the
document width still equals the viewport at both, and at 320 it is 40 of 65 - truncated, no
overflow, consistent with the label decision above.

## 5. Two navigation surfaces on one signed-in page

A signed-in workspace page draws the dock's eight destinations in the left column and, above it,
the shared header's own row of six icons. Both are visible, both are reachable, and neither is a
fault a visibility check can see - the dock case asserts exactly that and passes on all four pages
it can sign into.

It is still two navigation surfaces on one page, and the consolidation the dock series is doing is
not finished while the header row is there. Recorded here so the series is not declared complete
before that is decided: either the header row loses its destinations and keeps only the account and
the theme, or the dock stops carrying what the header already carries. That is a design decision,
not a cleanup.
