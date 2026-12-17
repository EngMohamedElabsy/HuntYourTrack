# Why the Playwright shards run two tests at a time

`.github/workflows/ci.yml` runs each shard with `--workers=2`. That is Playwright's default on
this runner, and it is also the answer to a question that gets asked again every few weeks:
more workers must be faster. They are not. This page is the measurement.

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

Red shards at two workers are a different class. On December 17 the two failures on `main` at two
workers were deterministic - the same test, in the same shard, on two different commits:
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
