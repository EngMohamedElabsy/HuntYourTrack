# Tooling survey: what we take and what we skip

A survey run on 8 December 2026, comparing the open-source tooling for pulling provider catalogues at
scale. It separates two jobs that are easy to confuse: **capture** (finding the JSON endpoint behind a
provider's JavaScript app, a development-time job) and **running** (fetching, validating, deduping and
publishing thousands of sources every night). This repository does the second one in Node.js; the
capture tools are recorded here because they are how a new connector gets written.

| Tool | Licence | What we take | What we skip |
| --- | --- | --- | --- |
| [Airbyte](https://github.com/airbytehq/airbyte) | MIT | The connector contract: every connector answers **spec**, **discover**, **read** and carries **state** for incremental syncs. A new provider should be a file, not a change to the pipeline. | Running Airbyte itself. It is built for APIs and databases into warehouses and does nothing for HTML. |
| [dlt](https://github.com/dlt-hub/dlt) | Apache-2.0 | Incremental state per source, so a nightly run fetches what changed instead of re-reading the first pages every night. | Its warehouse destinations; we publish static JSON. |
| [Pydantic](https://github.com/pydantic/pydantic) | MIT | One model per source family plus one normalising model, and the rule that a record failing validation is counted and dropped, never published. We implement the same rule in `scripts/ci/verify-data-counts.js`. | Nothing. It is the cheapest correctness available. |
| [Crawlee for Python](https://github.com/apify/crawlee-python) | Apache-2.0 | The request queue, session pool, per-domain concurrency limits, and the rule that a site falls back from HTTP to a browser only when it has to. | It is a library, not a job: no scheduler, no storage. |
| [curl_cffi](https://github.com/lexiforest/curl_cffi) | MIT | The cheap unlock for endpoints that answer 403 to a plain client and fine to a Chrome-shaped one. | It is not a browser; anything needing JS still needs Playwright. |
| [Playwright HAR record and replay](https://playwright.dev/docs/mock) | Apache-2.0 | `recordHar` / `routeFromHAR` as the capture format and as a per-provider fixture, so a broken connector fails a test instead of shipping bad data. | Replay is for tests, not production ingestion. |
| [reverse-api-engineer](https://github.com/kalil0321/reverse-api-engineer) | MIT | A connector factory for providers with no documented endpoint: one run produces a working client and the shape of the JSON. | Its model dependency. It needs a paid model per run and would re-derive the same client every night, so it is a development-time tool only. |
| [curlconverter](https://github.com/curlconverter/curlconverter) | MIT | The right generator for the majority of providers where "copy as cURL" already holds the whole request. Deterministic, no model. | It converts a request, not a workflow; it will not find the pagination loop. |
| [Crawl4AI](https://github.com/unclecode/crawl4ai) | Apache-2.0 | The last resort for a provider with no usable JSON: turn a catalogue page into records with selectors. | Its LLM extraction path, for anything run nightly at scale. |
| [Apify Actors](https://docs.apify.com/platform/actors) | platform docs | The operational model: one small program per source, JSON in, records out, scheduled, with a per-source run history. | The hosted platform and marketplace. |
| [Prefect](https://github.com/PrefectHQ/prefect) | Apache-2.0 | Only if the cron is outgrown. A queue with per-host concurrency, a retry budget and a state file covers this workload. | Adopting an orchestrator before the connectors are worth orchestrating. |
| [strelov1/freehire](https://github.com/strelov1/freehire) | MIT | The source-adapter layout, a stable dedupe key, and one schema for every source. | Its LLM layer and apply automation. |
| [Riley-Dorrington/job-board-aggregator](https://github.com/Riley-Dorrington/job-board-aggregator) | MIT | The whole pipeline shape: static site, nightly GitHub Actions, per-source concurrency, prune after a fixed window. | Its company discovery through Common Crawl; our providers are already known. |
| [M-Romdhani/veloxi-engine](https://github.com/M-Romdhani/veloxi-engine) | Apache-2.0 | The verification stage and the daemon that pings live links and retires dead or expired rows. Our `stale` flags are the first half of that. | Its FastAPI service; we publish static files. |
| [speedyapply/JobSpy](https://github.com/speedyapply/JobSpy) | MIT | The per-site adapter shape and the normalised column set. | Running LinkedIn and Indeed scrapers in a public product. |

## What the survey changes here, and what it does not

- **HTTP first.** The pipeline uses plain HTTP (`https` and `http` modules in Node) for every source. No
  browser runs in the nightly path, and none should: 3,000 JSON fetches at concurrency 20 finish in
  under two minutes, while the same 3,000 through a headless browser take close to an hour.
- **Capture is a development-time step.** When a provider's catalogue sits behind a JS app, the endpoint
  is found once with Playwright or curlconverter, and the result is committed as a connector.
- **No model in the nightly path.** The survey is explicit about this and so is the code: `cv/match.js`
  is a deterministic keyword match, and the ingestion mints no value it did not read.
- **No orchestrator yet.** The schedule is the cron in `.github/workflows/daily-catalog-sync.yml`, plus
  the optional `k8s/07-ingestion-cronjob.yaml` and the script's own `--daemon` interval. That is
  deliberate: adding an orchestrator before the connectors are worth orchestrating is how these projects
  stall.
- **What is still missing**, and named as a gap in
  [README.md](README.md#known-gaps): a persisted per-source cursor (the `state` verb of the Airbyte
  contract) and a formal `spec`/`discover` declaration per connector.
