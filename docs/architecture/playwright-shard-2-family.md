# Shard 2's eleven failures were two different things

On 8640a66c, shard 2 failed eleven cases and the list read as one family:

```
search-facet-aliases:49   search-facet-aliases:65   search-provider-facet-find:70
student-scroll:83         student-scroll:106         roadmap-tools-bar:132
scored-cover-rule:54
```

(most of them on both viewports). It was read as a flake family for a day, and every attempt to
chase it as one - worker counts, re-runs, isolation - left the count where it was, because the
count was never measuring one thing.

**Two files were the flake. The other five cases were stable reds that had been sitting inside the
flake list**, and each one fails on an idle machine the first time it is run. No amount of
isolation, retrying or worker tuning would ever have moved them. That is the finding worth keeping:
a red count that mixes a race with four undiagnosed failures cannot go down by fixing the race, and
"eleven failures in shard 2" was a number that could not fall however much flake work was done.

## The flake: a closed section keeps its rows in layout

`search-facet-aliases:49/:65` and `search-provider-facet-find:70` are one fault. Both helpers
decided a filter section was open by asking whether a row inside it was visible:

```js
const first = rail(page).locator('.hyt-facet-check').first();
if (await first.isVisible()) return;   // "already open"
```

A closed section is collapsed with `grid-template-rows: 0fr; opacity: 0` (css/search-rail.css), and
that leaves every row inside it with its own 33px box. `isVisible()` answers true for a row nobody
has opened. On a quiet machine the probe runs before the rail's rows are laid out, gets false,
presses the section row and the section opens. On a loaded machine the rows are already laid out,
the probe gets true, presses nothing, and every tick after it is aimed at a box sitting behind the
section's own head and `.hyt-filter-rest` until the test spends its 60 seconds.

That is why it swapped in and out between heads with nothing landing, why it hit both viewports in
the same run (they share the machine's speed, not the page's state) and why `--workers=1` in CI
never touched it: the shard has one worker but the page still lays itself out while the click is in
flight.

Two fixes, either of which alone is enough for the test, both kept because they answer different
questions:

- the helpers read the section's own `aria-expanded`, press the row when it says closed, and wait
  for it to say open before touching a box (tests/search-facet-aliases.spec.ts,
  tests/search-provider-facet-find.spec.ts);
- a closed section is `visibility: hidden` (css/search-rail.css), which also takes its rows out of
  the tab order and the accessibility tree - a keyboard user was tabbing into a collapsed list of
  1,282 providers. Before: focus from the section's row went to its search box, its show-more
  button, then checkbox after checkbox of a section nobody had opened. After: it goes to the next
  section rows and the results.

## The stable reds

| case | what it was | fix |
| --- | --- | --- |
| `roadmap-tools-bar:132` | the bar has 19 controls, the case wanted 23. Nothing was missing: the five plain shapes became one Shapes door at 53d90e415, same five shapes, same keys. 23 - 5 + 1 = 19. | the count is 19, with the reason beside it |
| `student-scroll:106` | the CV strip lives in the dashboard's CV section, which is not active on load, so its labels had no box and every `getClientRects()` was empty: `readableLines 0`. | open the section from the CV figure, then measure |
| `student-scroll:83` | three faults in one case: an API stub answering `{}` for GET /roadmap (which the page reads as a plan with nothing in it), an assertion for `.sf-roadmap-empty` - markup from `roadmapRows()`, which nothing calls any more - and "Add your CV" asked for on the overview when the link lives in the closed CV section. | stub answers the server's shape; the empty state follows the page (the workspace's own "Add your first box"); the clearance is measured in the CV section |
| `scored-cover-rule:54` | the card was painting its fallback and the case could not see it: a refused picture is removed and the band keeps its `.hyt-cover-base` monogram plate, which the predicate did not accept. | the predicate accepts a plate with a height, and still refuses an empty band |

The dashboard also had a real fault found on the way: the Badges figure set `#sf-dashboard-badges`
and opened nothing, because that id is a block inside the achievements section and the router only
opens sections from the hash. It now opens the section through `HYT_WORKSPACE.select` and brings
the block into view.

## How to make the flake fail on purpose

On any box, saturate the CPU and run one of the search cases:

```bash
node -e 'let x=0;while(true){x++}' &
node -e 'let y=0;while(true){y++}' &
npx playwright test tests/search-facet-aliases.spec.ts -g "losing spelling in the address bar" \
  --workers=1 --project=desktop
```

Before the fixes it fails at 60s with `locator.check` intercepted by `.hyt-facet-head`. After them
the three cases that tick a facet pass under the same load in 58s.

## The rule this leaves

1. Ask the state you are acting on, not the layout you think it implies. A clipped child has a box,
   so `isVisible()` is not "open".
2. Measure where the reader meets the thing. A panel inside an inactive section has no boxes, and a
   fixed sleep is not a wait.
3. When a case fails a check about a fallback, look at the pixels before believing the product is
   wrong. This one was painting a plate the whole time.
