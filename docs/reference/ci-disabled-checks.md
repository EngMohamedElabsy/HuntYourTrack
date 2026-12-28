# Checks that are off, and why

The rule: a check that is turned off and not fixed is not acceptable, so this file is the record of
every one that is off anywhere in `.github/workflows/`. It is kept short on purpose - an entry here
is a debt, and the entry says what it would take to pay it.

## Nothing was disabled on 2026-12-16

No job was removed, no step was turned off with `if: false`, no suite was skipped, and no gate was
moved during the branch sweep of 16 December. Verified against the workflows at `c105650f`:
`grep -rn "continue-on-error\|if: false" .github/workflows/*.yml` returns one line, below.

## The one entry, which predates today and is not a gate

`ci.yml:219` - the step "Advisory: how this runner renders the committed images" carries
`continue-on-error: true`.

- What it does: re-renders the committed diagrams on the runner and reports the byte size of what it
  drew, so a difference between the runner's renderer and the one that made the committed images is
  visible rather than mysterious.
- Why it may not fail the job: it is an advisory about the runner, not a check on the repository. The
  repository's own rule - that every committed diagram was drawn from its source - is enforced by
  the step before it, `render-diagrams.sh --check`, which does fail the job, and by
  `node scripts/ci/prepare-generated.js --check` in the asset-standards job.
- What it would take to remove the exception: pin the renderer's version in the image and compare
  bytes rather than sizes. That is a real piece of work and it is not needed for correctness, which
  is why it has stayed advisory.

## Checks that moved rather than went off

One check changed jobs on 2026-12-16 and is worth naming so nobody reads its absence as a removal:
the 404 inline check (`scripts/ci/inline-404-styles.js --check`) needs a browser to read back
computed styles, and the asset-standards job has none. `prepare-generated.js` now runs it where
playwright resolves and prints `ok 404 inlined styles current - no browser in this job;
page-verify.yml checks it with one` where it does not. It still runs on every merge, in
`page-verify.yml`, in a step named for it.
