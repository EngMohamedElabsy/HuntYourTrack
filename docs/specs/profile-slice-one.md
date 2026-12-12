# A profile a student can send — slice one

Written before any code, 2026-12-11, against `main` at `9b2d4f96`.

## What was asked for

A student's account should carry a real profile: achievements, certificates, the track they are on
and how far along it they are, the courses they took, and a photo — pasted as a link or uploaded as
a file, because plenty of people will not upload one. All of it entered by hand. Then the profile
should be shareable: one link a student can send to a friend or a company. Plus the person's own
numbers — achievements, posts, followers, likes — and a way to find another student, which the site
does not have today.

## Where the data actually is

The deployed site is the static `frontend/` folder on GitHub Pages: `.github/workflows/deploy.yml`
uploads `./frontend` and nothing else. There is no database behind it. On that build:

| What | Where it lives | Read by |
| --- | --- | --- |
| The account | `localStorage['hyt_demo_v1']` — users, sessions, saves, applications, follows, roadmaps | `frontend/js/local-api.js` |
| Name, department, faculty, country, bio, photo | the account record; the photo is a compressed data URL (budget 60,000 chars) | `frontend/js/workspace-dock.js` (`compressAvatarFile`) |
| Track and starting point | the account's onboarding answers (`careerTrack`, `skills`) | `frontend/js/local-api.js` (`onboardingOf`) |
| Plan steps, and the boxes marked done | `localStorage['hyt_roadmap_v2::<user>::<track>']` — `ids` for the boxes, `done[id] = { at, proof }` for the finished ones | `frontend/js/roadmap-graph.js` |
| Saved courses and internships | `localStorage['hyt_favorites_v1_<email>']` | `frontend/js/catalog-store.js` |

So a profile can be drawn from data that exists. What cannot exist is a profile that a *different*
browser can look up: the only accounts in the world, from that browser's point of view, are the ones
created in it.

## What a shareable link can honestly mean

Three candidates, measured against one test: a company opens it on a laptop the student has never
touched.

1. **`profile.html?u=<id>`** — a link to a record. Works for the student, who has the record. On the
   company's laptop it finds nothing and has to say so. This is the shape that becomes right the day
   a server stores the profile, and it is the shape this slice leaves free.
2. **`profile.html#p=<payload>`** — the link *carries* the profile. The snapshot is encoded into the
   fragment, so any browser that opens the link can render it with no server, no account and no
   network. This works today.
3. **A file the student sends** — works, but a company asked for a link, and a download is a
   different thing to open.

Slice one builds (2). Its honest limits, all of which the page states where they matter:

- **It is a snapshot.** It shows what the profile said when the student copied it. Editing the
  profile later does not change a link already sent; the student copies a new one. The page prints
  the date the snapshot was taken.
- **It cannot be revoked.** Whoever holds the link can read it, and re-send it. Nothing can call it
  back without a server. So the page says, before the copy, that the link is the profile.
- **The fragment never reaches the server.** GitHub Pages serves `profile.html` and never sees the
  part after `#`, so the profile text is not written into an access log. That is worth having, and it
  is not the same as privacy: the recipient can read everything in it.
- **An uploaded photo travels only as a small copy.** A photo stored as a data URL is tens of
  kilobytes and a link is not. The link carries a 96px thumbnail when the whole payload fits inside
  its budget; when it does not, the page says the photo stayed on the device it was added on. A photo
  given as a link travels as the link, and the visitor's browser fetches it from wherever it lives.

## The judgment: which piece is slice one

- **The people directory is last, not first.** A directory needs one place where every student's
  profile exists. On this build the only profiles that exist are the accounts created in that one
  browser, so a directory tonight would list the person themselves and nothing else — a search box
  over an empty room. It is also the piece that needs a server most.
- **The hand-entered fields alone are not a slice.** Fields with nowhere to be read are a form.
- **The link alone is not a slice.** There would be nothing to link to.
- **Slice one is the profile page, the hand-entered fields, the numbers that exist, and the link
  that carries the page.** Each part is only useful with the others, and together they are one
  thing a student can hand to a company tonight.

## What the page shows

- **Header** — photo or initials, name, department and faculty, country, one line of track.
- **Track and how far along.** The track comes from the onboarding answers. "How far along" is read
  from the plan's own record: `ids` is the set of boxes and `done[id] = { at, proof }` is the
  student's mark that a box is finished, written by the roadmap page and drawn there as its Done
  panel. The line says "4 of 12 steps done" and applies that file's own rule rather than a second
  one: an achievement box is finished by definition and cannot be reopened, so it is in neither
  number; a done record for a box that has since left the plan is not counted; a plan with no boxes
  prints nothing at all instead of "0 of 0". It counts marks a student made. It is not a percentage:
  nothing in the record says how much of the work a box is worth, so a percentage would be invented.
  `frontend/js/profile-plan.js` is the reader, and it names `frontend/js/roadmap-graph.js` as the
  owner of the rule: one store, two readers, never two stores.
- **Achievements, certificates, courses taken, links** — entered by hand: a title, who it came from,
  a year, and an optional link. Certificates are the student's own word and the page says so under
  them, because the site has not checked them.
- **Numbers** — achievements, certificates, courses and links counted from what the page shows, and
  saved items and plan steps from the account's own records. Every number on the page is countable
  from something visible on it or from a record the student made.
- **Empty states**, treated as first-class: a visitor with no link and no session; a signed-in
  student with nothing entered yet; a link whose payload is damaged or from a newer version; and each
  section with no rows.

## What it deliberately does not show, and why

**Posts, followers and likes are not in slice one.** The product has no student posts — the only
things it calls posts are job and internship postings that employers write. It has no people graph:
`/api/v1/follows` follows *providers, companies and tracks*, so a student has followers only in the
sense that a company has them. Printing "0 posts · 0 followers · 0 likes" would dress a missing
feature as an empty one, and the codebase already refuses that: `frontend/pages/employer.html` says
of its own follower list that "an empty follower list says nothing rather than printing 0 followers".

Those three numbers are slice two. They need an account to follow, a record of who followed, and a
post to like, which means the server.

## What slice two is

1. A profile record on the API (`POST /api/v1/profiles` to publish, `GET /api/v1/profiles/:id` to
   read), so `profile.html?u=<id>` resolves anywhere and a student can update a link they already
   sent. The page already reads a `?u=` shape and falls back to the fragment.
2. The directory: `GET /api/v1/profiles?q=`, and the search box on `pages/search.html` growing a
   People tab. This is the piece he wants most and it is the piece that cannot be faked.
3. Follows between accounts and the counts that come with them (followers, likes on a post), which
   is what makes the profile's numbers mean something.

The static build keeps the fragment link as its floor for all three, so nothing built in slice one
is thrown away when the server lands.

## Cost and risk

- One new page, one new module (the link codec), one new stylesheet, one new test, one link from the
  student's Settings to their public profile. No new dependency, no token, no change to the dock's
  five public destinations.
- The risks are URL length and storage. The payload is capped at 6,000 characters and the photo
  thumbnail is dropped before anything else; the uploaded photo keeps the account's existing
  60,000-character budget.
- Nothing here can lose data the student already has: the profile record is a new key of its own and
  the page never writes to the account, the plan or the saved list.
