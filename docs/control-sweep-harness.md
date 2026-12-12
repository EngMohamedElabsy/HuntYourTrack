# Sweeping the pages for controls that do nothing

A control that does nothing and a probe that measured nothing look identical in a
results table. Every false verdict on the roadmap's Clear button on 2026-12-12 came
from the instrument, not the product: three separate sweeps called it dead, and the
button asks before it wipes, clears correctly, and offers Undo.

These four rules are what the sweep has to do before it is allowed to say "dead".

## 1. A native dialog is not a dead control

`window.confirm`, `alert` and `prompt` are invisible to a headless probe. Depending on
how the harness is configured they read as one of two opposite things:

- A harness that auto-dismisses dialogs sees the press do nothing, and records
  **dead**.
- A harness that leaves the dialog unhandled blocks the renderer on it, and records
  **frozen page** - no `evaluate` comes back, no `requestAnimationFrame` counter
  reads, and the whole page looks hung.

Neither is a product fault. The control is asking first.

So the sweep registers a dialog handler **before it presses anything**, records every
dialog with the control that raised it and the question text, and then chooses
deliberately:

- **accept** to test that the action happens,
- **dismiss** to test that the guard holds and nothing changes.

Measured on the deployed build for Clear roadmap: accepting took the plan from 5 boxes to
0 and the graph from 173 nodes to 77; dismissing changed nothing.

A control that raises a dialog is recorded as **asks first**, with the question, never
as dead. Both outcomes are recorded, because "it clears" and "it refuses to clear when
I say no" are two different claims and both need evidence.

Playwright:

```js
const dialogs = [];
page.on('dialog', async (d) => {
  dialogs.push({ type: d.type(), message: d.message() });
  if (mode === 'accept') await d.accept(); else await d.dismiss();
});
```

Raw CDP: `Page.javascriptDialogOpening` arrives as an event; answer it with
`Page.handleJavaScriptDialog({accept: true|false})`. A dialog left unanswered holds the
renderer, which is exactly the freeze that was mistaken for a hang.

### The controls that ask first today

Checked on the tree at the time of writing. Any sweep that presses these must expect a
dialog:

| Where | Control | Question |
| --- | --- | --- |
| Roadmap | Clear roadmap | "Clear this roadmap? N boxes will be removed from this track. You can undo it." - and on an empty plan, "Clear this roadmap? There is nothing on this track to remove.", which still asks |
| Roadmap | a box's note button | `prompt` for the note text |
| Roadmap | "Label for the next box" | `prompt` for the label |
| Employer | a posting's Delete | "Delete ...? It comes off the board for good. This cannot be undone." |
| Student | Withdraw an application | "Withdraw this application? ... You cannot undo this from here." |
| Admin console | a service's action | `confirm` built by `confirmText(service, s)` |
| Admin console | an export with no rows | `alert` "Nothing to export..." |

## 2. Scroll the target into view before hit-testing it

`document.elementFromPoint` only answers inside the viewport. A control below the fold
returns `null`, and a probe that reads that as "something is covering it" invents an
overlay. At 375 the roadmap's skill buttons sit at y=1377 to y=2403 in an 812px
viewport; every one of them was reported "click point covered by another element".

Scroll first, then hit-test, then press.

## 3. Phone widths need touch emulation, not just a narrow window

Some action rows are hover-gated:

```css
.hyt-node .hyt-node-actions { opacity: 0; pointer-events: none; }
@media (hover: none) and (pointer: coarse) { .hyt-node .hyt-node-actions { opacity: 1; pointer-events: auto; } }
```

A narrow window without touch emulation still reports `hover: hover`, so the actions
stay `pointer-events: none` and a correct hit-test reports the node behind them. Ten
roadmap controls were called dead that way. A real touch tap ticks the skill done.

Set the media features as well as the viewport: `Emulation.setTouchEmulationEnabled`
plus a mobile device metric override in CDP, or `hasTouch: true` in a Playwright
context.

## 4. Open the panel before judging what is inside it

A control inside a closed `<details>` or a hidden panel has a rect, is "visible" by
`offsetParent`, and cannot be clicked, because the panel's summary and the page behind
it are on top. Four "your own box" fields on the roadmap were recorded "covered" that
way at 1440. Open the panel, then measure.

## What a verdict has to carry

For every control, the sweep records the state it was measured in, and the verdict is
one of:

- **changed** - and what changed (hash, section, count, class, aria state, list size).
- **asks first** - with the question, and both outcomes when both were tried.
- **absent in this state** - naming the state (collapsed panel, empty list, signed out).
- **dead** - only after rules 1 to 4 have been applied and the press is known to have
  landed on the element itself.

"No state change" and "dead" are not the same verdict. Merging them is what produced
all three false reports on Clear roadmap.
