# employer — what an employer publishes, and what we harvest

Two things arrive from the employer side and they are not the same kind of row: a posting an
employer writes in the app (`employer_postings`, waiting for an admin), and a job or internship we
harvest from an employer's own board. Both live here.

## What belongs here

- **Postings.** `employer_postings` — written by an employer account, invisible to students until
  an admin approves it, and put back in front of an admin when the employer edits it.
- **Harvested opportunities.** `jobs` and `internships`, with the skills on each
  (`job_skills`, `internship_skills`).
- **What the harvest needs to be honest.** A posting's full text lives in a shard
  (`021_job_description_shard.sql`), each posting carries the three labels its board publishes
  (`022_job_labels.sql`), and a row records when it was last seen alive and how
  (`024_job_last_seen.sql`) so a reconciler can tell a vanished posting from an unread one.

The connector registry that reads an employer's board lives in `provider/`, because it is one
registry for every source we read, courses and jobs alike. The employer rows it produces are here.

## Its migrations, in run order

The order below is the order `../manifest.json` gives them, which is the order they ran in.

| seq | file | what it does |
| --- | --- | --- |
| 8 | `003_widen_internship_location.sql` | internship locations run to 331 characters |
| 15 | `010_employer_postings.sql` | employer postings, and the admin decision that makes one visible |
| 25 | `019_widen_job_location.sql` | job locations list every city a company hires into |
| 27 | `021_job_description_shard.sql` | where a posting's full text lives |
| 28 | `022_job_labels.sql` | industry, department and experience level from the feed |
| 30 | `024_job_last_seen.sql` | when a posting was last seen alive, and how |
| 43 | `036_resubmitted_at.sql` | an edit sends a posting back for review, and records when |
| 56 | `056_employer_memberships.sql` | the people on an employer account: seats, invitations, and who wrote each posting or decision |
| 57 | `057_employer_posting_stopped.sql` | a posting can be stopped and put back without touching the admin's decision |
| 71 | `071_employer_owner_seat.sql` | the account that registered a company gets its first owner seat, so the team screen is not empty for the person who owns it |
| 77 | `075_posting_image.sql` | the picture an employer picked on the publish form, kept with the posting |

## Tables it owns

`employer_postings`, `employer_members`, `employer_invitations`, `jobs`, `job_skills`,
`internships`, `internship_skills`.

A seat is a row in `employer_members` pointing at the account that owns the company and the account
that works for it, and an invitation is the one-time link that puts somebody on one. The company is
still the account `employer_postings.employer_user_id` names: a seat adds people to it, it does not
create a second company.
