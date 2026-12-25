# Reverse API engineering: the machine-readable surface of each source

An inventory of what each source offers as structured data, so a future reader knows where an API
exists before writing another page reader. It is a technical document: what the surface is, what it
returns that this catalogue needs, what access it takes to reach it, and whether that has been
checked by running it or only by reading about it.

A row that says "no API found" means someone looked and did not find one. A row that says
"unverified" means nobody has looked. The two are not the same and are never written as each other.

## The three connectors this repository already runs

These are measured: each one runs in the pipeline today and the row count beside it is what it
contributes to the catalogue.

| Provider | API surface | Endpoint | What it returns that we need | Access it takes | Status |
| --- | --- | --- | --- | --- | --- |
| Coursera | Public REST catalogue API, paginated | `https://api.coursera.org/api/courses.v1?start=<n>&limit=<n>&includes=partnerIds&fields=name,slug,description,photoUrl,workload,certificates,domainTypes,partnerIds,primaryLanguages`; by-id batch fetch at `?ids=<ids>&fields=domainTypes,workload,primaryLanguages,certificates` | name, slug, description, photo, workload, certificates, domain types, partner ids, primary languages | none: keyless | Verified - `scripts/ingestion/reverse-api-ingestion.js`, the largest source in the catalogue |
| MIT OpenCourseWare | REST, keyless JSON, 100 records a page, 2,996 courses | `https://api.learn.mit.edu/api/v1/courses/` | title, description, topics, course numbers, department, level, image, link | none: keyless | Verified - `scripts/ingestion/providers/mit-learn.js` |
| OpenLearn (The Open University) | Linked-data catalogue queried with SPARQL, and a second dataset view for metadata | `https://data.open.ac.uk/sparql` (POST), context `http://data.open.ac.uk/context/openlearn2` | title, description, subject, level, duration, image, link | none: public endpoint | Verified - `scripts/ingestion/providers/openlearn.js` and `openlearn-dataset.js` |

Together these three back 7,529 catalogue rows, which is what `docs/project/decision-unsourced-rows.md`
records as the rows "backed by a collector". Everything else in the catalogue is either a page read
or a row added by hand.

## Checked on 25 December 2026, by reading the published documentation

| Provider | API surface | Endpoint | What it returns that we need | Access it takes | Status |
| --- | --- | --- | --- | --- | --- |
| Udemy | Affiliate API v2.0 | `https://www.udemy.com/developers/affiliate/`, course list at `/developers/affiliate/methods/get-courses-list/` | title, headline, description, image, price, language, instructors, url | an affiliate account and its client credentials | Verified as documented at those two pages; not run from here |
| FutureLearn | Partners API | `https://github.com/futurelearn/partners-api-samples` | course title, summary, dates, image, url | a partner agreement; `business.futurelearn.com` is the entry point | Verified as documented in that repository; not run from here |
| MaharaTech | Moodle web services (the site runs Moodle) | the site's own `/webservice/rest/server.php`, functions such as `core_course_get_courses` | course full name, summary, image, category, url | the site has to enable web services and issue a token | Verified that Moodle offers the surface (`docs.moodle.org`, "Using web services"); this site's own service is not confirmed open |

## Not verified

These have not been checked. That is a statement about this document, not about the providers.

| Provider | What is known | What is not |
| --- | --- | --- |
| edX | edX is a Django/Open edX platform and has had course-catalogue APIs | whether a public catalogue endpoint still answers, and under what fields |
| Edraak | runs Open edX, which ships a REST API when a site enables it | whether `edraak.org` has that API enabled and reachable |
| Almentor | a commercial platform with a JSON-backed site | whether any of it is exposed as a documented API |
| Rwaq | an Arabic MOOC platform | whether it publishes any structured surface |
| Hsoub Academy | courses are store items on a hosted academy | whether any listing endpoint exists |

## What a new connector should copy

The Coursera connector is the pattern: paginate the catalogue, then batch-fetch the fields the list
does not carry, and write through the same writer every other source uses. The two things it gets
right that are easy to lose are the rate limit (a page size and a delay rather than a burst) and the
per-record source url, so a row can always be traced back to the page a reader would open.
