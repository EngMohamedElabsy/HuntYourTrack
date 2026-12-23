# The system today

This page explains how the site, API, data stores and data update fit together. Start with one of the system notes, or use a current diagram below.

The index for the whole documentation set is [../README.md](../README.md).

## The seven files

| File | What it answers |
| --- | --- |
| [01-static-site.md](01-static-site.md) | the pages by surface, where each page gets its data, the page gate, and what the site talks to |
| [02-api-process.md](02-api-process.md) | the path a request takes, the three data layers behind one response shape, what is gated and where, health and mirrors |
| [03-data-stores.md](03-data-stores.md) | MySQL and what it owns, MongoDB and what is not relational, and the shipped dataset the site reads with no server |
| [04-ingestion-pipeline.md](04-ingestion-pipeline.md) | the nightly run, the schedule that is off on purpose, full mode, the connector registry, and what it refuses to do |
| [05-accounts-roles-permissions.md](05-accounts-roles-permissions.md) | the four roles, how a session is decided, what is gated, the matrix as measured against a running lite server, and the inconsistencies the repository already names |
| [06-cv-engine.md](06-cv-engine.md) | where the CV work lives, its routes, the one place a model can be called, and the five tracks it reads |
| [07-deployment-and-ci.md](07-deployment-and-ci.md) | the container stack, the mode switch, the variables a real deployment needs, and the seven workflows |

Two more files in the same family:
- [HOW-TO-COUNT-THE-SCHEMA.md](HOW-TO-COUNT-THE-SCHEMA.md): the rule for counting tables, views and columns, and the script that applies it, [tools/count-schema-objects.py](tools/count-schema-objects.py).
- [data-figures.md](data-figures.md) and [figure-sources.md](figure-sources.md): every figure the site prints about its own data, the file each one is counted from, and the command that recomputes it.

## The diagrams, in four forms

Each diagram is a PlantUML source with a committed SVG, PNG and vector PDF beside it. The PDF is vector,
not a picture in a PDF: no raster image inside, fonts embedded, so zooming does not pixelate.

| Diagram | Source | SVG | PNG | PDF |
| --- | --- | --- | --- | --- |
| Component | [component.puml](component.puml) | [svg](component.svg) | [png](component.png) | [pdf](component.pdf) |
| Deployment | [deployment.puml](deployment.puml) | [svg](deployment.svg) | [png](deployment.png) | [pdf](deployment.pdf) |
| Ingestion sequence | [ingestion-sequence.puml](ingestion-sequence.puml) | [svg](ingestion-sequence.svg) | [png](ingestion-sequence.png) | [pdf](ingestion-sequence.pdf) |
| ERD, whole schema | [erd.puml](erd.puml) | [svg](erd.svg) | [png](erd.png) | [pdf](erd.pdf) |

One more ERD set, generated from the same replay of the migrations:

- [erd-icons.pdf](erd-icons.pdf) - the whole schema with an OpenIconic glyph on every table header, drawn by
  hand on 15 December 2026 and kept for that reading: a snapshot of 48 tables and 2 views, not a live view (the
  migrations now create 51 tables), so show [erd.pdf](erd.pdf) when the question is what the schema is.

The seven domain ERDs that used to be here as PDFs - one per package, `identity-and-access.pdf` and the six
beside it - are gone, and [mermaid/](mermaid/) replaces them: the same packages, cut from `erd.puml` by
`tools/make-mermaid-erd.py` and checked against it by `tests/mermaid-erd-current.test.js`. They went because
nothing in the repository made them: they were hand-made extracts with no source, so no check could see them
and they drifted silently - the Identity and access one still claimed fifteen tables after the views moved out
of it. A generated cut of the same ground is worth more than a picture nobody can reproduce.

## The schema, zoomable

This is the whole schema as a shape: fifty-one tables and their relationships, zoomed out. Zoom in, or
open the domain you want from [mermaid/](mermaid/) - that is where the keys and the relationship columns
are, and where a table can be read without hunting across the page.

`accounts` draws here as a box with no columns. That is a known gap in [tools/make-erd.py](tools/make-erd.py),
which does not emit it as an entity even though `database/sql/core/016_accounts.sql` creates it; it is not a
broken schema, and it shows the same way in all twelve version diagrams.

