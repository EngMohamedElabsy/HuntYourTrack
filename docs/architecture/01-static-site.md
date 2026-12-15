# 1. The static site

The product a visitor loads is plain HTML, CSS and vanilla JavaScript. There is no build step: the
files in `frontend/` are the product, and the same process that answers `/api/v1` serves them.

Counted on `main` at `503607a7`, 15 December 2026:

| Path | What it holds | Count |
| --- | --- | --- |
| `frontend/index.html`, `frontend/pages/*.html`, `frontend/404.html` | the pages | 24 files (22 pages plus the landing page and the 404) |
| `frontend/js/` | ES modules, loaded per page, not bundled | 105 files |
| `frontend/css/` | design tokens, landing, screens, the workspace dock | 32 files |
| `frontend/data/` | the shipped dataset | 41 JSON files at the top level, plus `course-shards/`, `descriptions/` and `job-descriptions/` |
| `frontend/assets/` | logos, provider marks, images | |
| `frontend/tools/build-counts.js` | writes `data/counts.json` from the shipped files | 1 script |

## The pages, by surface

| Surface | Pages |
| --- | --- |
| Public catalogue, no account needed | `courses`, `internships`, `jobs`, `providers`, `provider`, `details`, `search`, `roadmap`, `students`, `person`, `splash`, `explore` (a redirect stub to `courses`) |
| Sign in and recovery | `auth`, `reset`, `onboarding`, `invite` |
| Student workspace | `student` |
| Employer workspace | `employer` |
| Admin console | `admin` |
| Provider seat | `provider`, `provider-settings` |
| CV report | `cv-match` |
| Not found | `404.html` |

Each page carries its own markup inline and pulls the modules it needs. Measured: `index.html` is 179 KB,
`pages/student.html` 216 KB and `pages/admin.html` 428 KB, before a script runs.

## Where a page gets its data

There are three sources behind the same page, and the page does not know which one answered.

```
browser -> static page -> frontend/js/api.js -> /api/v1/* -> MySQL / MongoDB
                     |
                     +-> frontend/data/*.json   (when no API is configured)
```

- `frontend/js/api-config.js` decides. A page uses the API when it was loaded with `?api=<origin>`, when
  `localStorage.hytApiBase` is set, or when `/api/v1/ping` answers on the same origin.
- `frontend/js/api-data.js` sits in front of `window.fetch` and answers a request for one of the shipped
  JSON files from the API instead, in the shape the page already expects.
- With no server at all, the pages still render: the catalogue comes from `frontend/data/`, and the three
  dashboards draw from the export behind a bar that says the page is read-only and every control that
  would write is disabled and says why (`frontend/js/api-required.js`).

That last case is the shape the site ships in when it is hosted as static files, and it is deliberate:
the catalogue works, the account surfaces say plainly that they cannot write.

## The page gate

`frontend/js/guard.js` is the first script on `pages/student.html`, `pages/employer.html` and
`pages/admin.html`, each with a `data-allowed-roles` attribute. It resolves `/auth/me`, then reveals the
page, draws a signed-out card, draws a wrong-workspace card, or redirects to `auth.html`. It is a
client-side gate, not a security boundary: the API is what refuses the data. Section 5 covers it.

## What this system talks to

- the API process (section 2) when one is configured;
- the shipped dataset (section 3) when one is not;
- nothing else. No page calls a third-party service at load time.

## Diagram

`component.pdf`, the `frontend/` package. Vector PDF; the PNG and SVG are beside it.

## What to watch

The dataset a page reads and the dataset the API serves are two copies of the same thing, produced by the
same collector and kept in step by `scripts/export/frontend-data.js`. A page that looks right with no
server can still disagree with the API, and the only thing that catches it is the count guard in section 4.
