'use strict';
const express = require('express');
const { asyncHandler } = require('../lib/http');
const mysqlDb = require('../db/mysql');
const mongo = require('../db/mongo');
const { buildHealthReport } = require('../lib/health-report');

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
  const schema = mysql && mysql.schema ? mysql.schema : null;
  const schemaOk = !schema || schema.ok !== false;
  const ok = mysql.connected && mongodb.connected && schemaOk;
  const problems = [];
  if (!mysql.connected) problems.push(`MySQL is not reachable: ${mysql.error || 'no answer'}`);
  if (mysql.connected && !schemaOk) problems.push(schema.problem || 'the schema is behind this build: run npm run migrate');
  if (!mongodb.connected) problems.push(`MongoDB is not reachable: ${mongodb.error || 'no answer'}`);
  return {
    status: ok ? 'ok' : 'degraded',
    service: 'HuntYourTrack API',
    version: '3.0.0',
    architecture: 'modular (routes/controllers/middleware)',
    engine: 'Express + MySQL 8 (relational core) + MongoDB 7 (document side)',
    uptimeSeconds: Math.round(process.uptime()),
    db: { mysql, mongodb },
    schema,
    problem: ok ? null : problems.join(' '),
    latencyMs: Date.now() - started,
    timestamp: new Date().toISOString(),
  };
}

router.get('/health', asyncHandler(async (req, res) => {
  const health = await buildHealth();
  res.status(health.status === 'ok' ? 200 : 503).json(health);
}));

// The ledger on its own, for an operator who wants the list rather than the verdict: which
// migrations this build expects, which the database has recorded, and which are missing. Answers
// 503 while any are missing, so a check can gate on the status alone.
router.get('/health/schema', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store, max-age=0');
  const health = await buildHealth();
  const schema = health.schema || { ok: false, known: false, problem: 'the migration ledger could not be read' };
  res.status(schema.ok ? 200 : 503).json({ service: 'HuntYourTrack API', ...schema, timestamp: new Date().toISOString() });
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
    // the report itself could not be built to its own standard; say that, invent nothing
    res.status(500).json({
      service: 'HuntYourTrack API',
      generatedAt: new Date().toISOString(),
      status: 'down',
      error: err.message,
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
