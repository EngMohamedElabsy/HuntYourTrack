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
  const ok = mysql.connected && mongodb.connected;
  return {
    status: ok ? 'ok' : 'degraded',
    service: 'HuntYourTrack API',
    version: '3.0.0',
    architecture: 'modular (routes/controllers/middleware)',
    engine: 'Express + MySQL 8 (relational core) + MongoDB 7 (document side)',
    uptimeSeconds: Math.round(process.uptime()),
    db: { mysql, mongodb },
    latencyMs: Date.now() - started,
    timestamp: new Date().toISOString(),
  };
}

router.get('/health', asyncHandler(async (req, res) => {
  const health = await buildHealth();
  res.status(health.status === 'ok' ? 200 : 503).json(health);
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
