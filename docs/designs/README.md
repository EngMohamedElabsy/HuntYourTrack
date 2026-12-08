# Designs

The structural diagrams (components, deployment, ingestion sequence, database) live in
[../architecture/README.md](../architecture/README.md), because they have to match the code and the ERD
is generated from it. This page holds the product-side models: who uses the system, what the domain
objects are, and which states those objects move through.

## 1. Actors and use cases

```mermaid
flowchart LR
    subgraph actors["Actors"]
        S(("Student"))
        E(("Employer"))
        A(("Admin"))
    end
    subgraph platform["HuntYourTrack"]
        U1(["Browse and search the catalogue"])
        U2(["Filter by track, provider, region, price"])
        U3(["Save an item, follow a provider or track"])
        U4(["Apply to a course, internship or job"])
        U5(["Upload a CV and read the keyword match"])
        U6(["Keep a roadmap per track"])
        U7(["Post an opportunity"])
        U8(["Read the applications to a posting"])
        U9(["Approve or revoke a posting"])
        U10(["Moderate a report"])
        U11(["Manage accounts and admin scopes"])
        U12(["Sign in, sign up, edit profile"])
    end
    S --> U1
    S --> U2
    S --> U3
    S --> U4
    S --> U5
    S --> U6
    S --> U12
    E --> U7
    E --> U8
    E --> U12
    A --> U9
    A --> U10
    A --> U11
    A --> U12
```

Each use case maps to an endpoint that exists: the catalogue routes (`/courses`, `/providers`,
`/tracks`, `/search`), the social routes (`/saves`, `/follows`, `/saved-searches`, `/notifications`),
the application routes (`/applications`), the CV routes (`/cv/analyze`, `/cv/parse-keywords`,
`/cv/ats-keywords`, `/cv/generate`), the roadmap routes, the posting routes (`/opportunities`,
`/approvals`), the trust routes (`/reports`, `/moderation/queue`, `/moderation/:id/decision`) and the
admin routes.

## 2. Domain model

The classes below are the tables that carry product meaning. `app_users` is the account for all three
roles, and the role column decides which workspace the account lands in.

```mermaid
classDiagram
    class app_users {
        +bigint id
        +char uuid
        +varchar email
        +varchar password_hash
        +varchar full_name
        +enum role
        +varchar faculty
        +tinyint email_verified
    }
    class providers {
        +bigint id
        +varchar slug
        +varchar name
        +enum type
        +varchar country
        +tinyint has_courses
        +int course_count
        +enum status
    }
    class courses {
        +bigint id
        +varchar external_id
        +varchar title
        +bigint provider_id
        +varchar track
        +varchar level
        +tinyint is_free
        +varchar enrollment_url
        +tinyint stale
    }
    class internships {
        +bigint id
        +varchar external_id
        +varchar title
        +varchar org_name
        +varchar discipline
        +date deadline
        +varchar stipend
        +tinyint verified
        +tinyint stale
    }
    class jobs {
        +bigint id
        +varchar external_id
        +varchar title
        +varchar company
        +varchar country
        +tinyint remote
        +varchar salary_range
        +varchar apply_url
        +tinyint stale
    }
    class applications {
        +bigint id
        +bigint user_id
        +enum target_type
        +bigint course_id
        +bigint internship_id
        +bigint job_id
        +enum status
        +datetime submitted_at
    }
    class employer_postings {
        +bigint id
        +varchar posting_id
        +bigint employer_user_id
        +varchar title
        +date deadline
        +enum status
        +bigint decided_by
    }
    class course_completions {
        +bigint id
        +bigint user_id
        +bigint course_id
        +enum verification_type
        +varchar evidence_url
        +enum status
    }
    class saved_items {
        +bigint id
        +bigint user_id
        +enum item_type
        +varchar target_key
    }
    class follows {
        +bigint id
        +bigint user_id
        +enum entity_type
        +varchar target_key
    }
    class user_roadmaps {
        +bigint id
        +bigint user_id
        +varchar track
        +json payload
    }
    class message_threads {
        +char id
        +varchar subject
        +enum category
        +enum routed_to
        +enum status
        +int message_count
    }
    class messages {
        +bigint id
        +char thread_id
        +bigint sender_id
        +enum sender_role
        +text body
        +datetime read_at
    }
    class reports {
        +bigint id
        +bigint reporter_id
        +enum entity_type
        +varchar entity_id
        +varchar reason
        +enum status
    }
    class moderation_queue {
        +bigint id
        +bigint report_id
        +enum target_type
        +enum action
        +enum state
        +tinyint priority
    }

    providers "1" --> "0..*" courses : lists
    app_users "1" --> "0..*" applications : submits
    courses "0..1" <-- "0..*" applications : target
    internships "0..1" <-- "0..*" applications : target
    jobs "0..1" <-- "0..*" applications : target
    app_users "1" --> "0..*" employer_postings : writes
    app_users "1" --> "0..*" course_completions : verifies
    courses "1" --> "0..*" course_completions : proved by
    app_users "1" --> "0..*" saved_items : saves
    app_users "1" --> "0..*" follows : follows
    app_users "1" --> "0..*" user_roadmaps : keeps
    app_users "1" --> "0..*" messages : writes
    message_threads "1" --> "0..*" messages : holds
    reports "1" --> "0..1" moderation_queue : opens
```

