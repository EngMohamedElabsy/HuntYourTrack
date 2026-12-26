# The two data paths, end to end

The product does two things: it puts a course on a student's plan, and it puts a course in front
of a student because of who they are. Everything else is scaffolding around those two. This is
each of them, hop by hop, with the place the shape of the data changes named at every step.

---

## Path A: a course from the catalogue to a student's roadmap

### A1. The row is written

A course arrives in `courses` (`database/mysql/provider/`) from a provider connector
(`provider_connectors`, `provider_connector_runs`, `connector_sources`), from a hand-added row, or
from the Arabic catalogue (`arabic_courses`). Its skills are separate rows in `course_skills`; its
attributes in `course_attributes`. Moderation state rides on the same row: `visibility` and
`stale`.

The row is a flat, snake_case record: `external_id`, `id`, `title`, `provider_name`, `platform`,
`track`, `faculty`, `duration`, `level`, `is_free`, `certificate`, `rating`, `reviews_count`,
`language`, `region`, `start_date`, `end_date`, `enrolled_count`, `thumbnail_url`,
`enrollment_url`, `description`, `verified_at`.

### A2. Two exits from the database

**The API.** `GET /api/v1/courses` (`catalog.api.routes.js`) filters on
`visibility = 'visible' AND stale = 0 AND provider active`, then pages (limit 1 to 200, 20 by
default; `?all=1` returns everything, and only this route and `/providers` accept it).
`shapes.js:28` turns each row into the card the front end expects, joining `course_skills` into a
`skills` array and renaming every field to camelCase.

**The mirror.** `scripts/export/frontend-data.js` writes `frontend/data/courses-catalog.json`:
10,063 rows, 10.9 MB raw and 1.62 MB gzipped. It also writes 16 course shards for the detail page.
The mirror's row is the *card* shape, not `courseOut`:

```json
{"id":"course-ai-02","title":"CS50's Introduction to Artificial Intelligence with Python",
 "provider":"Harvard University","platform":"edX / Harvard CS50","track":"ai-deeplearning",
 "faculty":"computers-ai","isFree":true,"enrollmentUrl":"...","description":"...",
 "region":"North America","language":"English","thumbnail":"..."}
```

Note what is missing from it: `skills`, `level`, `duration`, `rating`, `reviewsCount`. The card
list has never needed them; the detail page gets them from the shard, which is cut from the same
file. **Shape change 1: a database row becomes two different JSON objects, one for the API and one
for the mirror, and they do not carry the same fields.**

### A3. The page loads it

`catalog-store.js:675` (`hydrateCatalogFromApiOrJson`) is the only entry. It:

1. loads `data/tracks-hierarchy.json` in parallel;
2. on the landing page, waits for the globe to paint before starting (line 689), because parsing
   the catalogue competes with the first frame;
3. fetches `data/courses-catalog.json` (line 701) and keeps it as `_coursesCache`;
4. only if that fails, pages the API 100 at a time, up to 200 pages.

`api-data.js` may already have answered that fetch from `/courses`, in which case the page holds a
paged copy: it stops after 60 pages and publishes three facts so the page can say which number it
is printing (`HYT_SERVED_TOTALS`, `HYT_LOADED_TOTALS`, `HYT_MIRROR_PARTIAL`).

On the landing page this happens for a row of nine cards (`index.html:964-968` awaits
`syncCatalog()` and then reads `getAllCourses()`).

Measured on the deployed build, this fetch does happen: the catalogue request delivers 10.9 MB
decoded, 1.70 MB compressed, and starts 573 ms after navigation in one measurement and 1.07 s in
another. In code it waits for the globe's first paint (`catalog-store.js:689`); the globe paints
quickly enough that the wait is short. `VERIFIED_CORE_SEED` (`catalog-store.js:352`) is the
placeholder before it lands and the fallback when the file cannot be read at all; on an origin where
the API answers and `/courses` fails, the paged API path is tried and the seed stays.

One earlier capture concluded the page never asks for it. The cause was the harness, not the page:
it summed response bodies and dropped the catalogue's body when a read failed, so 11 MB went missing
from its total while the request was right there in the dump.

**Shape change 2: the file becomes an in-memory array the whole page shares.** Nothing narrows it;
every page that has `catalog-store.js` has all 10,063 rows.

### A4. A card, and the detail page

