# provider — the catalogue, and the people who publish it

This is the folder that changes most. The provider registry is settled: a provider is an
organisation with a page, a type and a country, and it is done. What moves is the catalogue — the
courses, their skills, their listings, their Arabic mirror — and the connector registry that says
how each provider's courses can be read.

## What belongs here

- **Providers.** `providers`, and the connector registry that reads them: `provider_connectors`
  (one row per provider, or per employer board), `provider_connector_runs`, `connector_sources`.
- **The catalogue.** `courses` and everything that hangs off a course: `course_skills`,
  `course_attributes`, `course_listings`, `course_completions`, the Arabic mirror
  `arabic_courses`, and the shipped 80-skill index `skill_index`.
- **The first-generation catalogue tables.** `courses_catalog` is still created because the legacy
  router reads it; a fresh install leaves it empty.
- **The provider account.** `030_provider_accounts.sql` adds the fourth role to `accounts`. The
  account table itself is `core/`'s; this file is the provider's half of it.

## Its migrations, in run order

The order below is the order `../manifest.json` gives them, which is the order they ran in.

| seq | file | what it does |
| --- | --- | --- |
| 5 | `005_courses_catalog.sql` | first generation: `courses_catalog`, enrolments, completion verifications |
| 7 | `002_course_visibility.sql` | moderation can hide a course without deleting it |
| 10 | `005_provider_coverage_source.sql` | marks the 45 providers reached through a platform partner |
| 11 | `006_widen_url_columns.sql` | widens the URL columns — courses, internships, jobs, providers in one pass |
| 13 | `008_shape_parity.sql` | makes the relational rows a faithful projection of the shipped dataset |
| 14 | `009_widen_course_ids.sql` | course ids run past 64 characters |
| 16 | `011_provider_connectors.sql` | the connector registry: one row per provider, one per attempt |
| 17 | `012_connector_sources.sql` | one row per source, because a source is what has terms |
| 23 | `017_catalogue_spine.sql` | the columns the catalogue needs before it can be rebuilt from here |
| 24 | `018_description_provenance.sql` | where a description came from, as far as the data can prove |
| 26 | `020_connector_board_identity.sql` | a connector row is one employer's board, keyed by the employer |
| 29 | `023_connector_feed_kind.sql` | a connector says which kind of jobs source it is |
| 37 | `030_provider_accounts.sql` | the fourth role: the account a provider signs in with |
| 47 | `040_provider_connector_duplicate_index.sql` | drops the second copy of the one-connector-per-provider key |
| 76 | `041_opportunity_visibility.sql` | the visibility state courses already had, for jobs and internships: a retired row is hidden, not deleted |

## Tables it owns

`providers`, `provider_connectors`, `provider_connector_runs`, `connector_sources`, `courses`,
`course_skills`, `course_attributes`, `course_listings`, `course_completions`, `arabic_courses`,
`skill_index`, `courses_catalog`.
