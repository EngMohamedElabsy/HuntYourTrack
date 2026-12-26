# Before you press merge

Read this, then merge. Each line is here because it went wrong at least once, and the cost was a red pipeline or a wrong page, not a style review.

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
