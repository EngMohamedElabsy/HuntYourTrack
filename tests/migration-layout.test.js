'use strict';
/*
 * The layout of database/mysql, and the one property that makes moving it safe.
 *
 * `schema_migrations` records the file NAME of every migration a database has run. The schema was
 * reorganised into role folders on 2026-12-13 by moving files and changing nothing else, so every
 * database that had already run them still answers to their names and applies nothing. That is
 * only true while two rules hold, and this file is what holds them:
 *
 *   1. No migration is ever renamed. The frozen list below is the set of names every database
 *      already carries; a name that disappears from it is a migration that would be applied a
 *      second time against live data.
 *   2. The order is the manifest's list, and the first 46 entries are the order the old runner
 *      produced. Re-sorting by folder would replay a different history on a fresh database.
 *
 * The rest is the taxonomy: every migration sits in a role folder, every table has exactly one
 * owner in tables.json, and each folder's README names the files it holds, so the order and the
 * ownership are written down where a person reading the folder will find them.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SQL = path.join(ROOT, 'database', 'mysql');
const { loadPlan, appliedButMissing } = require('../backend/db/migration-plan');

/** The names every database has already recorded, in the order the old runner applied them. */
const FROZEN = [
  ['core', '001_users_rbac.sql'],
  ['student', '002_student_profiles.sql'],
  ['core', '003_sessions.sql'],
  ['student', '004_applications.sql'],
  ['provider', '005_courses_catalog.sql'],
  ['core', '001_schema.sql'],
  ['provider', '002_course_visibility.sql'],
  ['employer', '003_widen_internship_location.sql'],
  ['core', '004_stale_flags.sql'],
  ['provider', '005_provider_coverage_source.sql'],
  ['provider', '006_widen_url_columns.sql'],
  ['student', '007_user_roadmaps.sql'],
  ['provider', '008_shape_parity.sql'],
  ['provider', '009_widen_course_ids.sql'],
  ['employer', '010_employer_postings.sql'],
  ['provider', '011_provider_connectors.sql'],
  ['provider', '012_connector_sources.sql'],
  ['admin', '013_record_verifications.sql'],
  ['student', '014_verifications_for_app_users.sql'],
  ['admin', '015_service_actions.sql'],
  ['student', '015_skill_index.sql'],
  ['core', '016_accounts.sql'],
  ['provider', '017_catalogue_spine.sql'],
  ['provider', '018_description_provenance.sql'],
  ['employer', '019_widen_job_location.sql'],
  ['provider', '020_connector_board_identity.sql'],
  ['employer', '021_job_description_shard.sql'],
  ['employer', '022_job_labels.sql'],
  ['provider', '023_connector_feed_kind.sql'],
  ['employer', '024_job_last_seen.sql'],
  ['admin', '025_account_status.sql'],
  ['core', '025_password_resets.sql'],
  ['core', '026_avatar_mediumtext.sql'],
  ['student', '027_application_posting_target.sql'],
  ['student', '028_application_target_unique.sql'],
  ['student', '029_legacy_posting_applications.sql'],
  ['provider', '030_provider_accounts.sql'],
  ['core', '031_app_users_view_keeps_status.sql'],
  ['admin', '032_admin_hierarchy.sql'],
  ['core', '033_thread_pair.sql'],
  ['core', '034_platform_thread_key.sql'],
  ['admin', '035_report_thread.sql'],
  ['employer', '036_resubmitted_at.sql'],
  ['core', '037_message_reply_and_reaction.sql'],
  ['student', '038_profile_publications.sql'],
  ['student', '039_student_achievements.sql'],
  ['provider', '040_provider_connector_duplicate_index.sql'],
  ['student', '041_follow_label.sql'],
  ['student', '043_profile_publications_replaced_by.sql'],
];

const manifest = JSON.parse(fs.readFileSync(path.join(SQL, 'manifest.json'), 'utf8'));

test('the manifest is the order, and it still starts with the history every database already ran', () => {
  const plan = loadPlan(SQL);
  const frozen = FROZEN.map(([folder, file]) => `${folder}/${file}`);
  const listed = plan.map((p) => `${p.folder}/${p.file}`);
  assert.deepEqual(
    listed.slice(0, frozen.length),
    frozen,
    'the first entries are the migrations already applied everywhere, in the order they ran; ' +
      'a new migration is appended after them, never inserted among them'
  );
  assert.equal(plan.length, listed.length);
  plan.forEach((entry, index) => assert.equal(entry.seq, index + 1, `seq must be 1..n: ${entry.file}`));
});