The generated ERD in [../architecture/erd.puml](../architecture/erd.puml) is the complete picture,
including the join tables (`course_skills`, `internship_skills`, `job_skills`), the trust and admin
tables, and the 8 first-generation tables.

## 3. State machines

**Employer posting.** A posting is written by an employer and is invisible to students until an admin
decides. The decision vocabulary is the one the employer and admin pages use.

```mermaid
stateDiagram-v2
    [*] --> pending : employer posts
    pending --> approved_once : admin approves this posting
    pending --> approved_permanent : admin approves the employer
    pending --> revoked : admin refuses
    approved_once --> revoked : admin takes it back
    approved_permanent --> revoked : admin takes it back
    revoked --> [*]
```

**Application.** One row per account per target, with the target type deciding which foreign key is set.

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> submitted
    submitted --> in_review
    in_review --> accepted
    in_review --> rejected
    submitted --> withdrawn
    in_review --> withdrawn
    accepted --> [*]
    rejected --> [*]
    withdrawn --> [*]
```

**Course completion.** A completion claim needs evidence, and an admin or a rule accepts it.

```mermaid
stateDiagram-v2
    [*] --> pending : student submits evidence
    pending --> verified : evidence accepted
    pending --> rejected : evidence refused
    verified --> [*]
    rejected --> [*]
```

**Catalogue rows.** The collector never deletes a row it stopped seeing. It marks it stale, so a
provider that answers 503 for a night does not erase its catalogue.

```mermaid
stateDiagram-v2
    [*] --> live : fetched and verified
    live --> stale : absent from the dataset
    stale --> live : seen again
    live --> [*] : pruned when a deadline has passed
```

## 4. CV analysis, end to end

The CV feature is deterministic: the same text always produces the same profile and the same order,
which is what makes the result explainable. No model provider is called.

```mermaid
sequenceDiagram
    autonumber
    actor Student
    participant Page as frontend/pages/cv.html
    participant API as POST /api/v1/cv/analyze
    participant Text as backend/cv/text.js
    participant Match as backend/cv/match.js
    participant Source as backend/cv/source.js
    participant Store as lite store or MySQL

    Student->>Page: drop a PDF or DOCX
    Page->>API: multipart upload
    API->>Text: extract text (pdf-parse, mammoth)
    Text-->>API: plain text
    API->>Source: catalogue rows
    Source->>Store: courses, internships, jobs, skills
    Store-->>Source: rows in the shared shape
    Source-->>API: skill vocabulary and postings
    API->>Match: score text against the vocabulary
    Match-->>API: detected skills, score, ranked postings with reasons
    API-->>Page: profile, score, matches
    Page-->>Student: skills found, missing skills, postings that fit
```

## 5. Where the structural diagrams are

- Components: [../architecture/component.puml](../architecture/component.puml)
- Deployment: [../architecture/deployment.puml](../architecture/deployment.puml)
- One ingestion run: [../architecture/ingestion-sequence.puml](../architecture/ingestion-sequence.puml)
- Database: [../architecture/erd.puml](../architecture/erd.puml)
