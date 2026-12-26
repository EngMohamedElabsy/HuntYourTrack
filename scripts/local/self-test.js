'use strict';
/**
 * HuntYourTrack self-test.
 *
 *   npm run self-test
 *
 * Answers one question: is this installation actually working, and which layer is
 * broken when it is not. It prints a line per check, names the host it reached,
 * and ends with the three commands that start the stack.
 *
 * Exit code 0 when every hard check passed, 1 when one failed. A check that the
 * current mode cannot perform (databases in lite mode) prints "--" and is not a
 * failure.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { loadPlan } = require('../../backend/db/migration-plan');

const ROOT = path.join(__dirname, '..', '..');
const env = require('../../backend/config/env');
const { createApp } = require('../../backend/app');
const { resolveMode } = require('../../backend/mode');
const { explainDatabaseFailure, mongoUser } = require('../../backend/db/explain');
const { describeEndpoint } = require('../../backend/lib/log-endpoint');

const DATA_DIR = env.dataDir;
const DATASET_FILES = [
  'courses-catalog.json', 'providers.json', 'provider-courses.json', 'opportunities.json',
  'jobs-live.json', 'provider-logos.json', 'tracks-hierarchy.json', 'courses-arabic.json',
  'provider-coverage.json', 'counts.json', 'skill-courses.json', 'country-courses.json',
  'providers-first.json', 'providers-registry.json', 'track-ladders.json', 'constellation.json',
  'earth-pins.json', 'earth-landmask.json',
];
const DERIVED_FROM_DB = new Set([
  'courses-catalog.json', 'providers.json', 'provider-courses.json', 'opportunities.json',
  'jobs-live.json', 'provider-logos.json', 'tracks-hierarchy.json', 'courses-arabic.json',
  'counts.json', 'skill-courses.json', 'country-courses.json', 'providers-first.json',
]);

const failures = [];
const skipped = [];
const out = (line = '') => process.stdout.write(`${line}\n`);
const ok = (label, detail) => out(`  ok   ${label}${detail ? `  ${detail}` : ''}`);
const bad = (label, detail) => {
  failures.push(label);
  out(`  !!   ${label}${detail ? `  ${detail}` : ''}`);
};
const skip = (label, detail) => {
  skipped.push(label);
  out(`  --   ${label}${detail ? `  ${detail}` : ''}`);
};

function fmtMs(ms) {
  return `${ms} ms`;
}

function truncate(value, max = 160) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text === undefined) return String(value);
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

/** the first place two parsed JSON documents disagree, as a readable path */
function firstDifference(file, api, at = '') {
  const isObj = (v) => v && typeof v === 'object';
  if (!isObj(file) || !isObj(api)) {
    return file === api ? null : `${at || '<root>'}: file ${truncate(file)} vs api ${truncate(api)}`;
  }
  if (Array.isArray(file) !== Array.isArray(api)) {
    return `${at || '<root>'}: file is ${Array.isArray(file) ? 'an array' : 'an object'}, api is ${Array.isArray(api) ? 'an array' : 'an object'}`;
  }
  if (Array.isArray(file)) {
    if (file.length !== api.length) return `${at}.length: file ${file.length} vs api ${api.length}`;
    for (let i = 0; i < file.length; i += 1) {
      const diff = firstDifference(file[i], api[i], `${at}[${i}]`);
      if (diff) return diff;
    }
    return null;
  }
  const fileKeys = Object.keys(file);
  const apiKeys = Object.keys(api);
  if (fileKeys.join(',') !== apiKeys.join(',')) {
    const missing = fileKeys.filter((k) => !apiKeys.includes(k));
    const extra = apiKeys.filter((k) => !fileKeys.includes(k));
    if (missing.length || extra.length) {
      return `${at || '<root>'}: keys differ (api missing ${truncate(missing)}, api extra ${truncate(extra)})`;
    }
    return `${at || '<root>'}: key order differs (file ${truncate(fileKeys)} vs api ${truncate(apiKeys)})`;
  }
  for (const key of fileKeys) {
    const diff = firstDifference(file[key], api[key], at ? `${at}.${key}` : key);
    if (diff) return diff;
  }
  return null;
}