test('every migration that has already run keeps its name', () => {
  const names = new Set(manifest.migrations.map((m) => m.file));
  const missing = FROZEN.map(([, file]) => file).filter((file) => !names.has(file));
  assert.deepEqual(
    missing,
    [],
    'these names are recorded in schema_migrations on every existing database. A rename makes the ' +
      'migration look new and applies it a second time, so the name stays and the folder moves'
  );
});

test('no migration is listed twice, and no .sql file is left outside a role folder', () => {
  const seen = new Map();
  for (const entry of manifest.migrations) {
    assert.equal(seen.has(entry.file), false, `${entry.file} is listed twice`);
    seen.set(entry.file, entry.seq);
  }
  const strays = fs.readdirSync(SQL).filter((f) => f.endsWith('.sql'));
  assert.deepEqual(strays, [], 'a migration at the root of database/mysql belongs to a role folder');
  for (const folder of manifest.folders) {
    assert.ok(fs.existsSync(path.join(SQL, folder)), `${folder}/ must exist`);
  }
});

test('every migration on disk is in the manifest, so nothing is silently never run', () => {
  const listed = new Set(manifest.migrations.map((m) => `${m.folder}/${m.file}`));
  for (const folder of manifest.folders) {
    for (const name of fs.readdirSync(path.join(SQL, folder))) {
      if (!name.endsWith('.sql')) continue;
      assert.ok(listed.has(`${folder}/${name}`), `${folder}/${name} is on disk but not in manifest.json`);
    }
  }
});

test('each role folder names its own migrations and its own order in its README', () => {
  for (const folder of manifest.folders) {
    const readme = fs.readFileSync(path.join(SQL, folder, 'README.md'), 'utf8');
    const mine = manifest.migrations.filter((m) => m.folder === folder);
    assert.ok(mine.length > 0, `${folder}/ holds no migration`);
    for (const entry of mine) {
      assert.ok(readme.includes(entry.file), `${folder}/README.md does not mention ${entry.file}`);
      assert.ok(
        new RegExp(`\\|\\s*${entry.seq}\\s*\\|\\s*\`${entry.file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\``).test(readme),
        `${folder}/README.md lists ${entry.file} without its run position ${entry.seq}`
      );
    }
  }
});

