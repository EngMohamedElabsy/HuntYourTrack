# Data run report

Generated 2026-12-15T15:16:00.812Z by `npm run report`.

This page is written by the pipeline, not by hand. It says what the data is after the last
run: how many rows, what changed, what is empty, what repeats, what is dead, and which
source stopped answering. If a number here disagrees with the site, the site is wrong.

## 1. What changed

| Group | Rows now | Rows last report | Change |
| --- | --- | --- | --- |
| Courses | 10276 | 10270 | +6 |
| Internships and training | 316 | 332 | -16 |
| Jobs | 2500 | 2500 | +0 |
| Arabic localizations | 1757 | 1757 | +0 |

A group that grows without bound is a group nothing prunes. A group that shrinks is a
group something overwrote, because the merge only ever adds.

## 2. What is empty

Every field below is counted as present only when it holds something a person could read.
Zero and an empty list count as empty. The course catalogue carries a 300 character excerpt
of each description and the full text sits in `frontend/data/descriptions/`; empty here means
the record has neither.

### Courses (10276 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 10276 | 0 | 0% |
| provider | 10276 | 0 | 0% |
| platform | 8572 | 1704 | 16.6% |
| description | 7434 | 2842 | 27.7% |
| thumbnail | 8365 | 1911 | 18.6% |
| language | 8752 | 1524 | 14.8% |
| region | 9232 | 1044 | 10.2% |
| skills | 822 | 9454 | 92% |
| rating | 695 | 9581 | 93.2% |
| level | 3928 | 6348 | 61.8% |
| duration | 2605 | 7671 | 74.6% |
| certificate | 85 | 10191 | 99.2% |
| isFree | 3534 | 6742 | 65.6% |

### Internships and training (316 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 316 | 0 | 0% |
| orgName | 316 | 0 | 0% |
| desc | 278 | 38 | 12% |
| imageUrl | 48 | 268 | 84.8% |
| location | 293 | 23 | 7.3% |
| deadline | 18 | 298 | 94.3% |
| skills | 96 | 220 | 69.6% |
| region | 54 | 262 | 82.9% |
| language | 269 | 47 | 14.9% |
| type | 316 | 0 | 0% |

### Jobs (2500 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 2500 | 0 | 0% |
| company | 2500 | 0 | 0% |
| location | 2500 | 0 | 0% |
| country | 1699 | 801 | 32% |
| employment_type | 1503 | 997 | 39.9% |
| salary_range | 604 | 1896 | 75.8% |
| posted_date | 2500 | 0 | 0% |
| description | 2500 | 0 | 0% |
| skills | 2140 | 360 | 14.4% |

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
| Courses | 0 | 0 | 6 | 287 | 335 |
| Internships and training | 0 | 0 | 0 | 12 | 14 |
| Jobs | 0 | 0 | 0 | 196 | 463 |
| Arabic localizations | 0 | 0 | 0 | 13 | 13 |

- Courses: `ai x5`, `mathematics for computer science x5`, `single variable calculus x4`, `differential equations x4`, `community growth and land use planning x4`
- Internships and training: `2027 area manager intern amazon operations x4`, `software engineer intern 2027 x2`, `software engineer intern 2027 austin tx x2`, `data analyst intern x2`, `social media intern x2`
- Jobs: `ai ml data contributor x76`, `adas data collection driver x19`, `adas test driver x16`, `aircraft painter x15`, `client solutions manager chatgpt ads by aleph x11`
- Arabic localizations: `كورس أساليب وفنون القيادة الناجحة x2`, `كورس اكتشف قدراتك وإمكانياتك المرحلة 1 x2`, `كورس كيفية التحضير لمقابلات العمل المرحلة 4 x2`, `كورس كيف تصل إلى فرص العمل المرحلة 3 x2`, `كورس بناء علامتك الشخصية المرحلة 2 x2`

## 4. What the sources returned

Last instrumented run: 2026-12-15T15:04:18.408Z to 2026-12-15T15:05:23.660Z.

| Source | Requests | Returned | Kept | Dropped | Why (top reasons) | Not reached | Error |
| --- | --- | --- | --- | --- | --- | --- | --- |
| seed-internships | 18 | 12 | 12 | 6 | HTTP 404 3, HTTP 403 2, HTTP 418 1 | 0 | - |
| arbeitnow | 3 | 909 | 9 | 891 | title and tags are not an internship 865, title is not an internship 17, apply page HTTP 403 9 | 9 | - |
| greenhouse-internships | 7 | 1264 | 4 | 1242 | title is not an internship 1234, company cap of two reached 7, title already collected 1 | 18 | answered with something that is not JSON |
| canonical-open-courses | 14 | 12 | 9 | 5 | no non-stock og:image 3, HTTP 418 1, HTTP 404 1 | 0 | - |
| coursera | 20 | 2000 | 1954 | 46 | non-Latin title or description 28, recorded 404 by the course link check 18 | 0 | - |
| logos | 43 | 0 | 0 | 1 | tiny or generic image 1 | 0 | - |

