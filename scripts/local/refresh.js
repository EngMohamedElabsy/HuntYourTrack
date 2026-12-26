#!/usr/bin/env node
'use strict';
/**
 * The data refresh, on your own machine, in one command.
 *
 *   npm run refresh
 *
 * It runs the same sequence .github/workflows/daily-catalog-sync.yml runs on a
 * runner, in the same order, with the same checks, and it stops at the first step
 * that fails:
 *
 *   1  fetch    the three ingestion scripts, writing database/registry and frontend/data
 *   2  copy     the fetched tree aside, before anything reads it
 *   3  floor    the fetch has to clear database/registry/data-floor.json
 *   4  migrate  database/mysql, once each, recorded in schema_migrations
 *   5  seed     the database from what the fetch wrote
 *   6  export   frontend/data from the database
 *   7  diff     the fetch and the database must hold the same rows
 *   8  check    the shipped files must be what the database produces
 *   9  report   docs/project/DATA_RUN_REPORT.md, the page that explains the run
 *   10 counts   the count guard the deploy runs
 *
 * The copy is taken after the fetch and before the seed on purpose. Taken later it
 * would be the projection compared with itself, which is how a nightly run can
 * throw the harvest away and stay green.
 *
 * What this does not do: commit, push, or move the floor. --raise-floor moves the
 * floor to what this run produced, which is the one step the nightly takes only
 * when everything above is green and only in the same commit as the data.
 *
 * It needs MySQL and MongoDB answering. Either the compose stack
 * (`cp .env.example .env && docker compose up -d`, then wait for `docker compose ps`
 * to show all three healthy) or your own installs, pointed at by .env. The
 * preflight names the one that is missing instead of failing inside the fetch.
 *
 *   npm run refresh                 fetch, then the whole pipeline
 *   npm run refresh -- --reset      drop every table first, then the whole pipeline
 *   npm run refresh -- --skip-fetch run steps 3 to 10 on the tree as it stands
 *   npm run refresh -- --raise-floor  also move the floor to what this run shipped
 *   npm run refresh -- --pages=0      read every page, as the workflow does; default is 20 pages,
 *                                     which is about 2,000 course rows and is not the whole catalogue
 *
 * --reset is for a machine whose database holds rows the shipped files no longer
 * carry: the seed upserts, it does not delete, so a fetch that added rows and then
 * failed leaves the database ahead of the files and the count guard says so. It
 * drops every table, which also drops the accounts and applications a person made
 * on that machine; the catalogue itself comes back from the files.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isLoopback } = require('./loopback');

const ROOT = path.join(__dirname, '..', '..');
const NODE = process.execPath;
const argv = process.argv.slice(2);
const skipFetch = argv.includes('--skip-fetch');
const raiseFloor = argv.includes('--raise-floor');
const reset = argv.includes('--reset');
/* How much of the catalogue this run reads. 20 pages of 100 rows is about 2,000 course rows, which
 * is what a local walk has always fetched; 0 is every page, which is what the workflow runs
 * (daily-catalog-sync.yml uses --max-pages=0). The bound is printed before the fetch starts and
 * written into the run report, so nobody has to read this file to know what they are about to do -
 * on 21 December the bound was hardcoded here and the doc claimed the workflow was bounded too,
 * which is how "the nightly only reads a slice" became a belief. */
const PAGES_ARG = argv.find((a) => a.startsWith('--pages='));
const PAGES = PAGES_ARG ? Number(PAGES_ARG.slice('--pages='.length)) : 20;
if (!Number.isInteger(PAGES) || PAGES < 0) {
  console.error(`--pages must be a whole number of pages, 0 for every page; got ${JSON.stringify(PAGES_ARG)}`);
  process.exit(2);
}
const pageBound = PAGES === 0 ? 'every page (unlimited)' : `${PAGES} page(s), about ${(PAGES * 100).toLocaleString()} course rows`;
process.env.HYT_FETCH_PAGES = String(PAGES);

if (argv.includes('--help') || argv.includes('-h')) {
  console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^[\s\S]*?\/\*\*/, ''));
  process.exit(0);
}

const say = (line = '') => console.log(line);
const started = Date.now();
const results = [];

function step(name, what, args) {
  say('');
  say(`=== ${name}: ${what}`);
  say(`    $ node ${args.join(' ')}`);
  const began = Date.now();
  const out = spawnSync(NODE, args, { cwd: ROOT, stdio: 'inherit', env: process.env });
  const seconds = ((Date.now() - began) / 1000).toFixed(1);
  const code = out.status === null ? `signal ${out.signal}` : out.status;
  results.push({ name, code, seconds });
  if (out.status !== 0) {
    say('');
    say(`FAILED at ${name} after ${seconds}s (exit ${code}). Nothing after this step ran.`);
    summary(false);
    process.exit(1);
  }
}

