# Roadmap board: shapes, the properties panel, and the frame

Written 22 Dec 2026, after the Excalidraw gap map was accepted. This is the build plan for the
next pass on `roadmap-boxes`, not a description of shipped work. Everything here follows the two
rules that came out of that night: **nothing hides** (a control that cannot act is dimmed) and
**nothing inert** (a tool ships only when pressing it does something visible, proved by a frame).

## What is being added

1. Three plain shapes on the free canvas: rectangle, diamond, ellipse.
2. A properties panel for whatever is selected: stroke, background, stroke width, stroke style,
   edges, opacity, the four layer actions, duplicate, delete, group, ungroup; for text also font
   family, size and alignment.
3. A frame: a named region that holds the boxes belonging to it.
4. Resize handles and multi-select, because a box you cannot size by its corner is a form field.

## Data model

The plan record already carries `ids`, `pos`, `notes`, `custom`, `cards`, `texts`, `edges`,
`layers`, `nums`. Shapes join it as one more array, the same way `texts` did:

```js
state.shapes = [{ id, kind: 'rect'|'diamond'|'ellipse', x, y, w, h,
                  stroke: '#1e1e1e', bg: 'transparent', width: 2,
                  style: 'solid'|'dashed'|'dotted', edges: 'sharp'|'round',
                  opacity: 100, group: null, frame: null }]
```

`state.frames = [{ id, name, x, y, w, h }]` for the frame, and `group` on a shape or a text is the
id of the group it belongs to, so a group is a string, not a second object graph.

Three places must know about a new array, and missing one is how a shape disappears on reload:

- `blank()` — the empty plan.
- `adopt()` — the whitelist that reads a stored plan back. Validate each field to its own range
  rather than trusting the file: `w`/`h` clamped, colours matched against `#rrggbb` or
  `transparent`, `opacity` 0–100, `kind` and `style` against their small allowed sets. Anything
  that fails is dropped, not repaired into something he did not draw.
- `planSnapshot()` — the save fingerprint, so a change to a shape's colour is a change the page
  knows it has to save.

Text already shows the pattern: `syncTexts()` keeps a `textNodes` map, creates a node on first
sight, updates it in place, and removes the node for a shape that is gone. Shapes get the same
function with one difference: a shape's node is an `<svg>` inside a positioned wrapper, so its
geometry and its paint can be set as attributes rather than through a style string.

## Rendering

A shape is drawn in the canvas group next to `.hyt-text`, positioned from `state.pos`-style world
coordinates. Stroke, fill, dash pattern, corner radius and opacity are attributes on the SVG, so
zoom scales them with everything else — the same rule the boxes and the text already follow.

The frame is drawn *under* the boxes as a rounded outline with its name in the corner, and it is
not selectable by clicking inside it: clicking the frame's border or its name selects it, clicking
its middle selects what is inside. That is the difference between a frame and a background.

## The properties panel

One panel, at the right of the board on a desktop and as a sheet from the bottom at 375. It is
present only while something is selected, which is the whole point of it: selection is what makes
the board feel like a tool rather than a settings page.

It is one component with three configurations:

- **shape**: stroke, background, width, style, edges, opacity, layers, actions.
- **text**: stroke (colour), font family (Hand-drawn / Normal / Code, mapped to the three stacks the
  page already loads), size, alignment, layers, actions.
- **box**: the box's own fields today (course, step, done) plus the layer actions. A catalogue box
  keeps its identity; only what the plan owns is editable here.

Actions in every configuration: duplicate, delete, group, ungroup, and for a frame, name and
"put the selection in this frame".

Every control in the panel is wired to the same `save()` + `render()` path as the rest of the
board, and undo goes through `pushUndo()` like every other change, so a colour change is one step
in the history, not a repaint.

## Resize and multi-select

- Handles appear on the selected shape or text: four corners and four edges, drawn at a constant
  screen size so they stay usable at any zoom.
- Dragging a handle changes `w`/`h` (and for a box, nothing — a course box has its own size).
- Multi-select: a drag on empty canvas with the selection tool draws a marquee; shift-press adds to
  the selection; the panel then shows the actions that make sense for the set (layers, duplicate,
  delete, group).
- Group moves as one: a drag on any member moves the whole group, and ungroup puts them back.

## Tests

Each of these is a spec in `tests/`, and each is worth its own green:

1. A rectangle placed on the free canvas survives a reload with its geometry and its colour.
2. Changing stroke and background from the panel changes the drawn element, and undo puts it back.
3. The panel appears on selection and disappears when nothing is selected.
4. Duplicate makes a second element offset by a small step; delete removes it and undo brings it
   back.
5. A frame holds its name after a reload and moves with the boxes inside it.
6. Resize by a corner changes the stored size; the change is one undo step.
7. Multi-select by marquee selects what it covers and nothing else.

## What is deliberately not here

Sloppiness, laser pointer, bucket fill, lasso, libraries, live collaboration, and any generated
diagram. The reasoning is in the gap map; the short version is that a career plan wants crisp,
owned objects rather than a sketchpad.
