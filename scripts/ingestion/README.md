# HuntYourTrack Reverse API Engineering & Ingestion Pipeline

## Overview
This subsystem implements an automated, deterministic (non-AI) data crawler and ingestion engine. It maps public course and opportunity catalogs from international learning platforms (Coursera, edX, Class Central) and corporate portals into the HuntYourTrack hybrid database layer.

## Architecture
- **Discovery Layer (`reverse-api-ingestion.js`):** Interacts with public endpoints using reverse-engineered API parameters.
- **Normalization Layer:** Transforms raw JSON payloads into HuntYourTrack schema (disciplines, tracks, skills, syllabi, certificate types).
- **TTL / Expiration Worker:** Automatically scans and purges past internship deadlines.
- **Kubernetes Orchestration:** Packaged as both a standalone Docker service (`docker-compose.yml`) and a scheduled Kubernetes CronJob (`k8s/07-ingestion-cronjob.yaml`).

## CLI Usage
```bash
# Run one-off sync
node scripts/ingestion/reverse-api-ingestion.js

# Run persistent daemon (runs every 12 hours)
node scripts/ingestion/reverse-api-ingestion.js --daemon
```
