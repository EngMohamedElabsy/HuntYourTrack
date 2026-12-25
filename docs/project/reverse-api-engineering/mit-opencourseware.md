# MIT OpenCourseWare

**Route:** REST, keyless JSON, 100 records a page, 2,996 courses at the last read.

**Endpoint:** `https://api.learn.mit.edu/api/v1/courses/`

**What it returns that we need:** title, description, topics, course numbers, department, level,
image and the link to the course page.

**Access it needs:** none. Keyless.

**Verified:** yes - `scripts/ingestion/providers/mit-learn.js`, driven by
`scripts/ingestion/run-providers.js` in the nightly ("Fetch provider catalogues"). A page-check pass,
`scripts/verify/mit-verified-pages.js`, refreshes the status of each row's own page and falls back to
the feed url where a page has gone.
