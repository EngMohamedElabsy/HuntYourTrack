# Coursera

**Route:** public REST catalogue API, paginated. This is the connector the rest of the catalogue
should copy.

**Endpoint:** `https://api.coursera.org/api/courses.v1?start=<n>&limit=<n>&includes=partnerIds&fields=name,slug,description,photoUrl,workload,certificates,domainTypes,partnerIds,primaryLanguages`
for the list, then a by-id batch fetch at `?ids=<ids>&fields=domainTypes,workload,primaryLanguages,certificates`
for the fields the list does not carry. A single course can also be asked for by slug:
`?q=slug&slug=<slug>`, which is how a row missing from the paginated list is confirmed to exist.

**What it returns that we need:** name, slug, description, photo, workload, certificates, domain
types, partner ids, primary languages, and by slug the course's own name. The page still has to be
read for the level, the rating and the skills, which the API does not state.

**Access it needs:** none. Keyless.

**Verified:** yes - `scripts/ingestion/reverse-api-ingestion.js`, run nightly at
`daily-catalog-sync.yml` step "Run Multi-Provider Ingestion Pipeline".

**What a new connector should copy from it:** the page size and delay rather than a burst, the batch
detail fetch, and the per-record source url so a row can always be traced to the page a reader opens.
