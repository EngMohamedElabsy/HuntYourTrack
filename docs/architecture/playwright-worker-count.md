# Why the Playwright shards run one test at a time

`.github/workflows/ci.yml` runs each shard with `--workers=1`, and `npm run test:browser` runs the
same count so a green at a desk is a claim about the run the gate makes; the guard in
`tests/test-suite-wiring.test.js` fails if the two ever disagree. It was two until 25 December. This
page carries the measurements behind every count this job has tried, and the answer to the question
that gets asked every few weeks: more workers must be faster. They are not.

## One worker per shard, from 25 December

A shard runs ONE lite server process on port 4322, started once by `playwright.config.ts` and shared
by every browser in it, and one JSON state document per run. Two browsers pulling the 34,000-row
catalogue through that one server is concurrency these specs do not tolerate: their waits are fixed
300-700ms sleeps. Measured on 25 December at two workers, `roadmap-tidy-cases` case B and case C
each failed inside a combined run and each passed alone (2 passed, 22.5s and 28.0s), while case A
plus case B together passed 4 of 4.

What it costs: the shard map's own measured seconds per shard are 575.1, 815.7, 815.2, 815.2, 815.4
and 814.2. At two workers the job's wall was its slowest shard, 575 seconds; at one worker each
shard's wall is its own sum, so the browser job goes from about 9.6 minutes to about 13.6. The six
shards still run in parallel.

The durable fix is one lite instance per worker, which removes both the shared document and the
shared load. It is not done because the port is baked into 33 spec files (each carries
`?api=http://127.0.0.1:4322` in a URL) plus `LITE_ORIGIN` in `tests/support/sign-in.ts`, so per-worker
ports mean a worker-scoped fixture that starts a server per worker AND edits to those 33 files.
Serialise now, isolate later.

## The work costs more at four workers than at two

Every shard uploads its JSON report, which carries each test's measured duration. Summing those
over all fourteen shards gives the suite's work on one run:

| Workers | Run | Measured spec time |
| --- | --- | --- |
| 2 | [49785326821](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/runs/49785326821) | 1,680 seconds |
| 4 | [49776582998](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/runs/49776582998) | 2,433 seconds |

Same suite, same runner, same commit series. The same file costs a median 1.6x more at four
workers, and up to 2.6x:

| Spec | 2 workers | 4 workers |
| --- | --- | --- |
| `notification-unpin.spec.ts` | 26.3s | 67.8s |
| `search-count-agreement.spec.ts` | 9.3s | 24.3s |
| `provider-card.spec.ts` | 4.0s | 10.2s |
| `provider-page-kinds.spec.ts` | 4.1s | 10.5s |

A standard GitHub runner has four vCPUs, and a Playwright worker is a Chromium instance. Four of
them on four cores is contention, not parallelism: each unit of work costs about 45% more, which
pays back most of what the extra concurrency buys.

## The failure rate tracks it

| Workers | Runs observed | Red | Distinct specs that failed |
| --- | --- | --- | --- |
| 2 | 7 | 0 | - |
| 3 | 5 | 2 | `dock-matches-topbar.spec.ts` (twice), `header-account-avatar.spec.ts` |
| 4 | 6 | 3 | `search-facets.spec.ts`, `provider-card.spec.ts`, `dock-matches-topbar.spec.ts` |

The four-worker reds, with what each one said:

- [49777503898](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/runs/49777503898), shard 8:
  `search-facets.spec.ts:77`, `Test timeout of 30000ms exceeded`.
- [49779104763](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/runs/49779104763), shard 9:
  `provider-card.spec.ts:65`, `the card has a box to press`, `Received: null`.
- [49780410326](https://github.com/EngMohamedelabsy/HuntYourTrack/actions/runs/49780410326), shard 1:
  `dock-matches-topbar.spec.ts:195`, `page.goto: net::ERR_ABORTED at .../pages/employer.html`.

None of the three is a finding about the site. A test that runs out of clock, a box read while the
catalogue redraws, and a navigation aborted by the sign-in bounce in `frontend/js/guard.js` are all
what a starved machine looks like. The last one is worth knowing about separately: the guard verifies
the session with a ten-second timeout and calls `window.location.replace()` when it expires, so a
slow machine makes a page bounce that a person on a slow connection would also see.

## What this page does not explain

Red shards are a different class. On December 17 the two failures on `main` at two workers were deterministic - the same test, in the same shard, on two different commits:
`lite-on-path.spec.ts:62` ("saving a course is recorded on the account") reporting `Expected: 2,
Received: 0`, and `pin-one-save-control.spec.ts:152`. An empty saves list that was not empty before
is a defect in the save path, not contention, and raising or lowering the worker count will not
touch it.

## The floor, for whoever asks next

With the shard map as it stands the slowest shard is set by one spec file that cannot be divided
across machines: `card-surface.spec.ts`, 89 seconds of measured work, then `held-read-pages` at 86
and `dock-remove-and-restore` at 74. Add 19 seconds of setup and 4 for the gate and the run lands
near 2m20 whatever the shard count. Getting under two minutes needs a bigger runner or
`fullyParallel`, and `fullyParallel` was refused because of the order dependencies these specs have.
