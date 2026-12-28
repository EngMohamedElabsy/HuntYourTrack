# seed — rows a person needs to look at the product with

Not migrations. Everything here is data, and every file in it is re-runnable: it matches rows by
their own keys and leaves anything it does not own alone.

| File | What it writes |
| --- | --- |
| `demo-students.sql` | Three student seats for design review: one full account, one that stops half way, one that holds nothing. |

```sh
mysql -h 127.0.0.1 -P 3306 -u hyt_app -p huntyourtrack < database/seed/demo-students.sql
```

Run it against a database that has been migrated (`npm run migrate`) and seeded with the catalogue
(`npm run seed`), because every save and application points at a real row in `courses`,
`internships` or `jobs` by its stable `external_id`. Each file ends with the queries that read its
own rows back, so what it wrote is checked against the tables rather than against the file.

## What `demo-students.sql` refuses to get wrong

It runs on trees of different ages, so it checks the schema it is given instead of assuming the
newest one:

- **Achievements.** `student_achievements` arrived in `039_student_achievements.sql` and its dates
  in `045_achievement_dates_and_hours.sql`. With both, the two rows are written with dates and
  hours; with only the table, without them; with neither, the block is skipped and one line says
  so. The file always finishes, and the line says which of the three happened - a person reading
  the output at 08:30 should never have to guess whether the seed worked.
- **The seats' roles.** Every seat the file owns is written as an active `student` on every run, so
  a role that drifted is put back rather than kept. The file then asserts it and **stops** if a
  seat is not an active student, if the empty seat has a profile row or a faculty, if the partial
  seat has a CV or a saved roadmap, or if the full seat is missing its CV, roadmap, saves,
  applications or achievements.
- **Seats it does not own.** This `demo-students.sql` fixture only writes its three student fixtures. The separate
  `npm run seed` creates `student@`, `employer@`, `provider@` and, outside production, the demo
  administrator `admin@huntyourtrack.local`. It skips that published-password admin when
  `NODE_ENV=production`; the Docker Compose entrypoint then calls `scripts/admin/ensure-admin.js`, which
  creates the account configured by `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` (`youssef.kamal@example.com`
  with `.env.example`). This SQL fixture leaves those seats alone and reports role mismatches.

The demo seats the ordinary seed creates (`student@`, `employer@`, `provider@`) are not touched by
anything here.