function summary(ok) {
  say('');
  say(`--- ${ok ? 'every step passed' : 'stopped early'} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  for (const r of results) say(`    ${r.code === 0 ? 'ok  ' : 'FAIL'} ${r.name.padEnd(8)} ${r.seconds}s`);
  const dirty = spawnSync('git', ['status', '--porcelain', 'database/registry', 'frontend/data', 'docs/project/DATA_RUN_REPORT.md'], { cwd: ROOT, encoding: 'utf8' });
  const lines = String(dirty.stdout || '').trim().split('\n').filter(Boolean);
  say(`    the run changed ${lines.length} tracked file(s) under database/registry, frontend/data and docs`);
  if (lines.length && lines.length <= 12) for (const l of lines) say(`      ${l}`);
  else if (lines.length) say(`      ${lines.slice(0, 12).join('\n      ')}\n      ...`);
}

async function preflight() {
  const env = require(path.join(ROOT, 'backend', 'config', 'env'));
  say(`preflight: MySQL ${env.mysql.host}:${env.mysql.port}/${env.mysql.database}, MongoDB ${env.mongo.uri}`);
  let mysqlVersion = null;
  try {
    const mysql = require('mysql2/promise');
    const conn = await mysql.createConnection({
      host: env.mysql.host, port: env.mysql.port, user: env.mysql.user,
      password: env.mysql.password, database: env.mysql.database, connectTimeout: 5000,
      // loopback only: see the note in test-databases.js. A remote host uses TLS or a trusted key.
      allowPublicKeyRetrieval: isLoopback(env.mysql.host),
    });
    const [rows] = await conn.query('SELECT VERSION() AS v');
    mysqlVersion = rows[0].v;
    await conn.end();
    say(`  MySQL answers: ${mysqlVersion}`);
  } catch (err) {
    say(`  MySQL does not answer: ${err.message}`);
  }
  let mongoVersion = null;
  try {
    const { MongoClient } = require('mongodb');
    const client = new MongoClient(env.mongo.uri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    const info = await client.db(env.mongo.db).admin().command({ buildInfo: 1 });
    mongoVersion = info.version;
    await client.close();
    say(`  MongoDB answers: ${mongoVersion}`);
  } catch (err) {
    say(`  MongoDB does not answer: ${err.message}`);
  }
  if (!mysqlVersion || !mongoVersion) {
    say('');
    say('Both databases have to answer before a refresh can mean anything.');
    say('  with Docker:  cp .env.example .env && docker compose up -d');
    say('                docker compose ps          # wait until all three are healthy');
    say('  without:      start your own MySQL 8 and MongoDB 7, then set MYSQL_* and MONGO_URI in .env');
    say('  then:         npm run refresh');
    process.exit(2);
  }
  return { mysqlVersion, mongoVersion };
}

async function main() {
  const versions = await preflight();
  const fetched = path.join(os.tmpdir(), 'hyt-fetched');

  if (!skipFetch) {
    say('');
    say(`=== fetch bound: ${pageBound}`);
    say('    the workflow runs --max-pages=0; this is the local bound, and --pages=0 removes it');
    step('fetch', 'the three ingestion scripts', ['scripts/ingestion/reverse-api-ingestion.js', `--max-pages=${PAGES}`]);
    step('fetch', 'the live jobs boards', ['scripts/ingestion/ats-jobs-ingestion.js']);
    step('fetch', 'the provider catalogues', ['scripts/ingestion/run-providers.js', '--concurrency=4']);
    say('');
    say('=== copy: the fetched tree aside, before the seed reads it');
    fs.rmSync(fetched, { recursive: true, force: true });
    fs.cpSync(path.join(ROOT, 'frontend', 'data'), fetched, { recursive: true });
    const copied = spawnSync('find', [fetched, '-name', '*.json'], { encoding: 'utf8' });
    say(`    copied ${String(copied.stdout || '').trim().split('\n').filter(Boolean).length} file(s) to ${fetched}`);
  } else {
    say('');
    say('=== copy: skipped with --skip-fetch, so the diff compares frontend/data with itself');
  }

  step('floor', 'the fetch has to clear the recorded floor', ['scripts/ci/data-floor.js', '--no-loss']);
  // --drop asks for the database name back before it empties anything. This run is not a terminal,
  // and the person running it already typed --reset, so the name it passes is the one the child
  // reads from the same environment: MYSQL_DB, which is what the drop would target anyway.
  step('migrate', reset ? 'the schema, on a dropped database' : 'the schema', reset ? ['backend/db/migrate.js', '--drop', '--confirm-drop', String(process.env.MYSQL_DB || 'huntyourtrack')] : ['backend/db/migrate.js']);
  step('seed', 'the database from what the fetch wrote', ['backend/seed/seed.js']);
  step('export', 'frontend/data from the database', ['scripts/export/frontend-data.js']);
  if (!skipFetch) {
    step('diff', 'the fetch and the database must agree', [
      'scripts/ci/data-diff.js', '--fetched', fetched, '--shipped', path.join(ROOT, 'frontend', 'data'),
      '--allow', 'counts.json', '--identities', '--allow-removed', 'database/registry/course-corrections.json',
    ]);
  }
  // The course shards are shipped data built from the catalogue, so a run that changes a field on a
  // course has to rebuild them in the same pass. Nothing else in this sequence does, and the shard
  // test fails on a tree where they lag.
  step('shards', 'the course shards from the catalogue the run just exported', ['scripts/build/course-shards.js']);
  step('check', 'the shipped files must be what the database produces', ['scripts/export/frontend-data.js', '--check']);
  step('report', 'docs/project/DATA_RUN_REPORT.md', ['scripts/ci/run-report.js']);
  step('counts', 'the count guard the deploy runs', ['scripts/ci/verify-data-counts.js']);
  if (raiseFloor) step('floor', 'raise the floor to what this run shipped', ['scripts/ci/data-floor.js', '--raise']);

  summary(true);
  say(`    MySQL ${versions.mysqlVersion}, MongoDB ${versions.mongoVersion}`);
  say('    nothing was committed and nothing was pushed: the diff above is what a person reviews');
}

main().catch((err) => {
  say('');
  say(`FAILED: ${err.message}`);
  summary(false);
  process.exit(1);
});