"Not reached" is what the run never looked at because it hit its own cap. That is a
choice, not a failure, but it is the number to read before trusting a total.

### Job boards

57 employer boards were called on 2026-12-15: 2436 postings returned, 2500 kept, 10828 dropped by the per-board cap, 0 dropped by a feed parser. The cap is a choice, not a failure, but it is why the page shows 2500 of 2436.

| Source | Boards | Boards failed | Returned | Kept |
| --- | --- | --- | --- | --- |
| greenhouse | 14 | 0 | 942 | 940 |
| lever | 12 | 1 | 604 | 655 |
| ashby | 13 | 0 | 347 | 354 |
| workable | 5 | 0 | 108 | 105 |
| smartrecruiters | 10 | 0 | 356 | 367 |
| recruitee | 2 | 0 | 17 | 18 |
| amazon | 1 | 0 | 62 | 61 |

| Board | Source | Returned | Kept | Dropped | Capped | Outcome |
| --- | --- | --- | --- | --- | --- | --- |
| Ajax | lever | 0 | 54 | 0 | 0 | failed: timeout |

## 5. Dead links

Checked 200 of 14841 distinct URLs (slice starting at 1920, 
next run continues at 2120). The slice rotates, so the whole set is covered over
several runs rather than every run.

| Answer | URLs | Share |
| --- | --- | --- |
| alive | 200 | 100% |

### The links a person typed in

Every manual posting, opportunity, guided project and hand-written seed course was asked for
its status: 865 distinct URLs, 752 alive, 1 gone, 
27 behind a bot wall, 85 unknown.

| Group | Title | URL | Answer |
| --- | --- | --- | --- |
| Opportunity | Graduate Program Founder's Office (m/w/d) | https://www.arbeitnow.com/jobs/companies/heizmuller-gmbh/graduate-program-founders-office-berlin-242027 | HTTP 410 |


## 6. The eight things that break

|  | Check | Detail |
| --- | --- | --- |
| PASS | Printed counts match the data files | counts.json agrees with all three files |
| FAIL | Every source that was called returned something we could keep | Ajax (lever): failed: timeout |
| WARN | Hand-written source links still resolve | 1 of 865 answered as gone: Graduate Program Founder's Office (m/w/d) (https://www.arbeitnow.com/jobs/companies/heizmuller-gmbh/graduate-program-founders-office-berlin-242027) HTTP 410 |
| PASS | Coursera rows carry language and duration | 4215 Coursera rows, 2 with no language, 1816 with no duration |
| WARN | Every track is one the current code can produce | 344 rows carry 3 track(s) no current code path returns: mobile-development x20, design x306, agriculture x18 |
| WARN | The platform field names a platform | 1 rows carry a provider name in the platform field |
| PASS | Jobs carry the fields the card shows | 2500 rows: 360 with no skills, 1896 with no salary, 0 with no description |
| PASS | No record appears twice under two identities | internships: 0 repeated ids (0 extra rows), 12 repeated titles; jobs: 0 repeated URLs, 196 repeated titles |
| PASS | Postings the employers have taken down are out of the catalogue | 25 posting(s) removed and kept in closed-postings.json, checked 2026-12-15: ashby alan 1, ashby cohere 2, ashby dandy 2, ashby nebuly 1, greenhouse andurilindustries 1, greenhouse figma 2, greenhouse thirdbridge 1, greenhouse veeamsoftware 1, greenhouse vtex 1, greenhouse wppmedia 8, lever contentsquare 1, smartrecruiters aecom2 2, smartrecruiters bsinternational 1, smartrecruiters deltaelectronics 1; 1 repointed |
| WARN | No source failed while the run reported success | greenhouse-internships: answered with something that is not JSON |

FAIL means the shipped data disagrees with itself or a source is gone. WARN means the data
is honest but thinner than the page suggests. PASS means the check found nothing today.

## 7. Notes

- The verification pass (`scripts/verify/records.js`) is a bounded sample and nothing schedules it: a run checks the first `--limit` records by id (default 50) and describes those records, not the catalogue. Its verdict is a title comparison against the page, so a record whose page answers 200 without that title reads as mismatch - a verdict about the check, not proof the row is wrong. Some course pages redirect (a Coursera /learn/ URL can land on /projects/), so the landed URL in the findings can differ from the URL the row carries while the title still matches.

---

Regenerate with `npm run report`. The snapshot this page diffs against lives at
`database/registry/run-report.json`, and the copy the admin console reads when no server is
running is `frontend/data/run-report.json`; the counters from the last ingestion run live at
`database/registry/ingestion-run.json`.
