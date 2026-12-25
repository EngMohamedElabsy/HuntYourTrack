# OpenLearn (The Open University)

**Route:** linked-data catalogue queried with SPARQL, plus a second dataset view for metadata only.

**Endpoint:** `https://data.open.ac.uk/sparql` (POST), context `http://data.open.ac.uk/context/openlearn2`.

**What it returns that we need:** title, description, subject, level, duration, image, and the link
to the course page.

**Access it needs:** none. Public endpoint, no key.

**Verified:** yes - `scripts/ingestion/providers/openlearn.js` and `openlearn-dataset.js`, driven by
`run-providers.js` in the nightly.