```mermaid
erDiagram
  account_media {
  }
  accounts {
  }
  admin_head_transfers {
  }
  admin_scopes {
  }
  app_password_resets {
  }
  app_sessions {
  }
  app_users {
  }
  applications {
  }
  arabic_courses {
  }
  completion_verifications {
  }
  connector_sources {
  }
  course_attributes {
  }
  course_completions {
  }
  course_listings {
  }
  course_skills {
  }
  courses {
  }
  courses_catalog {
  }
  cv_files {
  }
  employer_invitations {
  }
  employer_members {
  }
  employer_postings {
  }
  follows {
  }
  internship_skills {
  }
  internships {
  }
  job_skills {
  }
  jobs {
  }
  message_reactions {
  }
  message_threads {
  }
  messages {
  }
  moderation_queue {
  }
  notifications {
  }
  opportunity_applications {
  }
  profile_publications {
  }
  provider_connector_runs {
  }
  provider_connectors {
  }
  providers {
  }
  record_verifications {
  }
  reports {
  }
  roles {
  }
  saved_items {
  }
  schema_migrations {
  }
  seed_runs {
  }
  service_actions {
  }
  sessions {
  }
  skill_index {
  }
  student_achievements {
  }
  student_course_enrollments {
  }
  student_profiles {
  }
  user_roadmaps {
  }
  users {
  }
  verification_runs {
  }
  users }o--|| roles : "role_id"
  student_profiles }o--|| accounts : "account_id"
  sessions }o--|| accounts : "account_id"
  opportunity_applications }o--|| accounts : "account_id"
  student_course_enrollments }o--|| accounts : "account_id"
  completion_verifications }o--|| accounts : "account_id"
  admin_scopes }o--|| accounts : "account_id"
  admin_scopes }o--|| app_users : "granted_by"
  app_sessions }o--|| app_users : "user_id"
  courses }o--|| providers : "provider_id"
  course_skills }o--|| courses : "course_id"
  course_completions }o--|| app_users : "user_id"
  course_completions }o--|| courses : "course_id"
  internships }o--|| providers : "provider_id"
  internship_skills }o--|| internships : "internship_id"
  jobs }o--|| providers : "provider_id"
  job_skills }o--|| jobs : "job_id"
  applications }o--|| app_users : "user_id"
  applications }o--|| courses : "course_id"
  applications }o--|| internships : "internship_id"
  applications }o--|| jobs : "job_id"
  applications }o--|| accounts : "decided_by_user_id"
  follows }o--|| app_users : "user_id"
  follows }o--|| providers : "provider_id"
  saved_items }o--|| app_users : "user_id"
  saved_items }o--|| courses : "course_id"
  saved_items }o--|| internships : "internship_id"
  saved_items }o--|| jobs : "job_id"
  saved_items }o--|| providers : "provider_id"
  message_threads }o--|| app_users : "created_by"
  message_threads }o--|| app_users : "participant_a"
  message_threads }o--|| app_users : "participant_b"
  messages }o--|| message_threads : "thread_id"
  messages }o--|| app_users : "sender_id"
  messages }o--|| messages : "reply_to_id"
  reports }o--|| app_users : "reporter_id"
  reports }o--|| app_users : "resolved_by"
  moderation_queue }o--|| reports : "report_id"
  moderation_queue }o--|| app_users : "assigned_to"
  notifications }o--|| app_users : "user_id"
  user_roadmaps }o--|| app_users : "user_id"
  employer_postings }o--|| accounts : "created_by_user_id"
  provider_connectors }o--|| providers : "provider_id"
  provider_connector_runs }o--|| provider_connectors : "connector_id"
  record_verifications }o--|| verification_runs : "run_id"
  course_attributes }o--|| courses : "course_id"
  course_listings }o--|| courses : "course_id"
  message_reactions }o--|| messages : "message_id"
  message_reactions }o--|| accounts : "reactor_id"
  profile_publications }o--|| accounts : "account_id"
  student_achievements }o--|| accounts : "account_id"
  employer_members }o--|| accounts : "employer_user_id"
  employer_members }o--|| accounts : "member_user_id"
  employer_members }o--|| accounts : "invited_by"
  employer_members }o--|| accounts : "removed_by"
  employer_invitations }o--|| accounts : "employer_user_id"
  employer_invitations }o--|| accounts : "invited_by"
  employer_invitations }o--|| accounts : "accepted_by"
  cv_files }o--|| accounts : "account_id"
```

## Versions and the plan

- [versions/](versions/) - V0 to V11, one folder per shape of the schema, each with a README naming its
  boundary commit, its table and column counts, and its diagram in four forms. [versions/INVENTORY.md](versions/INVENTORY.md)
  says how many versions there are, how many commits and issues sit behind each, and what design material
  landed alongside it.
- [planned-architecture/2026-11-02/](planned-architecture/2026-11-02/) - the planned architecture as it was drawn on 2 November 2026,
  recovered byte for byte, so the plan and the build can be read side by side. Its PDFs are dated 24 October
  and its sources were edited on 2 November and never re-rendered.

## Regenerating the diagrams

Each `.puml` file here is the source of truth; the `.svg`, `.png` and `.pdf` next to it are committed renders
so the images display on GitHub without a PlantUML server. Regenerate after editing a source:

```bash
# with PlantUML on the classpath, from this folder
java -jar plantuml.jar component.puml deployment.puml ingestion-sequence.puml erd.puml
```

The ERD is generated from the migration files in the order the migrator applies them, so it cannot drift
from the schema unless someone forgets to rerun the generator: `python3 tools/make-erd.py`. The Mermaid
view is cut from that same generated ERD by `python3 tools/make-mermaid-erd.py`, and the counts come from
`python3 tools/count-schema-objects.py`.

## What used to be here

The audits, briefs, specs and the to-build list that sat in this folder described work rather than the
system as built. They are in [../project/](../project/): the navigation audit, the target navigation, the
navigation brief, the server page-gating spec, the structural problems, what to build next, and the survey
of the tooling the ingestion design leans on ([../project/references.md](../project/references.md)).
Nothing about them was rewritten in the move.
