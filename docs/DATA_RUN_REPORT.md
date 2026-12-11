# Data run report

Generated 2026-12-11T00:42:47.849Z by `npm run report`.

This page is written by the pipeline, not by hand. It says what the data is after the last
run: how many rows, what changed, what is empty, what repeats, what is dead, and which
source stopped answering. If a number here disagrees with the site, the site is wrong.

## 1. What changed

| Group | Rows now | Rows last report | Change |
| --- | --- | --- | --- |
| Courses | 10270 | 10270 | +0 |
| Internships and training | 332 | 331 | +1 |
| Jobs | 2500 | 2500 | +0 |
| Arabic localizations | 1757 | 1757 | +0 |

A group that grows without bound is a group nothing prunes. A group that shrinks is a
group something overwrote, because the merge only ever adds.

## 2. What is empty

Every field below is counted as present only when it holds something a person could read.
Zero and an empty list count as empty. The course catalogue carries a 300 character excerpt
of each description and the full text sits in `frontend/data/descriptions/`; empty here means
the record has neither.

### Courses (10270 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 10270 | 0 | 0% |
| provider | 10270 | 0 | 0% |
| platform | 8564 | 1706 | 16.6% |
| description | 6539 | 3731 | 36.3% |
| thumbnail | 8358 | 1912 | 18.6% |
| language | 6763 | 3507 | 34.1% |
| region | 9185 | 1085 | 10.6% |
| skills | 817 | 9453 | 92% |
| rating | 695 | 9575 | 93.2% |
| level | 3782 | 6488 | 63.2% |
| duration | 1357 | 8913 | 86.8% |
| certificate | 25 | 10245 | 99.8% |
| isFree | 2618 | 7652 | 74.5% |

### Internships and training (332 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 332 | 0 | 0% |
| orgName | 332 | 0 | 0% |
| desc | 289 | 43 | 13% |
| imageUrl | 157 | 175 | 52.7% |
| location | 309 | 23 | 6.9% |
| deadline | 19 | 313 | 94.3% |
| skills | 93 | 239 | 72% |
| region | 54 | 278 | 83.7% |
| language | 293 | 39 | 11.7% |
| type | 332 | 0 | 0% |

### Jobs (2500 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 2500 | 0 | 0% |
| company | 2500 | 0 | 0% |
| location | 2500 | 0 | 0% |
| country | 1688 | 812 | 32.5% |
| employment_type | 1499 | 1001 | 40% |
| salary_range | 747 | 1753 | 70.1% |
| posted_date | 2500 | 0 | 0% |
| description | 2500 | 0 | 0% |
| skills | 2161 | 339 | 13.6% |

### Arabic localizations (1757 rows)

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
| Courses | 0 | 0 | 6 | 290 | 341 |
| Internships and training | 0 | 0 | 1 | 12 | 14 |
| Jobs | 0 | 0 | 0 | 183 | 485 |
| Arabic localizations | 0 | 0 | 0 | 13 | 13 |

- Courses: `ai x5`, `mathematics for computer science x5`, `formation continue x5`, `single variable calculus x4`, `community growth and land use planning x4`
- Internships and training: `2027 area manager intern amazon operations x4`, `software engineer intern 2027 x2`, `software engineer intern 2027 austin tx x2`, `data analyst intern x2`, `social media intern x2`
- Jobs: `ai ml data contributor x76`, `traffic engineers and designers x26`, `drainage engineers and designers x23`, `adas data collection driver x19`, `adas test driver x16`
- Arabic localizations: `كورس أساليب وفنون القيادة الناجحة x2`, `كورس اكتشف قدراتك وإمكانياتك المرحلة 1 x2`, `كورس كيفية التحضير لمقابلات العمل المرحلة 4 x2`, `كورس كيف تصل إلى فرص العمل المرحلة 3 x2`, `كورس بناء علامتك الشخصية المرحلة 2 x2`

## 4. What the sources returned

Last instrumented run: 2026-12-11T00:38:16.805Z to 2026-12-11T00:39:33.374Z.

