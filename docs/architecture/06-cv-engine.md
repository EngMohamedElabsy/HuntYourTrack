# 6. The CV engine

The CV feature is deterministic. The same text always produces the same profile, the same score and the
same order of results, which is what makes the answer explainable to the person who uploaded the file. No
model provider is called anywhere in it.

## Where it lives

| File | What it does |
| --- | --- |
| `backend/cv/router.js` | the routes, the upload handling, the size limit |
| `backend/cv/text.js` | extracts text from a PDF or a DOCX (`pdf-parse`, `mammoth`), normalises it, enforces `MAX_BYTES` |
| `backend/cv/source.js` | loads the catalogue rows the match runs against: courses, internships, jobs, skills |
| `backend/cv/match.js` | scores the text against the catalogue's own skill vocabulary |

### What the vocabulary covers, and what it did not

Until 23 December 2026 the vocabulary came from software, data, cloud and engineering work only. A
marketing, design, health or education CV was read as one or two skills and scored zero, on a
catalogue that names that work in hundreds of rows: it was not a statement about the CV, it was a
statement about the list.

Measured on the shipped index that day: the vocabulary was 254 skills and is 321; 10,420 of 34,454
courses published a skill and 15,982 do now. The terms added are the fields the catalogue serves, and
each one is a word the platform already writes itself - the rows naming each term are recorded beside
the list in `scripts/ingestion/lib/skill-match.js` (SEO in 114 courses, digital marketing in 179,
market research in 54, Figma in 57, healthcare in 482, public health in 131, teaching in 312,
project management in 383, sales in 411, and so on). There is no synonym map: every entry is a word
the source uses, because a matcher that guesses is worse than one that scores zero.

A sample marketing CV now reads as 14 skills where it read 3, and the fields it names are the CV's
own: SEO, content marketing, copywriting, brand strategy, market research, Google Analytics, HubSpot,
email marketing, social media marketing, public relations. Its overlap score did not move, and that is
honest rather than broken: the ranking is an overlap with the postings the catalogue collected, and
those boards are mostly software and data roles. The note under the score is what says so.

| `backend/cv/analyse.js` | turns the match into the report: skills found, skills missing, postings that fit |
| `backend/cv/sample.js` | the sample CV the page offers, so the feature can be tried with no file |
| `database/mongodb/ats_keywords.json` | the curated ATS lexicon that extends the built-in track keywords |
| `frontend/js/cv-engine.js`, `cv-text.js`, `cv-match.js` | draw the report in `pages/cv-match.html` |

## The routes

| Route | What it answers |
| --- | --- |
| `POST /api/v1/cv/analyze` | multipart upload, returns the profile, the score and the ranked postings with reasons |
| `POST /api/v1/cv/analyze/stream` | the same analysis, streamed |
| `GET /api/v1/cv/sample`, `GET /api/v1/cv/sample.txt` | the sample CV |
| `POST /api/v1/cv/parse-keywords` | the keywords in a block of text |
| `GET /api/v1/cv/ats-keywords` | the lexicon itself |
| `POST /api/v1/cv/generate` | a two-sentence CV summary; calls Gemini when `GEMINI_API_KEY` is set and returns a fixed template when it is not |

Every route above except `/cv/generate` runs with no database at all: it is mounted before the mode split
in `backend/app.js`, so it answers in `lite` mode from the shipped dataset.

## The one place a model can be called

`POST /api/v1/cv/generate` is the only endpoint in the product that can call a model, and only when
`GEMINI_API_KEY` is configured. Nothing in the nightly pipeline uses it.

## The five tracks it reads

`ai-deeplearning`, `cybersecurity`, `cloud-devops`, `fullstack-web`, `data-science`, each with its own
keyword list in `backend/cv/router.js`, extended by the curated ATS lexicon.

## What to watch

The analysis is only as good as the catalogue's skill vocabulary. A skill the catalogue does not carry
cannot be found in a CV, so a gap in the catalogue reads as a gap in the person. `backend/cv/source.js` is
where that vocabulary comes from, and the skill index table in section 3 is what fills it.
