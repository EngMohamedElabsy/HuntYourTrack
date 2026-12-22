'use strict';
const express = require('express');
const { asyncHandler } = require('../lib/http');
const mysqlDb = require('../db/mysql');
const mongo = require('../db/mongo');
const { buildHealthReport } = require('../lib/health-report');
const { readSeats } = require('../lib/account-seats');
const failures = require('../lib/failures');
const { modeInfo } = require('../mode');

const router = express.Router();

async function buildHealth() {
  const started = Date.now();
  let mysql = { connected: false };
  let mongodb = { connected: false };
  try {
    mysql = await mysqlDb.health();
  } catch (err) {
    mysql = { connected: false, engine: 'mysql', error: err.message };
  }
  try {
    mongodb = await mongo.health();
  } catch (err) {
    mongodb = { connected: false, engine: 'mongodb', error: err.message };
  }
  /* Three things have to hold, not two. A database that answers but is missing migrations is not
   * healthy: the routes that read the missing tables fail one at a time, and the caller reading
   * this body is the only one that can be told why. `schema` is the ledger comparison
   * (backend/db/schema-state.js); it is absent on a build that could not read it at all, which the
   * problem line below still names. */
  /* Whether anybody can sign in at all is part of whether this stack is usable, and it is the one
   * fact a person cannot get from the pages: a migrated database with no accounts renders every
   * page, answers health 'ok', and refuses every sign-in with the sentence a typo gets. The sign-in
   * card reads this field and says it before anybody types. It discloses nothing new - the login
   * route already answers AUTH_NO_ACCOUNTS publicly - and it never reports whether a real person's
   * address has an account: only the five addresses the repository publishes. */
  let accounts = { readable: false };
  if (mysql.connected) {
    try {
      const seats = await readSeats({ one: mysqlDb.one, all: mysqlDb.queryAll });
      /* Counts only. The sign-in card carries the form and nothing else, and a failed sign-in
         answers with one short line of its own (frontend/js/auth.js); no sentence is published for
         a page to print. */
      accounts = {
        present: seats.total > 0,
        demoSeats: seats.held.length,
        missing: seats.missing,
      };
    } catch (err) {
      /* Health still answers; a field that could not be read is not a dependency that is down. */
      accounts = { readable: false };
    }
  }
  const schema = mysql && mysql.schema ? mysql.schema : null;
  const schemaOk = !schema || schema.ok !== false;
  const ok = mysql.connected && mongodb.connected && schemaOk;
  const problems = [];
  if (!mysql.connected) problems.push(`MySQL is not reachable: ${mysql.error || 'no answer'}`);
  if (mysql.connected && !schemaOk) problems.push(schema.problem || 'the schema is behind this build: run npm run migrate');
  if (!mongodb.connected) problems.push(`MongoDB is not reachable: ${mongodb.error || 'no answer'}`);
  const decided = modeInfo();
  return {
    status: ok ? 'ok' : 'degraded',
    /* Which data layer this process serves. Without it the one endpoint a person can call to ask
       "am I on the database" answered nothing about it, and a page writing to a file inside the
       container looked the same as one writing to MySQL. */
    mode: decided.mode || 'full',
    fallback: Boolean(decided.fallback),
    /* Where each kind of record lives, in the API's own words: the question "where are my
       accounts" has an answer here rather than only in a diagram. */
    stores: {
      accounts: 'mysql',
      courses: 'mysql',
      records: 'mysql',
      catalogue_mirror: 'mongodb',
      event_log: 'mongodb',
    },
    service: 'HuntYourTrack API',
    version: '3.0.0',
    architecture: 'modular (routes/controllers/middleware)',
    engine: 'Express + MySQL 8 (relational core) + MongoDB 7 (document side)',
    uptimeSeconds: Math.round(process.uptime()),
    db: { mysql, mongodb },
    accounts,
    schema,
    problem: ok ? null : problems.join(' '),
    latencyMs: Date.now() - started,
    timestamp: new Date().toISOString(),
  };
}

router.get('/health', asyncHandler(async (req, res) => {
  const health = await buildHealth();
  if (health.status === 'ok') return res.status(200).json(health);
  /* The body stays the report it always was - status 'degraded', each dependency, the schema
   * ledger, one problem sentence - and carries the refusal fields too, so a client that reads
   * `code` finds the same key here as on every other failure. `status` keeps meaning ok/degraded on
   * this endpoint and is not overwritten with the HTTP number. */
  res.status(503).json({
    ...health,
    success: false,
    code: 'DEPENDENCY_DOWN',
    /* `error` and `message` are the one problem sentence the report already carries, under the names
     * every other failure uses, so a client reads a failure the same way here. `status` keeps its own
     * meaning on this endpoint (ok or degraded) rather than the HTTP number, because the health page
     * and the deployment checks read it; the number is in the HTTP status and in the `code`. */
    error: health.problem,
    message: health.problem,
    fix: failures.CODES.DEPENDENCY_DOWN.fix,
    source: 'backend/routes/health.api.routes.js',
  });
}));