test('every table and view the migrations create has exactly one owning folder', () => {
  // The objects a database ends up holding, read out of the migrations in run order: a table or
  // view that is created, renamed or dropped along the way lands where the last statement puts it.
  const created = new Set();
  for (const entry of manifest.migrations) {
    const sql = fs
      .readFileSync(path.join(SQL, entry.folder, entry.file), 'utf8')
      .replace(/^\s*--.*$/gm, '');
    for (const statement of sql.split(';')) {
      const make = /^\s*CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(\w+)`?/i.exec(statement)
        || /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\s+`?(\w+)`?/i.exec(statement);
      if (make) created.add(make[1]);
      const rename = /^\s*RENAME\s+TABLE\s+`?\w+`?\s+TO\s+`?(\w+)`?/i.exec(statement);
      if (rename) created.add(rename[1]);
      const drop = /^\s*DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?`?(\w+)`?/i.exec(statement);
      if (drop) created.delete(drop[1]);
    }
  }
  // `users` and `app_users` are created as a table and later re-created as views over `accounts`;
  // the name is one object either way, which is why the set is by name.
  const owners = JSON.parse(fs.readFileSync(path.join(SQL, 'tables.json'), 'utf8')).tables;
  const claimed = new Map();
  for (const [folder, names] of Object.entries(owners)) {
    assert.ok(manifest.folders.includes(folder), `tables.json names a folder the manifest does not: ${folder}`);
    for (const name of names) {
      assert.equal(claimed.has(name), false, `${name} is owned by both ${claimed.get(name)} and ${folder}`);
      claimed.set(name, folder);
    }
  }
  const unowned = [...created].filter((name) => !claimed.has(name)).sort();
  // schema_migrations is written by backend/db/migrate.js itself, not by a migration, so it is
  // the one name tables.json owns that no file creates.
  const invented = [...claimed.keys()].filter((name) => name !== 'schema_migrations' && !created.has(name)).sort();
  assert.deepEqual(unowned, [], 'the migrations create these and no folder owns them');
  assert.deepEqual(invented, [], 'tables.json owns these and the migrations do not create them');
});

test('the runner refuses a manifest that disagrees with the folders', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-manifest-'));
  try {
    fs.mkdirSync(path.join(dir, 'core'));
    fs.writeFileSync(path.join(dir, 'core', '001_a.sql'), 'SELECT 1;\n');
    fs.writeFileSync(path.join(dir, 'core', '002_orphan.sql'), 'SELECT 1;\n');
    fs.writeFileSync(
      path.join(dir, 'manifest.json'),
      JSON.stringify({ version: 1, folders: ['core'], migrations: [{ seq: 1, folder: 'core', file: '001_a.sql' }] })
    );
    assert.throws(() => loadPlan(dir), /002_orphan\.sql is not in the manifest/, 'an unlisted file would never run');

    fs.writeFileSync(
      path.join(dir, 'manifest.json'),
      JSON.stringify({
        version: 1,
        folders: ['core'],
        migrations: [
          { seq: 1, folder: 'core', file: '001_a.sql' },
          { seq: 2, folder: 'core', file: '002_orphan.sql' },
          { seq: 3, folder: 'core', file: '001_a.sql' },
        ],
      })
    );
    assert.throws(() => loadPlan(dir), /listed twice/, 'one name, one identity');

    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ version: 1, folders: ['core'], migrations: [{ seq: 1, folder: 'core', file: '009_gone.sql' }] }));
    assert.throws(() => loadPlan(dir), /not on disk/, 'an entry with no file is not a migration');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a recorded name with no file is reported, not re-applied', () => {
  const plan = loadPlan(SQL);
  const orphans = appliedButMissing(new Set(['039_student_achievements.sql', 'old_name_that_moved.sql']), plan);
  assert.deepEqual(orphans, ['old_name_that_moved.sql']);
});

/* A migration that adds a column without a guard cannot be run against a database that already
 * holds it, and it fails with "Duplicate column name", which says nothing about which file did it.
 * 041_follow_label.sql was exactly that and it cost a run at 6am. MySQL 8 has no
 * ADD COLUMN IF NOT EXISTS, so the shape is a lookup in information_schema followed by a prepared
 * ALTER (see 041, 040 and 043).
 *
 * The files below predate the rule. They are not rewritten here: several of them are not
 * re-runnable for reasons a column guard cannot fix (016 renames tables, 029 moves rows), so a
 * guard would buy the look of idempotency without the property. The list is the ratchet: it can
 * only shrink, and a NEW migration that adds a column without a guard fails this test. */
const UNGUARDED_COLUMN_ADDS_FROM_BEFORE = [
  'admin/025_account_status.sql',
  'admin/032_admin_hierarchy.sql',
  'admin/035_report_thread.sql',
  'core/016_accounts.sql',
  'core/033_thread_pair.sql',
  'core/037_message_reply_and_reaction.sql',
  'employer/021_job_description_shard.sql',
  'employer/022_job_labels.sql',
  'employer/024_job_last_seen.sql',
  'employer/036_resubmitted_at.sql',
  'provider/002_course_visibility.sql',
  'provider/005_provider_coverage_source.sql',
  'provider/008_shape_parity.sql',
  'provider/017_catalogue_spine.sql',
  'provider/018_description_provenance.sql',
  'provider/023_connector_feed_kind.sql',
  'provider/030_provider_accounts.sql',
  'student/027_application_posting_target.sql',
  'student/028_application_target_unique.sql',
];

test('a new migration that adds a column carries the information_schema guard', () => {
  const unguarded = [];
  for (const entry of manifest.migrations) {
    const key = `${entry.folder}/${entry.file}`;
    const sql = fs.readFileSync(path.join(SQL, entry.folder, entry.file), 'utf8').replace(/^\s*--.*$/gm, '');
    if (!/ADD\s+COLUMN/i.test(sql)) continue;
    if (/information_schema/i.test(sql)) continue;
    if (UNGUARDED_COLUMN_ADDS_FROM_BEFORE.includes(key)) continue;
    unguarded.push(key);
  }
  assert.deepEqual(
    unguarded,
    [],
    'these add a column with no information_schema guard, so a database that already holds the column ' +
      'cannot run them: guard the ALTER the way 041_follow_label.sql does'
  );
});

test('the files exempted from that rule still exist, so the list cannot rot', () => {
  const listed = new Set(manifest.migrations.map((m) => `${m.folder}/${m.file}`));
  const gone = UNGUARDED_COLUMN_ADDS_FROM_BEFORE.filter((key) => !listed.has(key));
  assert.deepEqual(gone, [], 'an exempted file is no longer in the manifest; drop it from the list');
});
