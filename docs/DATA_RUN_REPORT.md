# Data run report

Generated 2026-12-08T17:33:09.532Z by `npm run report`.

This page is written by the pipeline, not by hand. It says what the data is after the last
run: how many rows, what changed, what is empty, what repeats, what is dead, and which
source stopped answering. If a number here disagrees with the site, the site is wrong.

## 1. What changed

| Group | Rows now | Rows last report | Change |
| --- | --- | --- | --- |
| Courses | 9353 | 8789 | +564 |
| Internships and training | 309 | 309 | +0 |
| Jobs | 512 | 512 | +0 |
| Arabic localisations | 1757 | 1757 | +0 |

A group that grows without bound is a group nothing prunes. A group that shrinks is a
group something overwrote, because the merge only ever adds.

## 2. What is empty

Every field below is counted as present only when it holds something a person could read.
Zero and an empty list count as empty. The course catalogue carries a 300 character excerpt
of each description and the full text sits in `frontend/data/descriptions/`; empty here means
the record has neither.

### Courses (9353 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 9353 | 0 | 0% |
| provider | 9353 | 0 | 0% |
| platform | 9353 | 0 | 0% |
| description | 6538 | 2815 | 30.1% |
| thumbnail | 7890 | 1463 | 15.6% |
| language | 8736 | 617 | 6.6% |
| region | 7363 | 1990 | 21.3% |
| skills | 258 | 9095 | 97.2% |
| rating | 705 | 8648 | 92.5% |
| level | 3796 | 5557 | 59.4% |
| duration | 2037 | 7316 | 78.2% |
| certificate | 1970 | 7383 | 78.9% |
| isFree | 4563 | 4790 | 51.2% |

### Internships and training (309 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 309 | 0 | 0% |
| orgName | 309 | 0 | 0% |
| desc | 263 | 46 | 14.9% |
| imageUrl | 134 | 175 | 56.6% |
| location | 286 | 23 | 7.4% |
| deadline | 22 | 287 | 92.9% |
| skills | 70 | 239 | 77.3% |
| region | 59 | 250 | 80.9% |
| language | 309 | 0 | 0% |
| type | 309 | 0 | 0% |

### Jobs (512 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 512 | 0 | 0% |
| company | 512 | 0 | 0% |
| location | 512 | 0 | 0% |
| country | 296 | 216 | 42.2% |
| employment_type | 285 | 227 | 44.3% |
| salary_range | 0 | 512 | 100% |
| posted_date | 512 | 0 | 0% |
| description | 409 | 103 | 20.1% |
| skills | 61 | 451 | 88.1% |

### Arabic localisations (1757 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 1757 | 0 | 0% |
| provider | 1757 | 0 | 0% |
| platform | 1757 | 0 | 0% |
| thumbnail | 1454 | 303 | 17.2% |
| source | 1757 | 0 | 0% |

### Descriptions blanked on purpose

10 row(s) carry no description because the text that was there named no
course. The row is kept, and so is the text, in `database/registry/blanked-descriptions.json`.

| Course | Provider | Text that was there |
| --- | --- | --- |
| Entrepreneurship 101 - Getting To Market 1 | RWTH Aachen University | MOOC about entrepreneurship, individual focus on fields in entrepreneurship |
| Entrepreneurship 101 - Getting To Market 2 | RWTH Aachen University | MOOC about entrepreneurship, individual focus on fields in entrepreneurship |
| Entrepreneurship 101 - Start-up CFO 1 | RWTH Aachen University | MOOC about entrepreneurship, individual focus on fields in entrepreneurship |
| Entrepreneurship 101 - Start-up CFO 2 | RWTH Aachen University | MOOC about entrepreneurship, individual focus on fields in entrepreneurship |
| Entrepreneurship 101 - Thinking & Acting like an Entrepreneur 1 | RWTH Aachen University | MOOC about entrepreneurship, individual focus on fields in entrepreneurship |
| Entrepreneurship 101 - Thinking & Acting like an Entrepreneur 2 | RWTH Aachen University | MOOC about entrepreneurship, individual focus on fields in entrepreneurship |
| Entrepreneurship 101 - Thinking & Acting like an Entrepreneur 3 | RWTH Aachen University | MOOC about entrepreneurship, individual focus on fields in entrepreneurship |
| Entrepreneurship 101 - Thinking & Acting like an Entrepreneur 4 | RWTH Aachen University | MOOC about entrepreneurship, individual focus on fields in entrepreneurship |
| Entrepreneurship 101 - Venture Capital 1 | RWTH Aachen University | MOOC about entrepreneurship, individual focus on fields in entrepreneurship |
| Entrepreneurship 101 - Venture Capital 2 | RWTH Aachen University | MOOC about entrepreneurship, individual focus on fields in entrepreneurship |

