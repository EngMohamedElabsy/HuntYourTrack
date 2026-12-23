# Data run report

Generated 2026-12-21T20:51:44.550Z by `npm run report`.

This page is written by the pipeline, not by hand. It says what the data is after the last
run: how many rows, what changed, what is empty, what repeats, what is dead, and which
source stopped answering. If a number here disagrees with the site, the site is wrong.

## 1. What changed

| Group | Rows now | Rows last report | Change |
| --- | --- | --- | --- |
| Courses | 34454 | 10121 | +24333 |
| Internships and training | 318 | 318 | +0 |
| Jobs | 2467 | 2480 | -13 |
| Arabic localizations | 1757 | 1757 | +0 |

A group that grows without bound is a group nothing prunes. A group that shrinks is a
group something overwrote, because the merge only ever adds.

## 2. What is empty

Every field below is counted as present only when it holds something a person could read.
Zero and an empty list count as empty. The course catalogue carries a 300 character excerpt
of each description and the full text sits in `frontend/data/descriptions/`; empty here means
the record has neither.

### Courses (34454 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 34454 | 0 | 0% |
| provider | 34454 | 0 | 0% |
| platform | 32750 | 1704 | 4.9% |
| description | 31603 | 2851 | 8.3% |
| thumbnail | 32543 | 1911 | 5.5% |
| language | 33082 | 1372 | 4% |
| region | 32222 | 2232 | 6.5% |
| skills | 10420 | 24034 | 69.8% |
| rating | 1037 | 33417 | 97% |
| level | 4059 | 30395 | 88.2% |
| duration | 15315 | 19139 | 55.5% |
| certificate | 85 | 34369 | 99.8% |
| isFree | 3379 | 31075 | 90.2% |

### Internships and training (318 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 318 | 0 | 0% |
| orgName | 318 | 0 | 0% |
| desc | 280 | 38 | 11.9% |
| imageUrl | 51 | 267 | 84% |
| location | 295 | 23 | 7.2% |
| deadline | 0 | 318 | 100% |
| skills | 99 | 219 | 68.9% |
| region | 54 | 264 | 83% |
| language | 268 | 50 | 15.7% |
| type | 318 | 0 | 0% |

### Jobs (2467 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 2467 | 0 | 0% |
| company | 2467 | 0 | 0% |
| location | 2467 | 0 | 0% |
| country | 1685 | 782 | 31.7% |
| employment_type | 1492 | 975 | 39.5% |
| salary_range | 589 | 1878 | 76.1% |
| posted_date | 2467 | 0 | 0% |
| description | 2467 | 0 | 0% |
| skills | 2108 | 359 | 14.6% |

### Arabic localizations (1757 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 1757 | 0 | 0% |
| provider | 1757 | 0 | 0% |
| platform | 1757 | 0 | 0% |
| thumbnail | 1454 | 303 | 17.2% |
| source | 1757 | 0 | 0% |

### Descriptions blanked on purpose

13 row(s) carry no description because the text that was there named no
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
| Diplomado - Postgrados | Universidad Mayor | Temukan SLOT QRIS sebagai link slot viral & RTP live gacor hari ini rekomendasi  |
| Building the New Sustainable Luxury | Glion Institute of Higher Education | Sit amet labore laboris consequat occaecat culpa do. Sit amet labore laboris con |
| Fundamentals of photography | University of Southeastern Philippines | Lorem ipsum dolor sit amet, consectetur adipiscing elit. Phasellus sagittis semp |

## 3. What repeats

| Group | Repeated ids | Extra rows from ids | Repeated URLs | Repeated titles | Extra rows from titles |
| --- | --- | --- | --- | --- | --- |
| Courses | 0 | 0 | 2035 | 2466 | 2850 |
| Internships and training | 0 | 0 | 0 | 12 | 14 |
| Jobs | 0 | 0 | 0 | 191 | 464 |
| Arabic localizations | 0 | 0 | 0 | 13 | 13 |

- Courses: `google cloud x53`, `ai x46`, `google workspace x20`, `google cloud ai x9`, `c x8`
- Internships and training: `2027 area manager intern amazon operations x4`, `software engineer intern 2027 x2`, `software engineer intern 2027 austin tx x2`, `data analyst intern x2`, `social media intern x2`
- Jobs: `ai ml data contributor x76`, `adas data collection driver x19`, `adas test driver x16`, `aircraft painter x15`, `client solutions manager chatgpt ads by aleph x11`
- Arabic localizations: `كورس أساليب وفنون القيادة الناجحة x2`, `كورس اكتشف قدراتك وإمكانياتك المرحلة 1 x2`, `كورس كيفية التحضير لمقابلات العمل المرحلة 4 x2`, `كورس كيف تصل إلى فرص العمل المرحلة 3 x2`, `كورس بناء علامتك الشخصية المرحلة 2 x2`

## 4. What the sources returned

Last instrumented run: 2026-12-15T17:56:17.227Z to 2026-12-15T17:57:25.081Z.

| Source | Requests | Returned | Kept | Dropped | Why (top reasons) | Not reached | Error |
| --- | --- | --- | --- | --- | --- | --- | --- |
| seed-internships | 18 | 12 | 11 | 7 | HTTP 404 4, the image is on assets.mlh.io, which is neither mlh.com nor a CDN recorded for it 1, HTTP 418 1, HTTP 403 1 | 0 | - |
| arbeitnow | 3 | 911 | 11 | 889 | title and tags are not an internship 859, title is not an internship 18, apply page HTTP 403 12 | 11 | - |
| greenhouse-internships | 7 | 1267 | 4 | 1245 | title is not an internship 1237, company cap of two reached 7, title already collected 1 | 18 | answered with something that is not JSON |
| canonical-open-courses | 14 | 11 | 9 | 5 | the page publishes no og:image 2, HTTP 418 1, HTTP 404 1, HTTP 403 1 | 0 | - |
| coursera | 20 | 2000 | 1954 | 46 | non-Latin title or description 28, recorded 404 by the course link check 18 | 0 | - |
| logos | 43 | 0 | 0 | 1 | tiny or generic image 1 | 0 | - |

