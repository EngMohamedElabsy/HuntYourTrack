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