Cards are drawn from that array by `opportunities.js`, `components.js` and `home-rows.js`, and
link to `details.html?type=course&id=<id>`. The detail page asks `course-shard.js` for one shard:
the id is hashed (FNV-1a) modulo 16, one file of about a hundred kilobytes is fetched, and the row
is read out of it. If anything fails, the page falls back to the full catalogue. With an API
configured, `GET /courses/:id` answers instead and adds the MongoDB detail document and the
provider record.

**Shape change 3: an id becomes a URL parameter, then a shard, then a row again.** The shard hash
must match `scripts/build/course-shards.js`; `scripts/ci/verify-course-shards.js` fails the build
when they disagree.

### A5. The roadmap

The student's track comes from the onboarding wizard: three answers, `PUT /auth/onboarding`, stored
on `student_profiles` (`onboarding_path`, `career_track`, `detected_skills_json`).

`roadmap-graph.js` takes that track and looks for an authored ladder: `data/track-ladders.json`
holds 31 ladders, each with `courseTracks` (which catalogue track values it claims), `layers`, and
optional `steps` and `nodes`. `ladderForTrack(track)` returns the one that claims the value, or
null. `roadmap-layers.js` owns the rule for which catalogue courses belong in a layer: the step's
own named courses when the ladder names them, otherwise the layer's title pattern matched against
the catalogue.

A box on the canvas is:

```js
state.ids = ['step:web-foundations:1:1', 'course-ai-02', 'own-k3f9a2']
state.pos = { 'course-ai-02': {x: 320, y: 180} }
state.custom = { 'own-k3f9a2': { label: '...', url: '...', layer: 2 } }
state.edges = [{ id, chain, from, to }]
state.done = { 'course-ai-02': { at, proof } }
```

**Shape change 4, and the important one: a box stores an id, not a course.** No title, no
provider, no skills are copied onto the plan. The canvas resolves the id through the catalogue it
loaded (`byId`, line 480) and through the alias map in `course-ids.js`
(`HYT_COURSE_ALIASES`, `hytResolveCourseId`), which is what keeps a plan alive across a catalogue
merge that renumbers rows. A box whose id resolves to nothing has no title, no link and no course
list; the alias map is the only thing standing between a student and that.

### A6. Saving

`save()` writes `localStorage['hyt_roadmap_v2::<account key>::<track>']` and, when a session
exists, `PUT /api/v1/roadmap` with `{track, roadmap}`. The route
(`roadmap.api.routes.js`) refuses unknown keys, caps the payload at 64 KB, checks nesting depth,
and writes one row per account per track into `user_roadmaps.payload`.

Reading back: `GET /roadmap?track=` or, with no parameter, the most recently updated track. The
route answers `updatedAtMs` as well as the DATETIME string, because a client comparing
"2025-12-12 18:08:38" with `Number()` gets NaN and concludes the browser's copy is newer, which is
exactly the bug that used to overwrite a student's plan with the default ladder on every load. The
canvas records where the plan came from: `'account'`, `'browser'`, `'empty'` or `'unread'`.

**Shape change 5: the whole canvas state becomes one JSON column, and the client is the one that
decides which copy wins.**

### Where path A is fragile

- **The catalogue is the price of admission.** Every page that shows a course loads all of them:
  1.62 MB gzipped before a card appears. The detail page has a shard fast path; the lists do not.
- **Search runs in the browser** over that array (`pages/search.html:363`). The server has a
  full-text endpoint nobody calls.
- **A plan is a set of ids.** Anything that renumbers or removes catalogue rows is a plan-editing
  event, and the only repair is the alias map.
- **Two ladders, one layer rule.** `track-ladders.json` is authored data; `roadmap-layers.js` is
  the rule that reads it. A ladder written before `steps` existed names no courses, and its layers
  are matched by title pattern, so "which courses are in step 3" is a regex over a title.

---

## Path B: a student from a profile to a recommendation

### B1. Four places a student's facts live

| Store | Key | What is in it | Who writes it |
|-------|-----|---------------|---------------|
| The account | `accounts` (name, faculty, department, country, bio, avatar) | who they are | `PATCH /auth/profile` |
| The onboarding answers | `student_profiles` (path, career track, skills) | where they start | `PUT /auth/onboarding` |
| The match profile | `localStorage['hyt.profile.<userId>']` | target role, skills, level, country, remote preference, the CV's words | `for-you.js`, in the browser only |
| The public profile | `localStorage['hyt_profile_v1::<user>']` plus `student_achievements` and `profile_publications` | the lists they typed, and the snapshot they published | `student-profile.js`, `POST /profile/publish` |

