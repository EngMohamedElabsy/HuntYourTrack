# Brief: projects inside My Roadmap

For the lane building the roadmap work from the three voice notes of 12 Dec 20:10 and 16 Dec 20:42
and 20:45. Read this before touching a file. The order at the end is the order to build in; slice 1
is built and the rest is not.

Anchors for the request itself: `chatevent-01M9P3D8GB0000000000000000` (12 Dec),
`chatevent-01MA02HMAT0000000000000000` and `chatevent-01MA02JXPM0000000000000000` (16 Dec).

## The eight things he asked for

1. The map inside My Roadmap has no zoom, no editing and is not understandable. Clicking a node
   does correctly show what connects before and after, so that part works. Add zoom, make it
   editable, make it legible.
2. My Jobs becomes My Roadmap, with folders for projects. The Plan tab is an empty page with a
   button that opens a box to name the project he is starting, then he plans and adjusts it, the
   page says what is still missing, then Save, plus a new-project action. A saved project appears
   inside a container, and that container needs a name that is not the dock tab's.
3. In edit mode, clicking a box shows what is connected to it and what is not, before and after,
   in the existing visual division.
4. A finished step becomes skills and capabilities, stored on the account and shown on the profile,
   with examples of other people who did the same thing on the next page.
5. Inside a project he can attach evidence per course, a link or an image, by pointing at it and
   then confirming. All of it also records into Achievements.
6. Connect: a friend who finds him in search can message him but cannot open his profile or follow
   him. Both should work.
7. Settings gets a My Profile section where every item on his public page carries its own audience:
   only me, the people connected to him, specific people he picks, everyone. Plus ordering,
   organising and pinning, and every button working.
8. Sync between all the pages: a change in one page shows in the others.

Item 7 is bigger than a settings section (three voice notes, 16 Dec 20:45) and gets its own brief
after this one. Item 4's "examples of other people" and item 7's audience model are the two places
where a privacy decision is being made for other people's rows, so neither ships before its own
brief.

## What is on `main` today, checked at `307363a`

Stated so the next lane does not rebuild it:

- The roadmap is one canvas mounted in two places, `pages/roadmap.html` and the dashboard's Roadmap
  section, from `frontend/js/roadmap-surface.js`. Its three tabs are My plan, Join boxes and
  Finished.
- The plan is stored per account and per track in `user_roadmaps` (`payload` JSON) with a browser
  copy in `localStorage`; `GET /roadmap?track=`, `GET /roadmaps` and `PUT /roadmap` are in
  `backend/routes/roadmap.api.routes.js`, mirrored in `backend/lite/routes.js`.
- The plan payload already holds boxes, positions, arrows, notes, own boxes, done records with a
  day and a proof link, numbers, layers, the view, and a `folderName`.
- A plan can already be named, through a `window.prompt` behind the "New folder" chip
  (`roadmap-surface.js`, `paintPlans`), and the name lives in the payload as `folderName`.
- The Join boxes tab already pans, zooms, fits, and carries a rail that answers "what this is
  joined to" for a pressed card (`roadmap-map.js`). The arrow that could not be deleted was fixed
  in #2553.
- Achievements are rows on the account (`student_achievements`, 039) with a link or a stored file,
  and the Finished tab lists them beside the boxes the student marked done.
- Follows exist (`follows`, entity_type includes `person` since 063) with `POST /follows`,
  `GET /follows`, and the people directory at `GET /people`, `GET /people/:id`,
  `GET /people/:id/public`.
- A public profile can be published as a 22-character link (`profile_publications`, 038) whose
  payload is exactly what the student approved.
- My Jobs is a pill tab inside My track (`frontend/js/for-you.js`, `TABS`), not a page of its own.

## Decisions taken in this lane

- **The container is called "Projects".** The dock tab stays My Roadmap, so the container inside it
  cannot be called that. Each saved thing is a project.
- **A project is a row in `user_roadmaps`**, named. No second store: the dashboard tile, the map,
  the public page and the projects container all read the same rows, which is what item 8 needs.
  A track may hold more than one project, so the unique key on `(user_id, track)` is gone and the
  row id is the project's identity.
- **The identity travels as `projectId`.** `PUT /roadmap` accepts it and updates that row; without
  it the newest row for the track is updated, or one is created, which is the behaviour every
  existing caller already gets.
- **A draft lives in the browser.** Naming a project does not write a row: the plan is his the
  moment he saves it, and until then the save badge says it is in this browser. Save is what puts
  it in Projects.
- **What counts as missing, for Save**, is only what the record can prove: a name, a track, and at
  least one step on the plan. Nothing else blocks a save, and nothing is invented to fill a row.

## Data model

Today:

