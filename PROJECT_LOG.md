# HuntYourTrack — project log

HuntYourTrack is a course, internship and job discovery platform. The catalogue is built from
provider data, the cards are the product surface, and everything on a card is either a real field
from the record or something the interface does not print at all.

This log records what changed in the working tree, newest last, so the history reads the way the
project was actually built.

## How it is served

    cd frontend && python3 -m http.server 3000
    open http://localhost:3000/pages/courses.html

Data lives in `frontend/data` as static JSON. The backend under `backend/` and the schema under
`database/` are the server-side path; the front end works without them.

## Build log

### HYT-0920 — card anatomy
One card, one reading order: provider mark, provider name, kind chip, follow control, the time
left, and a Details flip. A card states what it is before it says anything else.

### HYT-0930 — records with no logo
A provider without a logo gets a two-letter monogram on that organisation's own hue, in both
themes, instead of an empty box.

### HYT-0940 — three cards per row
The grid was 4px short of three columns at the common laptop width. Fixed at the source.

### HYT-0950 — wordmark logos
A wordmark already carries the company name, so it gets a wide slot and the printed name steps
aside. Square marks keep the printed name. The flipped face gained a facts grid and a skills block.

### HYT-0960 — jobs cards
Job postings got the same card as courses: cover, provider, kind chip, and a flip. Jobs are no
longer a list of thin rows.

### HYT-0970 — responsive pass
390, 768, 1024 and 1440 tested in both themes. The flip control stays visible at every width.
The back of a card states one outcome sentence instead of repeating the skills list.

### HYT-0980 — covers, and rows that stay level
Course images went from 2,114 to 6,473 of 8,805 records, provider logos to 2,887, internship
images from 22 to 134 of 309. Arabic records gained covers: 1,454 of 1,757. A designed cover now
holds the same 16:9 slot as a photograph, so a row that mixes both stays level, and a record
without an image keeps the initials rather than a hole.

### HYT-0990 — English only
The interface and the catalogue are English. The Arabic set stays loaded and intact behind
`SHOW_ARABIC_CATALOGUE` in `js/catalog-store.js` and returns with the language switch. Cairo is
self-hosted in `assets/fonts` with proper right alignment, ready for that switch.

### HYT-1010 — words that mean something
A language is not a track: a record whose only field is "Arabic" or "English" no longer prints it
as a subject. The "Global" region chip was a value we invented; region is blank unless the record
has one, and language and region chips only render with a real value.

### HYT-1020 — a logo that is missing
When a logo image is missing or removed, the printed provider name comes back. Previously the
wordmark layout stayed on and left only the initials in a wide slot.

### HYT-1030 — initials under a mark
A mark that is actually there never shows its initials underneath it, in any slot. The initials
remain the fallback for the records that have no mark at all.

### HYT-1050 — the student's own page
The student surface is three tabs, My Courses, My Internships and My Jobs, each built from the
signed-in profile instead of the whole catalogue. A record shows a fit chip read from its own
skills, and where it does not fit, a gap reason that names the course which would close it. The
catalogue adds a Recommended for me row for the same account, and the Recommended ribbon now
repaints instead of keeping its previous colour. `plainText()` cleans 157 opportunity records that
stored escaped HTML in `desc`, so a stored title prints as a title.

## Data notes

- 8,805 courses, 6,473 with a cover image; 2,887 provider logos; 309 internships, 134 with an image.
- 516 job postings, no image field on those records.
- 1,757 Arabic records, 1,454 with a cover, held behind the language switch.
- Covers are hotlinked to the provider's own published URL, with `data/covers-manifest.json`
  mapping id to source URL to local file. Copyright of those images is the owner's decision.

## Open work

- Live job ingestion: Jooble Egypt (free, 100 requests a day) plus keyless ATS boards
  (Greenhouse, Lever, Ashby, Workable, RemoteOK), no paid provider.
- The language switch, and the 303 Arabic records that have no image on their own page.