**Shape change 1: "the student's profile" is four records with four keys, written by four modules,
and only two of them reach the server.**

### B2. The match profile

`for-you.js` keeps `{v, targetRole, skills, country, city, remoteOk, level, cv, updatedAt}` under
`hyt.profile.<userId>` (line 16). Nothing in it is uploaded: the CV is read in the page, and only
the words are kept. The user id comes from the verified session first
(`window.HYT_SESSION`, then the guard's session, then the catalogue's user), and the module
re-boots when the guard publishes `hyt:session-ready`, because reading only the stored user meant a
slower session produced an empty section that never came back.

### B3. The score

The recommendation is arithmetic over fields the records already carry (`for-you.js:1-12`):

- the skills a record lists against the skills the profile lists;
- the words of the target role against the record's title, with level words ("junior", "intern",
  "entry") dropped first;
- the record's track against the tracks the profile points at;
- for postings, the country and the remote flag;
- plus the account's faculty and the tracks of courses the student already saved, as weaker
  evidence, with the reason printed on the card naming which signal it was.

A record with no skills field is never given a percentage; it says "no skill data" and is ordered
by what it does have.

**Shape change 2: a record plus a profile become a number and a sentence.** The number is computed
in the browser, so it cannot be explained by the server, stored, or compared between devices.

### B4. What the engine reads

The catalogue array from `catalog-store.js` (path A), the opportunities array from the same store,
and the saves (`getFavorites()`). The account's faculty comes from the session. The CV's words come
from the local match profile.

**Shape change 3: the recommendation reads the mirror, not the API.** A paged copy produces
recommendations over part of the catalogue, which the page is supposed to disclose through
`HYT_MIRROR_PARTIAL`.

### B5. Publishing, which is a different path

`profile.html` can publish a snapshot: `POST /profile/publish` with a payload built by
`profile-share.js`, bounded by `SHARE.MAX_PAYLOAD`, decoded and checked on the server before it is
stored (`profiles.api.routes.js`). One live link per account; publishing again rotates it;
`DELETE` revokes it. `GET /profiles/:id` needs no session, which is the point: a company with no
account opens the link. `pages/students.html` lists what is published through `GET /profiles`.

**Shape change 4: the profile becomes a self-contained string that must decode on a server it has
never met.** A published profile can therefore disagree with the account it came from, and nothing
reconciles the two.

### Where path B is fragile

- **The recommendation profile does not travel.** A student who signs in on a phone gets an empty
  "For you" until they retype their target role and skills, while their account, onboarding
  answers and published profile are all already there.
- **The CV is read and thrown away.** `cv-match.html` and the student workspace analyse it; the
  skills it finds are not written to `student_profiles.detected_skills_json`, so onboarding's skill
  list and the match profile's skill list are two lists that can disagree.
- **The four stores use three keying rules.** `for-you.js` keys by `user.id || user.email`;
  `roadmap-graph.js` by `user.id || user.email || 'guest'`; `catalog-store.js` keys saves by email;
  `student-profile.js` documents the mismatch in its own comment (line 96) and has to reproduce
  each rule to read the others' data.

---

## A third path, for completeness: a posting to an approved seat

An employer writes `POST /opportunities` (`postings.api.routes.js`), which inserts
`employer_postings` with `status = 'pending'`. An administrator with the `approve_posts` scope reads
`GET /approvals` and decides `approved_permanent`, `approved_once` or `revoked`. Approved rows are
appended by `opportunities.api.routes.js` to the list the catalogue already serves, so the student
sees one list. A student applies with `POST /applications` into `applications` (or
`opportunity_applications` for a posted seat); the employer reads `GET /employer/applicants` and
moves the row through `submitted`, `in_review`, `accepted`, `rejected`.

Shape change: a posting is `employer_postings` until it is approved, then it is an *opportunity* in
the same list as internships and jobs, with a different id space (`posting_id` against the
catalogue's `id`). Two id spaces in one list is why `job-identity.js` and
`opportunity-label.js` exist.