## 3. What repeats

| Group | Repeated ids | Extra rows from ids | Repeated URLs | Repeated titles | Extra rows from titles |
| --- | --- | --- | --- | --- | --- |
| Courses | 0 | 0 | 6 | 257 | 307 |
| Internships and training | 11 | 14 | 0 | 10 | 12 |
| Jobs | 0 | 0 | 0 | 18 | 23 |
| Arabic localisations | 0 | 0 | 0 | 13 | 13 |

- Courses: `ai x5`, `mathematics for computer science x5`, `formation continue x5`, `single variable calculus x4`, `community growth and land use planning x4`
- Internships and training: `2027 area manager intern amazon operations x4`, `software engineer intern 2027 x2`, `software engineer intern 2027 austin tx x2`, `social media intern x2`, `insurance graduate program x2`
- Jobs: `cost control engineer x3`, `senior data scientist x3`, `structural engineer x3`, `senior planning engineer x3`, `ai voice recording contributor arabic gulf x3`
- Arabic localisations: `كورس أساليب وفنون القيادة الناجحة x2`, `كورس اكتشف قدراتك وإمكانياتك المرحلة 1 x2`, `كورس كيفية التحضير لمقابلات العمل المرحلة 4 x2`, `كورس كيف تصل إلى فرص العمل المرحلة 3 x2`, `كورس بناء علامتك الشخصية المرحلة 2 x2`

## 4. What the sources returned

No instrumented run has been recorded yet. Run `node scripts/ingestion/reverse-api-ingestion.js`
and `node scripts/ingestion/ats-jobs-ingestion.js` first; they write
`database/registry/ingestion-run.json`, which this section reads.


## 5. Dead links

Checked 200 of 11923 distinct URLs (slice starting at 120, 
next run continues at 320). The slice rotates, so the whole set is covered over
several runs rather than every run.

| Answer | URLs | Share |
| --- | --- | --- |
| alive | 200 | 100% |

## 6. The eight things that break

|  | Check | Detail |
| --- | --- | --- |
| PASS | Printed counts match the data files | counts.json agrees with all three files |
| WARN | Every source that was called returned something we could keep | no instrumented run recorded yet (run the ingestion scripts, then this report) |
| WARN | Hand-written source links still resolve | 2608 hand-written URLs in the catalogue; the dead-link section below says which answered |
| WARN | Coursera rows carry language and duration | 4224 Coursera rows, 0 with no language, 2187 with no duration |
| WARN | Every track is one the current code can produce | 6213 rows carry 14 track(s) no current code path returns: data-science x327, web-development x176, software-engineering x255, health x900, engineering x446, networking x57, business x641, mobile-development x20 |
| WARN | The platform field names a platform | 1740 rows carry a provider name in the platform field |
| WARN | Jobs carry the fields the card shows | 512 rows: 451 with no skills, 512 with no salary, 103 with no description |
| WARN | No record appears twice under two identities | internships: 11 repeated ids (14 extra rows), 10 repeated titles; jobs: 0 repeated URLs, 18 repeated titles |
| PASS | No source failed while the run reported success | no source errors recorded |

FAIL means the shipped data disagrees with itself or a source is gone. WARN means the data
is honest but thinner than the page suggests. PASS means the check found nothing today.

---

Regenerate with `npm run report`. The snapshot this page diffs against lives at
`database/registry/run-report.json`; the counters from the last ingestion run live at
`database/registry/ingestion-run.json`.
