# Navigation map

The page map as the site is built. Every path below exists in `frontend/`.

```text
Public
├── index.html                    landing page, catalogue teasers, track hunter
├── pages/courses.html            course catalogue, filters, pagination
├── pages/internships.html        internships and opportunities
├── pages/jobs.html               live postings from the ATS feeds
├── pages/providers.html          provider directory
├── pages/provider.html           one provider and its catalogue
├── pages/details.html            one course, internship or job
├── pages/search.html             unified search: courses, internships, jobs and providers
├── pages/explore.html            legacy entry, redirects to the catalogue
├── pages/splash.html             first-visit splash
├── pages/auth.html               sign in, sign up, demo role switcher
├── pages/reset.html              set a new password from an emailed link
└── pages/cv.html                 CV keyword check: reads the pasted text, stores nothing,
                                  calls no account endpoint, so it needs no session

Student
├── pages/student.html            workspace: overview, saved, applications, settings
├── pages/onboarding.html         beginner and experienced paths
├── pages/roadmap.html            roadmap per track, saved per account
└── pages/profile.html            profile and saved items

Employer
└── pages/employer.html           workspace: postings, applicants, followers, settings

Admin
└── pages/admin.html              workspace: overview, users, approvals, catalogue, sync health

Utility
└── 404.html                      served for any unknown page by the API process
```

## Shared shell

- **Top bar:** platform mark, current section, notifications, account menu.
- **Dock:** the floating icon dock, expanded or compact, shared by all three workspaces
  (`frontend/js/workspace-dock.js`, `frontend/css/workspace-dock.css`).
- **Routing:** in-page sections use URL hashes so a section can be linked and reloaded
  (`#providers`, `#tab-verification`, and so on), with `hashchange` support.
- **Narrow screens:** the dock collapses behind a menu button that opens a labelled drawer, closes on
  Escape, and returns focus to its opener.

## Journeys

- **Student:** landing -> auth -> student workspace -> catalogue, saved items, roadmap, CV match.
- **Employer:** auth -> employer workspace -> post an opportunity -> read applications -> followers.
- **Admin:** auth -> admin workspace -> approvals queue -> catalogue and provider control -> sync health.

## Access control

`frontend/js/guard.js` runs before the page paints and sends an account to `auth.html` when the stored
session does not carry the role the page needs. The API enforces the same rules server side
(`requireAuth`, `requireRole`), so hiding a page is never the only defence.
