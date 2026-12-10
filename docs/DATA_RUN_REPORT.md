# Data run report

Generated 2026-12-10T08:10:18.828Z by `npm run report`.

This page is written by the pipeline, not by hand. It says what the data is after the last
run: how many rows, what changed, what is empty, what repeats, what is dead, and which
source stopped answering. If a number here disagrees with the site, the site is wrong.

## 1. What changed

| Group | Rows now | Rows last report | Change |
| --- | --- | --- | --- |
| Courses | 10241 | 10241 | +0 |
| Internships and training | 309 | 309 | +0 |
| Jobs | 2500 | 2500 | +0 |
| Arabic localizations | 1757 | 1757 | +0 |

A group that grows without bound is a group nothing prunes. A group that shrinks is a
group something overwrote, because the merge only ever adds.

## 2. What is empty

Every field below is counted as present only when it holds something a person could read.
Zero and an empty list count as empty. The course catalogue carries a 300 character excerpt
of each description and the full text sits in `frontend/data/descriptions/`; empty here means
the record has neither.

### Courses (10241 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 10241 | 0 | 0% |
| provider | 10241 | 0 | 0% |
| platform | 8534 | 1707 | 16.7% |
| description | 6510 | 3731 | 36.4% |
| thumbnail | 8494 | 1747 | 17.1% |
| language | 8688 | 1553 | 15.2% |
| region | 8270 | 1971 | 19.2% |
| skills | 256 | 9985 | 97.5% |
| rating | 695 | 9546 | 93.2% |
| level | 3782 | 6459 | 63.1% |
| duration | 3282 | 6959 | 68% |
| certificate | 1950 | 8291 | 81% |
| isFree | 4543 | 5698 | 55.6% |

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

### Jobs (2500 rows)

| Field | Filled | Empty | Empty share |
| --- | --- | --- | --- |
| title | 2500 | 0 | 0% |
| company | 2500 | 0 | 0% |
| location | 2500 | 0 | 0% |
| country | 1698 | 802 | 32.1% |
| employment_type | 1510 | 990 | 39.6% |
| salary_range | 769 | 1731 | 69.2% |
| posted_date | 2500 | 0 | 0% |
| description | 2500 | 0 | 0% |
| skills | 2138 | 362 | 14.5% |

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
| Internships and training | 0 | 0 | 1 | 10 | 12 |
| Jobs | 0 | 0 | 0 | 184 | 424 |
| Arabic localizations | 0 | 0 | 0 | 13 | 13 |

- Courses: `ai x5`, `mathematics for computer science x5`, `formation continue x5`, `single variable calculus x4`, `community growth and land use planning x4`
- Internships and training: `2027 area manager intern amazon operations x4`, `software engineer intern 2027 x2`, `software engineer intern 2027 austin tx x2`, `social media intern x2`, `insurance graduate program x2`
- Jobs: `ai ml data contributor x76`, `adas data collection driver x19`, `adas test driver x16`, `client partner chatgpt ads by aleph x14`, `aircraft painter x13`
- Arabic localizations: `كورس أساليب وفنون القيادة الناجحة x2`, `كورس اكتشف قدراتك وإمكانياتك المرحلة 1 x2`, `كورس كيفية التحضير لمقابلات العمل المرحلة 4 x2`, `كورس كيف تصل إلى فرص العمل المرحلة 3 x2`, `كورس بناء علامتك الشخصية المرحلة 2 x2`

## 4. What the sources returned

No instrumented run has been recorded yet. Run `node scripts/ingestion/reverse-api-ingestion.js`
and `node scripts/ingestion/ats-jobs-ingestion.js` first; they write
`database/registry/ingestion-run.json`, which this section reads.

### Job boards

57 employer boards were called on 2026-12-10: 2479 postings returned, 2500 kept, 11417 dropped by the per-board cap, 0 dropped by a feed parser. The cap is a choice, not a failure, but it is why the page shows 2500 of 2479.

| Source | Boards | Boards failed | Returned | Kept |
| --- | --- | --- | --- | --- |
| greenhouse | 14 | 0 | 925 | 931 |
| lever | 12 | 0 | 657 | 654 |
| ashby | 13 | 0 | 323 | 336 |
| workable | 5 | 0 | 124 | 112 |
| smartrecruiters | 10 | 0 | 382 | 383 |
| recruitee | 2 | 0 | 18 | 18 |
| amazon | 1 | 0 | 50 | 66 |

No board failed, returned nothing, or dropped a row it fetched.

## 5. Dead links

Checked 200 of 14798 distinct URLs (slice starting at 520, 
next run continues at 720). The slice rotates, so the whole set is covered over
several runs rather than every run.

| Answer | URLs | Share |
| --- | --- | --- |
| alive | 200 | 100% |

### The links a person typed in

Every manual posting, opportunity, guided project and hand-written seed course was asked for
its status: 857 distinct URLs, 764 alive, 0 gone, 
0 behind a bot wall, 93 unknown.

None of them answered as gone.

## 6. The eight things that break

|  | Check | Detail |
| --- | --- | --- |
| PASS | Printed counts match the data files | counts.json agrees with all three files |
| PASS | Every source that was called returned something we could keep | 0 sources answered, 57 job boards answered |
| PASS | Hand-written source links still resolve | all 857 hand-written links answered (764 alive, 0 behind a bot wall, 93 unknown) |
| PASS | Coursera rows carry language and duration | 4178 Coursera rows, 0 with no language, 896 with no duration |
| WARN | Every track is one the current code can produce | 6182 rows carry 14 track(s) no current code path returns: data-science x323, web-development x170, software-engineering x255, health x894, engineering x445, networking x57, business x637, mobile-development x20 |
| PASS | The platform field names a platform | no provider names found in platform |
| PASS | Jobs carry the fields the card shows | 2500 rows: 362 with no skills, 1731 with no salary, 0 with no description |
| PASS | No record appears twice under two identities | internships: 0 repeated ids (0 extra rows), 10 repeated titles; jobs: 0 repeated URLs, 184 repeated titles |
| PASS | No source failed while the run reported success | no source errors recorded |

FAIL means the shipped data disagrees with itself or a source is gone. WARN means the data
is honest but thinner than the page suggests. PASS means the check found nothing today.

## 7. Notes

- The verification pass (`scripts/verify/records.js`) is a bounded sample and nothing schedules it: a run checks the first `--limit` records by id (default 50) and describes those records, not the catalogue. Its verdict is a title comparison against the page, so a record whose page answers 200 without that title reads as mismatch - a verdict about the check, not proof the row is wrong. Some course pages redirect (a Coursera /learn/ URL can land on /projects/), so the landed URL in the findings can differ from the URL the row carries while the title still matches.

---

Regenerate with `npm run report`. The snapshot this page diffs against lives at
`database/registry/run-report.json`, and the copy the admin console reads when no server is
running is `frontend/data/run-report.json`; the counters from the last ingestion run live at
`database/registry/ingestion-run.json`.