| Source | Requests | Returned | Kept | Dropped | Why (top reasons) | Not reached | Error |
| --- | --- | --- | --- | --- | --- | --- | --- |
| seed-internships | 18 | 13 | 13 | 5 | HTTP 404 4, HTTP 418 1 | 0 | - |
| muse | 2 | 0 | 0 | 0 | - | 0 | HTTP 404 |
| arbeitnow | 3 | 919 | 19 | 881 | title and tags are not an internship 856, title is not an internship 22, apply page HTTP 403 2, company cap of two reached 1 | 19 | - |
| greenhouse-internships | 7 | 1265 | 4 | 1241 | title is not an internship 1233, company cap of two reached 7, title already collected 1 | 20 | answered with something that is not JSON |
| canonical-open-courses | 14 | 12 | 9 | 5 | no non-stock og:image 3, HTTP 418 1, HTTP 404 1 | 0 | - |
| coursera | 20 | 2000 | 1954 | 46 | non-Latin title or description 28, recorded 404 by the course link check 18 | 0 | - |
| logos | 43 | 0 | 0 | 1 | tiny or generic image 1 | 0 | - |

"Not reached" is what the run never looked at because it hit its own cap. That is a
choice, not a failure, but it is the number to read before trusting a total.

### Job boards

57 employer boards were called on 2026-12-11: 2499 postings returned, 2500 kept, 11433 dropped by the per-board cap, 0 dropped by a feed parser. The cap is a choice, not a failure, but it is why the page shows 2500 of 2499.

| Source | Boards | Boards failed | Returned | Kept |
| --- | --- | --- | --- | --- |
| greenhouse | 14 | 0 | 940 | 942 |
| lever | 12 | 0 | 657 | 659 |
| ashby | 13 | 0 | 349 | 350 |
| workable | 5 | 0 | 109 | 108 |
| smartrecruiters | 10 | 0 | 363 | 361 |
| recruitee | 2 | 0 | 18 | 18 |
| amazon | 1 | 0 | 63 | 62 |

No board failed, returned nothing, or dropped a row it fetched.

## 5. Dead links

Checked 200 of 14850 distinct URLs (slice starting at 1120, 
next run continues at 1320). The slice rotates, so the whole set is covered over
several runs rather than every run.

| Answer | URLs | Share |
| --- | --- | --- |
| alive | 200 | 100% |

### The links a person typed in

Every manual posting, opportunity, guided project and hand-written seed course was asked for
its status: 880 distinct URLs, 789 alive, 1 gone, 
1 behind a bot wall, 89 unknown.

| Group | Title | URL | Answer |
| --- | --- | --- | --- |
| Opportunity | Summer 2027 Internship - Software Engineering Intern | https://jobs.ashbyhq.com/dandy/d43558e9-8e51-4980-b00d-39275063f099 | HTTP 404 |


## 6. The eight things that break

|  | Check | Detail |
| --- | --- | --- |
| PASS | Printed counts match the data files | counts.json agrees with all three files |
| FAIL | Every source that was called returned something we could keep | muse: HTTP 404 |
| WARN | Hand-written source links still resolve | 1 of 880 answered as gone: Summer 2027 Internship - Software Engineering Intern (https://jobs.ashbyhq.com/dandy/d43558e9-8e51-4980-b00d-39275063f099) HTTP 404 |
| WARN | Coursera rows carry language and duration | 4207 Coursera rows, 1954 with no language, 2850 with no duration |
| WARN | Every track is one the current code can produce | 350 rows carry 3 track(s) no current code path returns: mobile-development x20, design x312, agriculture x18 |
| WARN | The platform field names a platform | 1 rows carry a provider name in the platform field |
| PASS | Jobs carry the fields the card shows | 2500 rows: 339 with no skills, 1753 with no salary, 0 with no description |
| PASS | No record appears twice under two identities | internships: 0 repeated ids (0 extra rows), 12 repeated titles; jobs: 0 repeated URLs, 183 repeated titles |
| WARN | No source failed while the run reported success | muse: HTTP 404; greenhouse-internships: answered with something that is not JSON |

FAIL means the shipped data disagrees with itself or a source is gone. WARN means the data
is honest but thinner than the page suggests. PASS means the check found nothing today.

## 7. Notes

- The verification pass (`scripts/verify/records.js`) is a bounded sample and nothing schedules it: a run checks the first `--limit` records by id (default 50) and describes those records, not the catalogue. Its verdict is a title comparison against the page, so a record whose page answers 200 without that title reads as mismatch - a verdict about the check, not proof the row is wrong. Some course pages redirect (a Coursera /learn/ URL can land on /projects/), so the landed URL in the findings can differ from the URL the row carries while the title still matches.

---

Regenerate with `npm run report`. The snapshot this page diffs against lives at
`database/registry/run-report.json`, and the copy the admin console reads when no server is
running is `frontend/data/run-report.json`; the counters from the last ingestion run live at
`database/registry/ingestion-run.json`.
