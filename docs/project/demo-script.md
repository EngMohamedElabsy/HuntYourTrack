# HuntYourTrack — Demo script (2 demo accounts, plus an admin you create)

Sign in at `pages/auth.html` with the demo buttons, or manually:

| Role | Email | Password |
| --- | --- | --- |
| Student | student@huntyourtrack.local | HuntYourTrack2026! |
| Employer | employer@huntyourtrack.local | HuntYourTrack2026! |
| Admin | not created by default | set `SEED_DEMO_ADMIN=true` and `ADMIN_PASSWORD`, or run `npm run create-admin` |

## 1. Student (Mohamed Elabsy)
1. `auth.html` -> button **Mohamed Elabsy** -> lands on `student.html`, "Welcome back".
2. **Courses**: filter rail on the right, Discipline = *AI & Deep Learning*, results narrow.
3. Top bar: icons only; hover an icon and its label appears; hover the logo and the wordmark appears.
4. On any card: drag left/right (or press **Details**) to flip it — back face shows WHO IT'S FOR / WHAT YOU'LL LEARN / HOW IT WORKS.
5. **Enroll Free** opens the course page; **Save** adds it to Saved Items.
6. **+ Follow** on a provider fills "Followed Providers & Employers Updates".
7. **Upload your CV** gives the ATS score; **My Roadmap & Academic Track** opens the roadmap.

## 2. Employer (Hiring Team)
1. `auth.html` -> **Employer** -> `employer.html` "Hiring Hub": 2 active postings, 3 applicants, 2 high-match.
2. Pending Applicant Reviews: Pending 2 / Shortlisted 1 / Accepted 0 -> **Review All**.
3. **+ Post Opportunity** -> the posting appears under Approval status as "awaiting admin".

## 3. Admin (Omar Haddad)
1. `auth.html` -> **Admin** -> `admin.html` "Platform Executive Overview": accounts, 8,805 courses, 5,300 providers, 309 internships, 196 countries.
2. Needs your attention: **Post approvals waiting 2**, **Reported items 2** -> Review.
3. In the review: **Approve permanently** / **Approve once** for a post, **Approve Partner** for a company.
4. Catalog & Providers -> Courses / Providers / Employees. **Provision Admin** adds an admin.

## The chain to show
Employer posts an opportunity -> Admin sees it in "Post approvals waiting" -> approves -> the posting goes live for students in Jobs / Internships.
