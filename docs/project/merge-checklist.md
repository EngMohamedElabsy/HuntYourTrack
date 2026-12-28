# Before you press merge

Read this, then merge. Each line is here because it went wrong at least once, and the cost was a red pipeline or a wrong page, not a style review.

- **A re-run cannot prove a fix that landed after it was created.** Re-running a pull_request run
  tests the merge commit that run was created with, not today's main. The branch has to move - merge
  main in, or push a commit - before its smoke can say anything about a fix on main. On 26 December
  a dock re-run reproduced a red that had already been fixed, with the pre-fix merge commit
  underneath it.
- **A red can belong to the runner.** A Playwright spec run through `node --test` fails with the
  runner's error, not the patch's, and it reads like a real failure. Run specs with Playwright and
  node tests with node.
- **A checkout carries unstaged changes with it.** Branching off with work still unstaged leaves that
  work in the new branch, so one PR becomes three and the commit stat is the only place it shows.
  Check the stat against the files you meant to touch before you push.
- **The merge button is not the door to main.** `scripts/ci/push-main.sh` is, and it lands a branch
  fast-forwarded with the noreply identity. A squash or merge commit made on github.com is authored
  with the account's own address and committed by `GitHub <noreply@github.com>`, and the commit
  identity guard rejects it after the fact - `AUTHOR_IDENTITY_REJECTED` on 4af3f6b82, 26 December
  2026, which stands on main because rewriting main is worse. When a branch lands that way, the PR
  is closed unmerged: comment on it with the sha that carries its work and one line saying it
  landed by fast-forward, so the PR still says where its change went.

- **A change that moves the data runs `npm run data:settle` before the merge.** One command, one
  order: the derived rebuild, the jobs meta, the run report and the README paragraph. It settles
  files derived from data that already exists, so on a tree whose data has not moved it changes
  nothing; run it twice and the second run must be a no-op. Eight files went stale in one change
  on 22 December 2026 because each builder was called in exactly one place and a PR is not that
  place.

- **A migration needs the ERD redrawn in the same commit.** `python3 docs/architecture/tools/make-erd.py`, then PlantUML for `erd.png` and `erd.svg`. Stage 1 renders the sources and fails when the committed images are not what they render. Three misses in one night: `skill_index`, the `jobs.location` width, and `jobs.description_shard` in 021, which was fixed after the fact in 25cbf3f.
- **A data row change goes in every place it lives:** the seed's input under `database/registry/` (and `database/mongodb/` for `opportunities.json`, which lives in both), and the shipped file under `frontend/data/`. The same value everywhere, or step 6 has something to disagree with.
- **A patch that touches the card renderer runs the specs that cover it, and eyeballing the page is not one of them.** The opportunities label rule and the description clip are the two that have bitten; run the specs for whichever of them the patch can reach.
- **A patch that adds a field to a job runs the full export proof on a pristine database.** `npm run migrate && npm run seed && npm run data:check` on an empty database, not on the developer's own.