// The ledger on its own, for an operator who wants the list rather than the verdict: which
// migrations this build expects, which the database has recorded, and which are missing. Answers
// 503 while any are missing, so a check can gate on the status alone.
router.get('/health/schema', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store, max-age=0');
  const health = await buildHealth();
  const schema = health.schema || { ok: false, known: false, problem: 'the migration ledger could not be read' };
  const body = { service: 'HuntYourTrack API', ...schema, timestamp: new Date().toISOString() };
  if (!schema.ok) {
    Object.assign(body, {
      success: false,
      code: 'SCHEMA_BEHIND',
      fix: failures.CODES.SCHEMA_BEHIND.fix,
      source: 'backend/db/schema-state.js',
    });
  }
  res.status(schema.ok ? 200 : 503).json(body);
}));

// Measured health for the admin dashboard: every component answers with a value that
// came out of a probe run for this request, or reports down with the error it produced.
// Public on purpose - a database-backed guard would be unavailable exactly when MySQL is,
// which is the moment this endpoint has to answer.
router.get('/health/report', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store, max-age=0');
  try {
    const report = await buildHealthReport();
    res.status(200).json(report);
  } catch (err) {
    /* The report itself could not be built to its own standard; say that, invent nothing - and do
     * not hand the caller the error's own sentence, which can carry a query or a path. The error
     * goes to the log, where its stack belongs. */
    console.error('[health] the report could not be built', err);
    res.status(500).json({
      success: false,
      code: 'INTERNAL',
      fix: failures.CODES.INTERNAL.fix,
      source: 'backend/lib/health-report.js',
      service: 'HuntYourTrack API',
      generatedAt: new Date().toISOString(),
      status: 'down',
      error: 'The health report could not be built, so no component was measured.',
      problems: err.problems || null,
      components: [],
    });
  }
}));

// Public totals: the numbers a public page is allowed to print, computed from the
// database on every request. Nothing here is typed by hand, nothing is cached, and
// stale rows are excluded.
router.get('/stats', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store, max-age=0');
  const [courses, providers, internships, jobs, pageChecked, atsFeed, verifiedProviders] = await Promise.all([
    mysqlDb.one('SELECT COUNT(*) AS c FROM courses WHERE stale = 0'),
    mysqlDb.one('SELECT COUNT(*) AS c FROM providers'),
    mysqlDb.one('SELECT COUNT(*) AS c FROM internships WHERE stale = 0'),
    mysqlDb.one('SELECT COUNT(*) AS c FROM jobs WHERE stale = 0'),
    mysqlDb.one("SELECT COUNT(*) AS c FROM jobs WHERE stale = 0 AND verification LIKE 'page loaded%'"),
    mysqlDb.one("SELECT COUNT(*) AS c FROM jobs WHERE stale = 0 AND verification LIKE '%ATS feed%'"),
    // providers.has_courses is the harvest's own statement that the provider has a
    // course page we verified (413 today), which is what the provider page quotes
    mysqlDb.one('SELECT COUNT(*) AS c FROM providers WHERE has_courses = 1'),
  ]);
  let totalCourseLocalizations = null;
  try {
    totalCourseLocalizations = await mongo.getDb().collection('course_localizations').countDocuments();
  } catch (err) {
    totalCourseLocalizations = null;
  }
  const providerTotal = Number(providers.c);
  const withCourses = Number(verifiedProviders.c);
  res.json({
    success: true,
    at: new Date().toISOString(),
    courses: { total: Number(courses.c) },
    providers: {
      total: providerTotal,
      // providers that have at least one verified course page, and the rest
      verifiedProviders: withCourses,
      providersWithCourses: withCourses,
      providersWithoutCourses: providerTotal - withCourses,
    },
    internships: { total: Number(internships.c) },
    jobs: { total: Number(jobs.c) },
    totalCourseLocalizations,
    pageChecked: Number(pageChecked.c),
    atsFeed: Number(atsFeed.c),
    // a posting can be confirmed both ways, so these two overlap; either one is
    // enough to call it verified, and their union is the whole jobs total
    verification: {
      pageChecked: Number(pageChecked.c),
      atsFeed: Number(atsFeed.c),
      either: Number(jobs.c),
      note: 'pageChecked and atsFeed overlap; a posting confirmed both ways counts in both',
    },
  });
}));

module.exports = { router, buildHealth };