| Table | Holds | Key |
| --- | --- | --- |
| `user_roadmaps` | one plan per account per track: `payload` JSON | `(user_id, track)` |
| `student_achievements` | a record the student made, with link or stored file | `id`, `account_id` |
| `follows` | who follows what, including `person` | `(user_id, entity_type, track_slug)` |
| `profile_publications` | the published profile link and the exact payload | `id`, `account_id` |

After slice 1 (migration `065_projects.sql`): `user_roadmaps` gains `name`, `saved_at`, drops the
`(user_id, track)` unique key and keeps an index on `(user_id, updated_at)`. Existing rows are
backfilled with the name inside their payload, or their track. `id` is the project id.

Later slices, named now so nothing is built twice:

- **Evidence (item 5)**: `project_evidence` — `id`, `project_id`, `step_id` (the plan's own box id),
  `kind` (`link` | `image`), `url`, `file_name`, `file_type`, `file_size`, `note`, `created_at`.
  Every row also writes a `student_achievements` row through the achievements route, so the two
  places cannot disagree, and the achievements row carries the same evidence.
- **Skills (item 4)**: `student_skills` — `account_id`, `skill`, `source_project_id`, `source_step`,
  `awarded_at`, `audience`. A skill is written when a step is marked done and the course it names
  carries that skill in the catalogue (`frontend/js/course-skills.js` is the one rule for that), so
  a skill is never a label somebody typed.
- **Audience (item 7)**: `profile_item_visibility` — `account_id`, `item_kind`, `item_id`,
  `audience` (`me` | `connected` | `selected` | `everyone`), `position`, `pinned`, and
  `profile_item_grants` for the named people. The public page reads through one function, so a
  hidden item cannot leak through a second query.

## Slice 4, specified: a finished step becomes skills

Item 4 in his words: a finished step becomes skills and capabilities, stored properly and shown on
the profile, and the next page shows people who did the same thing.

**What "finished" is today.** `toggleDone` in `roadmap-graph.js` writes `state.done[id]` inside the
plan payload. It is a claim the student makes on his own board, which is the point: the step is his.

**The rule that keeps this from being a second notion of earned.** A skill is written only when a
step is marked done *and* the catalogue says the course that step names teaches it
(`course_skills`, read through `frontend/js/course-skills.js`). A skill is never a word somebody
typed, and an achievement row still carries no skill. The profile keeps its existing
`completion_verifications` pills as **verified**; a roadmap skill is drawn as **from your roadmap**.
Two labels, two sources, no merged claim about what he has proved.

**Awarded by the server, not the client.** The roadmap write already receives the whole plan. On
save, the server diffs the incoming `done` set against the stored one: a step that turned done
writes its course's skills, a step that turned undone removes the rows it wrote. Nothing is awarded
from a client that only says "give me these skills".

**How a step becomes a course, which is the part that is not obvious.** The plan payload does not
carry the course behind a seeded step: its `ids` are `step:<track>:<layer>:<node>` (checked against a
real stored payload, `cards` is empty and `done` is a set of those ids), and the course that
satisfies a step lives in `frontend/data/track-ladders.json` under `tracks[].layers[].nodes[].courses[]`.
Two ways to join the two, and the second is the one to build:

- Parse the ladder on the server. It duplicates the client's seeding rule in a second language, and
  the two drift the first time a ladder changes shape.
- Carry `stepCourses: { "<stepId>": "<courseId>" }` in the payload on save. The client already knows
  which course it drew for each step, and the server does not have to trust it: a course id is only
  honoured when it exists in `courses` and appears in that step's ladder node, and the skills come
  from `course_skills` for that course. A client that lies about the course gets no skill, and the
  rule that a skill is never a word somebody typed still holds.

**What the server is allowed to do with the ladder, stated exactly, because the difference is the
whole point.** The server reads `track-ladders.json` for one thing only: **membership**. Given a
claimed `(stepId, courseId)` pair, it answers "is this course listed under this step's node?" and
nothing else. It never seeds a plan, never expands a layer, never orders steps, never decides what a
plan should contain, and never writes a ladder back. The seeding rule stays in one place, in the
client, and is not re-derived in a second language.

That is not the duplication that rules out the first option. The first option was the server
rebuilding the ladder into a plan; this is the server asking whether a pair the client claims is
real, which is the same kind of check as "does this course exist". The membership test is required,
not optional: honouring any course id that exists would let a client claim a course that was never in
that step, and the award would become a word somebody typed by another route.

**Table.** `student_skills` - `id`, `account_id`, `skill`, `skill_key` (the comparison spelling,
lowercased and space-collapsed, the same rule as `course-skills.js`), `source_project_id`,
`source_step`, `source_course_id`, `awarded_at`, `audience`. Unique on
`(account_id, skill_key, source_step)`, so re-marking a step done cannot duplicate a skill and
un-done then done keeps one row with its first `awarded_at`. `audience` is written now and defaulted
to `everyone`, because the profile shows it from this slice; item 7's switch narrows it, and having
the column from the first row means item 7 changes values rather than the shape.

**Routes.** `GET /roadmap/skills` returns the account's skills with their source step and project.
Awarding rides on the existing roadmap save, so there is no route that grants a skill.

**On the page.** `profile.html` gains a Skills block between the header and the record, drawn with
the existing `.hyt-pill--skill` token and the "from your roadmap" label; `person.html` draws the
same block for whoever is looking, through the same read, so the public page and the owner's page
cannot disagree. An empty state says how a skill gets there ("Mark a step done on your roadmap")
rather than showing an empty pill row.

**Examples: people who did the same thing.** Beside a skill, up to five people who hold the same
skill from the same course, each linking to `person.html`. This read is built after the record and
after item 7, because a people list that ignores visibility is the leak item 7 exists to prevent:
the query reads through the same visibility function the public profile uses.

**Proof for this slice.** A signed-in student marks a step done on the real page, the row appears in
`student_skills` for that account, the profile shows the pill with its label, a second account that
did the same course shows beside it, and un-marking the step removes the row. Frames at 1280 and 375
in both themes, of the whole skills block, and the same block on `person.html` seen signed out.

## Slice 1, built: the project container and its save flow

What it does, in the order a person meets it:

1. The Plan tab opens with the Projects bar under the tabs: the projects on this account, each with
   its name and how many of its steps are done, and one "+ New project" control.
2. New project opens a box in the page (not a browser prompt): a name field and the track the
   project follows, and Create.
3. Create starts a draft: the ladder for that track is laid out as it is today, and the plan panel
   shows what is still missing — the name, the track, a first step — with the Save project button
   under it.
4. Save writes the row and the project appears in Projects. After that the plan saves as it does
   today, to that project.
5. A saved project opens from Projects into the same canvas, and its own name is what the bar and
   the figures call it.

Files:

- `database/mysql/student/065_projects.sql`, `database/mysql/manifest.json`
- `backend/routes/roadmap.api.routes.js` — `projectId` on the read and the write, `POST
  /roadmap/projects`, `PATCH /roadmap/projects/:id`, `DELETE /roadmap/projects/:id`
- `backend/lite/routes.js` — the same three routes against the state file, with old track-keyed
  records migrated to projects on load
- `frontend/js/roadmap-graph.js` — `projectId` in the state, the payload, the store key's guard,
  the push and the read
- `frontend/js/roadmap-surface.js` — the Projects bar, the naming box, the missing list, Save
- `frontend/css/roadmap-surface.css` — the bar, the box and the list, from tokens only

What slice 1 deliberately does not do: no evidence, no skills, no audience, no change to the map
beyond what #2553 already fixed, no change to the visual shape of the canvas, and no new page.

## How a claim in this lane is proved

- Every fix carries frames of the shipped page at that sha, at 1280 and at 375, in both themes, and
  the whole element is looked at rather than the part that changed.
- Nothing is called working until it is done on the real route with a real signed-in account: the
  site served by the API process, signed in as a seeded student, not a harness with hand-written
  CSS or a stubbed session.
- The repo's own specs are the regression gate: `tests/roadmap-*.spec.ts`, `tests/roadmap.test.js`,
  `tests/roadmap-read-wins.test.js`, `tests/lite.test.js`, plus the new
  `tests/roadmap-projects.spec.ts`.

## Order for the rest

Projects and save (done) → map zoom, edit and legibility → evidence per course → skills record →
Connect follow and profile opening → the audience model and settings, with its own brief → sync
across the pages, proved last because it depends on all of them.

## Open questions for him, when he next looks

- Should a project hold only catalogue courses, or own boxes too? Built to allow both, because the
  canvas already lets him add his own.
- When a project is finished, does it leave Projects or stay with everything ticked? Built to stay.
- The public page: does a project appear as a whole, or only the steps marked done? Slice 4's
  question, not answered here.

## Added to this brief on 16 Dec, 22:02: My Track is the student's own board

Recorded separately on 13 Dec and confirmed by him at the time ("صح كده انت فهمت الفكرة وكمل"), and
it is the same correction as item 2 from the other end, so it is one requirement and not two.

What was built as My Track on the student side is the admin's section: the same table, and the whole
catalogue's figures. That is the admin's job - see everything, flag it, report it, remove it. The
student's My Track is his own board, cut to his measure, with the three tabs it already has
(courses, internships, jobs) holding the featured and well-rated things that help him, each one
addable to his roadmap. The full catalogue lives in the top bar.

It belongs with item 2 in the order, after the project container: a project is what those three tabs
feed, and a card that adds a step to a project needs the project to exist first. `frontend/js/for-you.js`
is the file; its `TABS` are already courses / internships / jobs, so the change is what each tab
holds, not the shape of the board.
