# Reverse API engineering: the machine-readable surface of each source

An inventory of what each source offers as structured data, so a future reader knows where an API
exists before writing another page reader. One file per company, because the question "how do we
reach this company" is asked about a company.

The rule that makes the files readable: "no API found" means someone looked and did not find one,
"not verified" means nobody has looked. The two are never written as each other.

Nothing here is about whether we may use a source. It is about what the source offers and what it
takes to reach it.

| Company | Route | Verified | Runs |
| --- | --- | --- | --- |
| [Coursera](coursera.md) | public REST catalogue API | yes, in the pipeline | nightly, `reverse-api-ingestion.js` |
| [MIT OpenCourseWare](mit-opencourseware.md) | REST, keyless | yes, in the pipeline | nightly, `run-providers.js` |
| [OpenLearn](openlearn.md) | linked-data SPARQL, and a metadata dataset | yes, in the pipeline | nightly, `run-providers.js` |
| [Udemy](udemy.md) | Affiliate API v2.0 | documented, not run here | not collected |
| [FutureLearn](futurelearn.md) | Partners API | documented, not run here | not collected |
| [MaharaTech](maharatech.md) | Moodle web services | the platform offers it; this site not confirmed | not collected |
| [edX](edx.md) | Open edX catalogue API | not verified | not collected |
| [Edraak](edraak.md) | Open edX REST API | not verified | not collected |
| [Almentor](almentor.md) | none found | not verified | page read, in the nightly |
| [Rwaq](rwaq.md) | none found | not verified | page read, in the nightly |
| [Hsoub Academy](hsoub-academy.md) | none found | not verified | page read, in the nightly |

## The three that already do it, and what they are worth

The Coursera connector is the largest source in the catalogue and the pattern to copy: paginate the
catalogue, batch-fetch the fields the list does not carry, write through the same writer every other
source uses, and keep the rate limit and the per-record source url. Together the three connectors
back 7,529 rows, which is what `docs/project/decision-unsourced-rows.md` records as the rows "backed
by a collector".
