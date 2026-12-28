# 7. Deployment and CI

Four ways to run the same code. One of them is the deployment; the others exist so the thing can be
demonstrated and tested.

| Shape | What runs | Where it is defined |
| --- | --- | --- |
| One deploy | one container: the app serves the site and `/api/v1` on one origin, against MySQL and MongoDB | `Dockerfile`, `docker-compose.yml` |
| Static files | `frontend/` alone, no API: the catalogue works, the account surfaces say they are read-only | `.github/workflows/deploy.yml` |
| Kubernetes | the same stack as manifests | `deploy/k8s/`, never applied to a cluster; `deploy/k8s/README.md` says so and gives the apply order |
| A plain machine | `npm start` (auto), `npm run start:full`, `npm run start:lite` | `package.json` |

## The container stack

Three services on one bridge network:

| Service | Image | Host port | Notes |
| --- | --- | --- | --- |
| `app` | built from `Dockerfile`, Node 20 | 3000 | waits for both health checks, runs `scripts/docker-entrypoint.sh` (wait, migrate, seed on first boot), then serves the site and the API |
| `mysql` | `mysql:8.0.36` | 3306 to 3306 (`MYSQL_PORT_PUBLISHED`) | volume `mysql-data` |
| `mongodb` | `mongo:7.0.14` | 27017 to 27017 (`MONGO_PORT_PUBLISHED`) | volume `mongo-data` |

`Dockerfile` is the only image file in the repository. `.github/workflows/stack-smoke.yml` runs the same
`docker compose` command on GitHub's runners and fails unless health reports both databases connected and
the seeded counts answer.

## The mode switch

`DATABASE_MODE` decides what the process serves.

- `full`: MySQL and MongoDB. It fails loudly if either is missing.
- `lite`: the shipped dataset, no database. This is the local demo, not a deployment.
- `auto`: the start-up probe. It serves `full` when MySQL answers and the dataset when it does not.
  Production refuses that fallback rather than write to a file inside a container.

The API paths and the response bodies are identical in both layers.

## The variables that matter for a real deployment

Every name is read by `backend/config/env.js`. `docs/DEPLOYMENT.md` has the full table; these are the ones
that change behaviour rather than wiring.

| Variable | Why it matters |
| --- | --- |
| `PUBLIC_ORIGIN` | the only thing a password-reset link is built from. It used to fall back to the request's `Host` header, which the caller writes. Unset means no reset mail is sent, and the app says so at boot. |
| `TRUST_PROXY` | off by default. On, the `X-Forwarded-Host` and `X-Forwarded-For` headers are believed, which is right behind a proxy and wrong when the port is reachable directly. |
| `ALLOWED_ORIGINS` | blank allows the host the request arrived on and nothing else, which is what the single-image stack needs. |
| `TOKEN_SECRET`, `TOKEN_TTL_SECONDS`, `BCRYPT_ROUNDS` | token signing and session lifetime; the session row in MySQL is what actually authenticates. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | required by the container stack, no default. `scripts/admin/ensure-admin.js` creates that account on first boot only when the database holds no admin, so a restart or a re-seed never rewrites an account somebody is using. |
| `DEMO_PASSWORD` | the two seeded demo accounts. Unset in a deployment, the seed generates one and prints it once. |
| `GEMINI_API_KEY` | optional, used only by `POST /api/v1/cv/generate`. |

## The seven workflows

| Workflow | Trigger | What it does |
| --- | --- | --- |
| `ci.yml` | push | the main pipeline, 11 jobs: changes, code-standards, security-audit, browser-smoke-tests, browser-gate, node-tests, data-path, migration-manifest, full-mode-boot, team-metrics, quality-gate-signoff |
| `deploy.yml` | push | stamps asset versions, verifies the data counts, uploads the Pages artifact, deploys the static site |
| `daily-catalog-sync.yml` | `workflow_dispatch` only (the cron is commented out, see section 4) | the collector, the export, the guards, and the commit |
| `page-verify.yml` | push | every page in a real browser |
| `stack-smoke.yml` | push | `docker compose` end to end, health and seeded counts |
| `team-metrics.yml` | push | the team metrics document |
| `sprint-monitor.yml` | `cron 0 8 * * *` | the sprint deadline monitor |

For an intermittent Node test timeout, see [the CI stall notes](node-ci-stall.md). For why the
Playwright shards run two tests at a time, and what more workers actually cost, see
[the worker-count measurement](playwright-worker-count.md).

## The third thing that stops a hand-made branch: a cancelled pipeline

`.github/workflows/ci.yml` gives every ref its own concurrency group. Until 28 December 2026 every
pull request and lane branch shared one group, `ci`, so pushing a second branch cancelled the first
branch's run: a pull request could never finish while another was open, and a cancelled run looks
like a red to anyone reading the checks while telling them nothing. If a pipeline comes back
cancelled rather than failed, that is why, and it is fixed at the source rather than worked around.

## The guard that makes the next merge linked

`scripts/ci/pr-closes-an-issue-guard.js`, run in `ci.yml` on every pull request, refuses a body that
names no issue to close. The body carries one line:

```
Closes #<issue>
```

GitHub closes that issue on merge, so the issue's card moves to Done by itself and nobody has to
sweep the board afterwards. The measurement that produced the rule: on 28 December 2026, 852 of 983
closed issues had a pull request behind them (87%), but only 770 of 1,874 merges were linked to an
issue (41%), so 1,104 merges closed nothing the board could trace.

**One door, and it is printed.** A change that genuinely closes no issue - a data rebuild, a
dependency bump, a revert - carries `Closes: none - <reason>`, and the guard lets it through while
printing the reason in the check log, so the review sees which door was taken. An exemption with no
reason is refused.

**Do not backfill the history by number.** 528 of the unlinked pull requests carry a US number in
their title, and 443 of those numbers point at a different issue than the one the pull request
actually closed. Matching them mechanically would write wrong links into 443 places, and a wrong
link is worse than a missing one: a missing link is visibly untraced, while a wrong link is a lie the
board repeats. The old merges stay unlinked unless a person reads them.

## Diagram

`deployment.pdf`: the static host, the Actions runner, the compose host, the unapplied
Kubernetes manifests, and a plain machine, with the paths between them.