"Not reached" is what the run never looked at because it hit its own cap. That is a
choice, not a failure, but it is the number to read before trusting a total.

### Job boards

57 employer boards were called on 2026-12-16: 11950 postings returned, 2480 kept, 1831 dropped by the per-board cap, 0 dropped by a feed parser. The cap is a choice, not a failure, but it is why the page shows 2480 of 11950.

| Source | Boards | Boards failed | Returned | Kept |
| --- | --- | --- | --- | --- |
| greenhouse | 14 | 0 | 5587 | 926 |
| lever | 12 | 0 | 4425 | 650 |
| ashby | 13 | 0 | 951 | 350 |
| workable | 5 | 0 | 205 | 106 |
| smartrecruiters | 10 | 0 | 665 | 369 |
| recruitee | 2 | 0 | 17 | 18 |
| amazon | 1 | 0 | 100 | 61 |

No board failed, returned nothing, or dropped a row it fetched.

## 5. Dead links

No links were checked in this run.
### The links a person typed in

Every manual posting, opportunity, guided project and hand-written seed course was asked for
its status: 865 distinct URLs, 751 alive, 6 gone, 
21 behind a bot wall, 87 unknown.

| Group | Title | URL | Answer |
| --- | --- | --- | --- |
| Opportunity | IP & Licensing - Intern | https://jobs.ashbyhq.com/mistral.ai/e3fef906-5874-4ff0-b9a6-faa053e2c961 | HTTP 404 |
| Opportunity | Internship - HR People Ops EMEA | https://jobs.ashbyhq.com/mistral.ai/7bad9d50-add8-46a8-b462-dca6990f64a9 | HTTP 404 |
| Opportunity | Graduate Program Founder's Office (m/w/d) | https://www.arbeitnow.com/jobs/companies/heizmuller-gmbh/graduate-program-founders-office-berlin-242027 | HTTP 410 |
| Opportunity | Working Student Data & AI (m/f/d) | https://www.arbeitnow.com/jobs/companies/betterdoc/working-student-data-ai-koln-331087 | HTTP 410 |
| Opportunity | Founder’s Associate Intern Go-to-Market | North America | https://www.arbeitnow.com/jobs/companies/carbmee/founders-associate-intern-go-to-market-north-america-munich-363605 | HTTP 410 |
| Opportunity | R&D Working Student (m/f/d) | https://www.arbeitnow.com/jobs/companies/muraytech/rd-working-student-hamburg-417768 | HTTP 410 |


## 6. The eight things that break

|  | Check | Detail |
| --- | --- | --- |
| PASS | Printed counts match the data files | counts.json agrees with all three files |
| PASS | Every source that was called returned something we could keep | 6 sources answered, 57 job boards answered |
| WARN | Hand-written source links still resolve | 6 of 865 answered as gone: IP & Licensing - Intern (https://jobs.ashbyhq.com/mistral.ai/e3fef906-5874-4ff0-b9a6-faa053e2c961) HTTP 404; Internship - HR People Ops EMEA (https://jobs.ashbyhq.com/mistral.ai/7bad9d50-add8-46a8-b462-dca6990f64a9) HTTP 404; Graduate Program Founder's Office (m/w/d) (https://www.arbeitnow.com/jobs/companies/heizmuller-gmbh/graduate-program-founders-office-berlin-242027) HTTP 410; Working Student Data & AI (m/f/d) (https://www.arbeitnow.com/jobs/companies/betterdoc/working-student-data-ai-koln-331087) HTTP 410; Founder’s Associate Intern Go-to-Market | North America (https://www.arbeitnow.com/jobs/companies/carbmee/founders-associate-intern-go-to-market-north-america-munich-363605) HTTP 410; R&D Working Student (m/f/d) (https://www.arbeitnow.com/jobs/companies/muraytech/rd-working-student-hamburg-417768) HTTP 410 |
| PASS | Coursera rows carry language and duration | 28548 Coursera rows, 5 with no language, 13439 with no duration |
| WARN | Every track is one the current code can produce | 344 rows carry 3 track(s) no current code path returns: mobile-development x20, design x306, agriculture x18 |
| WARN | The platform field names a platform | 1 rows carry a provider name in the platform field |
| PASS | Jobs carry the fields the card shows | 2480 rows: 359 with no skills, 1888 with no salary, 0 with no description |
| PASS | No record appears twice under two identities | internships: 0 repeated ids (0 extra rows), 12 repeated titles; jobs: 0 repeated URLs, 191 repeated titles |
| PASS | Postings the employers have taken down are out of the catalogue | 26 posting(s) removed and kept in closed-postings.json, checked 2026-12-15: ashby alan 1, ashby cohere 2, ashby dandy 2, ashby nebuly 1, greenhouse andurilindustries 1, greenhouse figma 2, greenhouse thirdbridge 1, greenhouse veeamsoftware 1, greenhouse vtex 1, greenhouse wppmedia 9, lever contentsquare 1, smartrecruiters aecom2 2, smartrecruiters bsinternational 1, smartrecruiters deltaelectronics 1; 1 repointed |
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
