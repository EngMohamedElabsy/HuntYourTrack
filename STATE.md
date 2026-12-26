# State of the frontend lanes

Kept short and factual. Add a line when you learn something that costs time to
rediscover.

## Branches and heads

- `main` - the base the dock series was built from (985ed3a at the time).
- `dock/icon-column` - the dock branch. Its tip at the time of writing is
  43e5176 "Dock list: the pair is 6 and 12". It carries the dock series
  (0001-0008, 0010-0017) and the admin patch (0013).
- `dock-expand-list-fix` - the local series branch this lane works on. It has
  every patch, including the ones not yet on the dock branch.

## Fetching a commit from this remote

A bare SHA is **not** fetchable:

    git fetch --depth=1 origin 43e517653
    fatal: couldn't find remote ref 43e517653

A shallow fetch of the **branch name** works:

    git fetch --depth=1 origin dock/icon-column

A full-history fetch of that branch times out; `--depth=1` goes through.

## What is where, and the trap

`43e5176` (dock/icon-column) does **not** contain the employer work. At that
head, `frontend/pages/employer.html` still carries "No follower count right
now" and "Applicant tracking is not available here", and none of the employer
patch's strings. `frontend/pages/admin.html` there already has 0013.

Cherry-picking this lane's series onto 43e5176:

- employer home (six empty seats) - applies cleanly
- employer follower line removed - applies cleanly
- admin console (empty chart line) - conflicts, already present
- student home - conflicts, because that branch already has student work from
  another lane. Do not resolve it by taking either side; the student PR owns it.

## Measuring a page

- Serve `frontend/` on a port and seed a session with `_seed.html?to=...&email=...`
  (`_seed.html` is untracked; copy it into a worktree before rendering there, or
  every request 404s).
- Employer pages only render with `email=employer@huntyourtrack.local`; without
  it the guard shows "signed in, wrong page" and screenshots come back blank.
- Dark theme: the seed's `theme` parameter does not take. Set `data-theme="dark"`
  on `<html>` after load.
- The employer overview's blocks end at x=1383 at 1440 wide, and the heading
  starts at 153. If a crop disagrees, the crop is of a different head.

## Stacking: where the pass ended

**Eleven intents, not nine.** The nine came from a video he watched; the pass
landed on eleven because two surfaces could not be described as one of the nine
without lying about what they do:

- `--z-reading-bar` (2000): a scroll-progress indicator fixed to the window's top
  edge must be visible over the bar it sits on. It is not chrome - chrome is what
  the page puts at its edges, and this is a reading position drawn across them.
  Put into the chrome intent it disappears behind the top bar.
- `--z-boot` (2147483000): the loader that covers the app until the app is ready.
  The one place where the biggest number is the honest answer.

The other nine: behind, base, raise, chrome (nine stops), float (six), overlay
(four), dock (two), toast (two), nav, dock-toggle.

**A named layer beats a number.** If a surface cannot be named without saying
what it sits above, it has not been given an intent yet - but a name is still
better than a number typed into a file, because a name can be argued with.

**The test is the deliverable**: `tests/z-index-intents.test.js`. It fails on a
raw z-index in any stylesheet, on two tokens resolving to one value, and on the
debt list drifting in either direction. `node tests/z-index-intents.test.js`.

### The eight raw values left, and why each is still raw

- 1000 - `.landing-nav` (two files) and `.hyt-cv.hyt-cv-empty` (two). The CV empty
  state sitting at the top bar's layer is **either a mistake or a workaround for
  something else, and nobody has established which**. Start here.
- 1100 - `.theme-dropdown-menu` twice (landing.css, style.css) and
  `.user-menu-dropdown`: a landing menu declared twice.
- 1200, 1250, 1300, 1301 - the dropdown cluster: account menu, search dropdown,
  notification dropdown, notification layer, notification panel. Each declared in
  two or three files.
- 9300 - `.hyt-mobile-search-btn`, above every toast, modal and menu, with
  nothing in the file saying why. A product question, not a stacking one.
- 2147483000 - two left: `.hyt-menu-backdrop` (an overlay by intent) and
  `.hyt-nav-pending-line` (the "make it biggest" pattern).

### The four duplicate blocks: layout decisions, not cleanups

Each of these is one surface declared in several stylesheets where the blocks
differ in more than the file they live in. Merging them chooses one layout for
every page, so none of them should be done quietly.

1. **The workspace top bar** - `.hyt-ws-topbar` in `topbar.css` and
   `workspace-dock.css`. Same selector, same specificity, both top-level, but
   they differ in `top` (0 against 0.5rem), `width` (100% against auto) and
   max-width. The later file already wins for every property, not only the layer.
   The file's own comment says it is a copy and that the follow-up is to delete
   the workspace-dock block once both page families are on this bar.
2. **The phone drawer** - `.mobile-drawer` in four stylesheets (style, admin,
   landing, screens).
3. **The landing menus** - `.theme-dropdown-menu` in two, plus
   `.user-menu-dropdown`.
4. **The dropdown cluster** - account menu, search dropdown, notification
   dropdown, notification layer, notification panel: five surfaces at four values
   one apart, each declared in two or three files.

The dock itself was the fifth and is fixed: it had three declarations and now has
one, because the guard against a later stylesheet is the token and the test.
