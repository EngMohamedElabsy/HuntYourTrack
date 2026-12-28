# Kubernetes manifests

Nothing in this folder has been applied to a cluster. There is no cluster and no
`kubectl` in the environment where this package was built, so these files are
written against the code as it is and checked mechanically (YAML parse, every
referenced name/port/env key resolving to something the repository defines), not
by running them. Treat them as a starting point that needs one pass on a real
cluster before you rely on it.

## What runs

| File | What it creates |
| --- | --- |
| `00-namespace.yaml` | the `huntyourtrack` namespace |
| `01-configmap.yaml` | `hyt-config`: the non-secret environment the code reads |
| `02-secrets.yaml` | `hyt-secrets`: a template with placeholder values only |
| `03-mysql.yaml` | `mysql:8.0.36` Deployment, PVC, Service `hyt-mysql-service:3306` |
| `04-mongodb.yaml` | `mongo:7.0.14` Deployment, PVC, Service `hyt-mongodb-service:27017` |
| `05-backend.yaml` | the app Deployment (2 replicas) and Service `hyt-app-service:3000` |
| `06-frontend.yaml` | optional Ingress; no separate frontend Deployment |
| `07-ingestion-cronjob.yaml` | daily ingestion pass, `scripts/ingestion/reverse-api-ingestion.js` |
| `08-migrate-job.yaml` | migrations and the seed, run once before the app |

The site and the API are one process on one port. The image built from
`Dockerfile` at the repository root serves `frontend/` as static files and mounts the API under
`/api/v1`; `backend/server.js` does both. That is why there is no frontend
Deployment any more, and why `06-frontend.yaml` only holds an Ingress.

## Apply order

Create the Secret first (the command is in the header of `02-secrets.yaml`), then:

```sh
kubectl apply -f deploy/k8s/00-namespace.yaml
kubectl apply -f deploy/k8s/01-configmap.yaml
kubectl apply -f deploy/k8s/03-mysql.yaml
kubectl apply -f deploy/k8s/04-mongodb.yaml
kubectl -n huntyourtrack wait --for=condition=available deploy/hyt-mysql deploy/hyt-mongodb --timeout=600s
kubectl apply -f deploy/k8s/08-migrate-job.yaml
kubectl -n huntyourtrack wait --for=condition=complete job/hyt-migrate-seed --timeout=600s
kubectl apply -f deploy/k8s/05-backend.yaml
kubectl -n huntyourtrack wait --for=condition=available deploy/hyt-app --timeout=600s
kubectl apply -f deploy/k8s/06-frontend.yaml    # only if the cluster has an ingress controller
kubectl apply -f deploy/k8s/07-ingestion-cronjob.yaml
```

The migration Job goes before the app on purpose: the app runs with
`HYT_SKIP_MIGRATE=1` and `HYT_SEED_ON_BOOT=skip`, so it never touches the schema
and two replicas cannot race each other over it.

Reach the site without an Ingress:

```sh
kubectl -n huntyourtrack port-forward svc/hyt-app-service 3000:3000
# then http://localhost:3000/
```

Check it the same way the package checks itself:

```sh
kubectl -n huntyourtrack exec deploy/hyt-app -- npm run self-test
```

## Probes

- readiness: `GET /api/v1/health` on the app port. That route answers 200 only
  when MySQL and MongoDB both report connected, 503 otherwise, so a pod is taken
  out of the Service while a database is down.
- liveness: `GET /` (the static site). It proves the process is serving without
  restarting the pod every time a database blips.
- startup: `GET /` with a 2-minute budget, because the entrypoint waits for both
  databases before it starts the server.

## Optional environment

These are read by the code but are not in the ConfigMap, because each one has a
working default or only matters in a mode the cluster does not run. Add them to
`01-configmap.yaml` if you need to change the default.

| Key | Default | What it does |
| --- | --- | --- |
| `GEMINI_API_KEY` | unset | turns on the optional AI summary in `POST /api/v1/cv/analyze`. Without it the CV analysis still runs and returns the ATS score and matches. |
| `MODE_PROBE_MS` | 4000 | how long startup waits when it has to decide between full and lite mode |
| `WAIT_TIMEOUT_MS` | 60000 | how long `scripts/docker/wait-for.js` waits for a database |
| `MONGO_DB` | falls back to `MONGO_DB_NAME` | older alias, provided for compatibility |
| `DATA_DIR` | `frontend/data` | where the lite layer reads its JSON |
| `LITE_STATE_FILE`, `LITE_DEMO_PASSWORD`, `LITE_ADMIN_EMAIL`, `LITE_ADMIN_PASSWORD` | `.data/lite-state.json` and the demo defaults | lite mode only; the cluster runs `DATABASE_MODE=full` |
| `GLOBAL_SKILLS_PATH` | the repository's own folder | where the skills markdown is read from |
| `SYNC_API_BASE`, `SYNC_PAGES`, `SYNC_MAX_NEW`, `SYNC_TIMEOUT_MS` | Coursera API, 12 pages, 300 new rows, 120s | ingestion tuning; the CronJob sets `--max-pages` from `INGEST_MAX_PAGES` instead |
| `CORS_ORIGIN` | unset, so `ALLOWED_ORIGINS` is used | a single-origin shortcut |
| `ALLOWED_ORIGINS` | blank, so only the host the request arrived on is allowed | name the ingress origin only for a site hosted elsewhere |

## What it does not cover

- **It has never been run.** No cluster, no `kubectl`. What was checked is listed
  below, and it is all static.
- **The image has to exist.** `huntyourtrack/app:2.0.0` is the tag this package
  expects from `./Dockerfile`; nothing here builds or pushes it. Point the tag
  at a registry your cluster can pull from.
- **No TLS, no DNS.** The Ingress assumes ingress-nginx and the hostname
  `huntyourtrack.local`. Certificates, DNS and the ingress controller itself are
  yours to add.
- **One replica each for MySQL and MongoDB**, with a `ReadWriteOnce` PVC and a
  `Recreate` strategy. That is enough for a project demo and not a highly
  available database. Nothing in the app would need to change to move either to a
  StatefulSet or a managed service.
- **Secrets are a template.** `02-secrets.yaml` ships placeholder strings. The
  real Secret must be created with `kubectl create secret generic`, as its header
  says, before anything that references it will work.
- **The ingestion job's file writes do not survive the pod.** That script writes
  JSON into `database/mongodb/`, `frontend/data/` and `frontend/assets/logos/`; in
  the cluster those are `emptyDir` mounts, so the durable output of a run is the
  MongoDB upsert. Mount a `ReadWriteMany` volume at the same paths if you want the
  files kept.
- **No backup, no resource tuning beyond starting values, no PodDisruptionBudget,
  no network policies.**

## What was checked without a cluster

- every file parses as YAML;
- every `configMapKeyRef` key exists in `01-configmap.yaml`, and every
  `secretKeyRef` key exists in `02-secrets.yaml`;
- every Service name referenced by a workload or an Ingress exists as a Service
  in this folder, and every named container port resolves to a declared port;
- the image tag is the same in the app, the job and the cron job;
- every environment variable the code reads through `process.env` in `backend/`
  and `scripts/` is either supplied by the ConfigMap/Secret or has a documented
  default in the code.