async function main() {
  const started = Date.now();
  const { mode, reason } = await resolveMode();

  out('');
  out('HuntYourTrack self-test');
  out('=======================');

  /* ------------------------------------------------------------------ 1 */
  out('');
  out('[1/7] this process');
  ok('node', `${process.version} (${process.platform})`);
  ok('project', ROOT);
  ok('mode', `${mode} — ${reason}`);
  ok('mysql target', `${env.mysql.host}:${env.mysql.port}/${env.mysql.database} as ${env.mysql.user}`);
  ok('mongo target', `${describeEndpoint(env.mongo.uri, env.mongo.db)}${mongoUser(env.mongo.uri) ? ` as ${mongoUser(env.mongo.uri)}` : ' with no credentials'}`);
  ok('dataset', DATA_DIR);

  /* ------------------------------------------------------------------ 2 */
  out('');
  out('[2/7] the databases');
  let mysqlUp = false;
  let mongoUp = false;
  if (mode === 'lite') {
    skip('mysql', 'lite mode does not use a database');
    skip('mongodb', 'lite mode does not use a database');
  } else {
    try {
      const { health } = require('../../backend/db/mysql');
      const info = await health();
      mysqlUp = true;
      ok('mysql answered', `${info.version} in ${fmtMs(info.latencyMs)}, database ${info.database}, ${info.tables} tables`);
    } catch (err) {
      const failure = explainDatabaseFailure({ database: 'mysql', error: err, env });
      bad('mysql', failure.headline);
      for (const line of failure.lines) out(`       ${line}`);
    }
    try {
      const mongo = require('../../backend/db/mongo');
      const db = await mongo.connect();
      const info = await db.admin().serverInfo();
      mongoUp = true;
      ok('mongodb answered', `${info.version}, database ${env.mongo.db}`);
    } catch (err) {
      const failure = explainDatabaseFailure({ database: 'mongodb', error: err, env });
      bad('mongodb', failure.headline);
      for (const line of failure.lines) out(`       ${line}`);
    }
  }

  /* ------------------------------------------------------------------ 3 */
  out('');
  out('[3/7] migrations');
  // The migrations and their order come from database/mysql/manifest.json, the same list the runner
  // reads, so this check cannot disagree with what `npm run migrate` would do.
  const migrations = loadPlan().map((entry) => entry.file);
  if (!mysqlUp) {
    skip('migrations', `${migrations.length} migrations in database/mysql, not readable without MySQL`);
  } else {
    try {
      const { queryAll } = require('../../backend/db/mysql');
      const applied = new Set((await queryAll('SELECT filename FROM schema_migrations')).map((r) => r.filename));
      for (const file of migrations) {
        if (applied.has(file)) ok(file, 'applied');
        else bad(file, 'pending — run: npm run migrate');
      }
      ok('schema_migrations', `${migrations.filter((f) => applied.has(f)).length} of ${migrations.length} applied`);
    } catch (err) {
      bad('migrations', `schema_migrations unreadable — ${err.code || err.message} (run: npm run migrate)`);
    }
  }

  /* ------------------------------------------------------------------ 4 */
  out('');
  out('[4/7] rows');
  if (!mysqlUp) {
    skip('table row counts', 'no MySQL');
  } else {
    try {
      const { queryAll } = require('../../backend/db/mysql');
      const tables = await queryAll(
        'SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name'
      );
      for (const { t } of tables) {
        const row = await queryAll(`SELECT COUNT(*) AS c FROM \`${t}\``);
        ok(t, String(row[0].c));
      }
    } catch (err) {
      bad('table row counts', err.code || err.message);
    }
  }
  if (!mongoUp) {
    skip('collection counts', 'no MongoDB');
  } else {
    try {
      const mongo = require('../../backend/db/mongo');
      const db = await mongo.connect();
      const collections = await db.listCollections().toArray();
      for (const { name } of collections) {
        ok(`mongo ${name}`, String(await db.collection(name).countDocuments()));
      }
    } catch (err) {
      bad('collection counts', err.code || err.message);
    }
  }

  /* ------------------------------------------------------------------ 5 */
  out('');
  out('[5/7] the running app');
  const server = http.createServer(createApp({ mode }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const call = async (method, route, body, token) => {
    const res = await fetch(`${base}${route}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text };
  };
  const stamp = Date.now();
  const email = `self-test.${stamp}@huntyourtrack.local`;
  const password = 'SelfTest2026!';
  try {
    const health = await call('GET', '/health');
    if (health.status === 200) ok('GET /api/v1/health', `${health.status} ${truncate(health.json, 100)}`);
    else bad('GET /api/v1/health', `${health.status} ${truncate(health.text, 120)}`);

    const courses = await call('GET', '/courses?limit=3');
    const courseRows = (courses.json && (courses.json.courses || courses.json.items || courses.json.data)) || [];
    if (courses.status === 200 && Array.isArray(courseRows) && courseRows.length > 0) {
      ok('catalogue query', `/courses?limit=3 returned ${courseRows.length} rows, first "${courseRows[0].title}"`);
    } else {
      bad('catalogue query', `/courses?limit=3 returned ${courses.status} with ${truncate(courses.text, 120)}`);
    }
    const sampleCourseId = courseRows.length ? (courseRows[0].id || courseRows[0].externalId) : null;

    const stats = await call('GET', '/stats');
    if (stats.status === 200) ok('GET /api/v1/stats', truncate(stats.json, 140));
    else bad('GET /api/v1/stats', `${stats.status} ${truncate(stats.text, 120)}`);

    // sign-in: the seeded student account, the same one the sign-in page offers
    const demoEmail = 'student@huntyourtrack.local';
    const demo = await call('POST', '/auth/login', { email: demoEmail, password: process.env.DEMO_PASSWORD || 'HuntYourTrack2026!' });
    if (demo.status === 200 && demo.json && demo.json.token) {
      ok('sign-in', `${demoEmail} -> token, name "${demo.json.user && demo.json.user.name}" (role ${demo.json.user && demo.json.user.role})`);
    } else {
      bad('sign-in', `${demoEmail} -> ${demo.status} ${truncate(demo.text, 140)} (is the database seeded?)`);
    }

    // a fresh account, so the roadmap and application checks prove per-user rows
    const reg = await call('POST', '/auth/register', { email, password, name: 'Self Test', faculty: 'computers-ai' });
    const token = reg.json && reg.json.token;
    if (reg.status === 201 && token) ok('register a new account', `${reg.status}, numericId ${reg.json.user.numericId}`);
    else bad('register a new account', `${reg.status} ${truncate(reg.text, 140)}`);

    if (token) {
      const me = await call('GET', '/auth/me', null, token);
      if (me.status === 200 && me.json && me.json.user && me.json.user.email === email) {
        ok('GET /auth/me', `returns the account that signed in (${me.json.user.email})`);
      } else {
        bad('GET /auth/me', `${me.status} ${truncate(me.text, 140)}`);
      }

      const saved = await call('PUT', '/roadmap', { track: 'ai-deeplearning', roadmap: { steps: [{ id: 's1', title: 'Self-test step' }] } }, token);
      const read = await call('GET', '/roadmap?track=ai-deeplearning', null, token);
      const steps = read.json && read.json.roadmap && read.json.roadmap.steps;
      if (saved.status === 200 && Array.isArray(steps) && steps.length === 1) {
        ok('roadmap', 'saved and read back with 1 step');
      } else {
        bad('roadmap', `save ${saved.status}, read ${read.status} ${truncate(read.text, 120)}`);
      }

      if (sampleCourseId) {
        const applied = await call('POST', '/applications', { targetType: 'course', id: sampleCourseId }, token);
        const listed = await call('GET', '/applications', null, token);
        const count = listed.json && listed.json.count;
        if (applied.status === 201 && count >= 1) ok('applications', `created and listed (count ${count})`);
        else bad('applications', `create ${applied.status}, list ${listed.status} count ${count}`);
      } else {
        skip('applications', 'no course id to apply to');
      }
    }

    const sample = await call('GET', '/cv/sample');
    const analyze = await call('POST', '/cv/analyze?sample=1', {});
    if (sample.status === 200 && analyze.status === 200 && analyze.json && Number(analyze.json.atsScore) > 0) {
      ok('CV scoring', `GET /cv/sample ${sample.status}, POST /cv/analyze?sample=1 -> atsScore ${analyze.json.atsScore}, ${(analyze.json.matches || []).length} matches`);
    } else {
      bad('CV scoring', `sample ${sample.status}, analyze ${analyze.status} ${truncate(analyze.text, 140)}`);
    }

    /* ---------------------------------------------------------------- 6 */
    out('');
    out('[6/7] data parity — /api/v1/data/<file> against frontend/data/<file>');
    for (const file of DATASET_FILES) {
      const onDisk = path.join(DATA_DIR, file);
      if (!fs.existsSync(onDisk)) {
        bad(file, 'missing from frontend/data');
        continue;
      }
      const expected = JSON.parse(fs.readFileSync(onDisk, 'utf8'));
      const res = await fetch(`${base}/data/${file}`);
      if (res.status !== 200) {
        bad(file, `HTTP ${res.status}`);
        continue;
      }
      const actual = await res.json();
      const diff = firstDifference(expected, actual);
      const how = DERIVED_FROM_DB.has(file) ? (mode === 'full' ? 'from the databases' : 'served as shipped (lite)') : 'served as shipped';
      if (!diff) ok(file, `${Array.isArray(expected) ? `${expected.length} records` : `${Object.keys(expected).length} keys`}, identical, ${how}`);
      else bad(file, `${how}: ${diff}`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  /* ------------------------------------------------------------------ 7 */
  out('');
  out('[7/7] the runbook');
  out('  Full stack (Docker, MySQL 8.0.36 + MongoDB 7.0.14 + the app on 3000):');
  out('    1. docker compose up -d --build');
  out('    2. open http://localhost:3000');
  out('    3. sign in as student@huntyourtrack.local / HuntYourTrack2026!   (employer@…, admin@… the same password)');
  out('');
  out('  Without Docker (databases installed on this machine):');
  out('    1. npm run migrate && npm run seed');
  out('    2. npm start');
  out('    3. open http://localhost:3000');
  out('');
  out('  Lite mode, the shipped dataset, no database at all:');
  out('    1. npm run start:lite');
  out('    2. open http://localhost:3000');
  out('    3. the same demo accounts, kept in the dataset state file');

  out('');
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (failures.length === 0) {
    out(`PASS — every check passed in ${seconds}s${skipped.length ? ` (${skipped.length} skipped: ${skipped.join(', ')})` : ''}`);
    out(`mode: ${mode}`);
    process.exit(0);
  }
  out(`FAIL — ${failures.length} check(s) failed in ${seconds}s:`);
  for (const f of failures) out(`  - ${f}`);
  process.exit(1);
}

main().catch((err) => {
  console.error('[self-test] crashed:', err);
  process.exit(1);
});
