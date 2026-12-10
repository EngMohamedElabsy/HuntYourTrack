'use strict';
/**
 * Health, measured rather than declared.
 *
 * Every component in this report answers with a value that came out of a probe run for
 * this request: a real query for MySQL, a real ping and collection count for MongoDB,
 * a real row read for the last ingestion and verification runs. Nothing is cached, no
 * status is typed in, and a component that cannot be reached reports `down` together
 * with the error it produced - never a zero or a green dot standing in for an answer.
 *
 * The report is built as data first and then checked by assertMeasured(), which refuses
 * a status that has no measurement behind it. The route and the test both go through
 * that check, so a hand-set status cannot reach a reader.
 */
const os = require('os');
const mysqlDb = require('../db/mysql');
const mongo = require('../db/mongo');

// a run older than this is still measured, but it is no longer fresh news
const STALE_AFTER_HOURS = Number(process.env.HEALTH_STALE_HOURS || 48);
// a probe that has not answered by then is reported as down with the timeout as its error
const PROBE_TIMEOUT_MS = Number(process.env.HEALTH_PROBE_TIMEOUT_MS || 6000);

const UP = 'up';
const DOWN = 'down';
const STALE = 'stale';
const NONE = 'none';
const STATUSES = [UP, DOWN, STALE, NONE];

function isIso(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function ageMinutes(iso) {
  if (!isIso(iso)) return null;
  return Math.round((Date.now() - Date.parse(iso)) / 60000);
}

/** fresh / stale / none, decided only by the timestamp the database returned. */
function freshness(iso) {
  if (!iso) return { status: NONE, ageMinutes: null };
  const age = ageMinutes(iso);
  return { status: age !== null && age <= STALE_AFTER_HOURS * 60 ? UP : STALE, ageMinutes: age };
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} did not answer within ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Run one probe. The status is the outcome of the probe, not an opinion about it. */
async function probe(key, label, fn, timeoutMs = PROBE_TIMEOUT_MS) {
  const started = Date.now();
  try {
    const result = await withTimeout(Promise.resolve().then(fn), timeoutMs, label);
    const measured = result || {};
    const component = {
      key,
      label,
      status: measured.status || UP,
      measuredAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
      measures: measured.measures || {},
      error: null,
    };
    if (measured.ageMinutes !== undefined) component.ageMinutes = measured.ageMinutes;
    if (measured.note) component.note = measured.note;
    return component;
  } catch (err) {
    return {
      key,
      label,
      status: DOWN,
      measuredAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
      measures: null,
      error: err && err.message ? err.message : String(err),
    };
  }
}

// --- the probes -------------------------------------------------------------

async function backendProbe() {
  const uptime = process.uptime();
  return {
    measures: {
      pid: process.pid,
      node: process.version,
      uptimeSeconds: Math.round(uptime),
      startedAt: new Date(Date.now() - uptime * 1000).toISOString(),
      memoryRssMb: Math.round(process.memoryUsage().rss / 1048576),
      loadAverage1m: Number(os.loadavg()[0].toFixed(2)),
    },
  };
}

function mysqlProbe(db) {
  return async () => {
    const ping = await db.one('SELECT 1 AS ok');
    const meta = await db.one('SELECT VERSION() AS version, DATABASE() AS db');
    const tables = await db.one(
      "SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = DATABASE()"
    );
    const courses = await db.one('SELECT COUNT(*) AS c FROM courses WHERE stale = 0');
    if (!ping || Number(ping.ok) !== 1) throw new Error('SELECT 1 did not answer 1');
    return {
      measures: {
        probe: 'SELECT 1',
        ping: Number(ping.ok),
        version: meta.version,
        database: meta.db,
        tables: Number(tables.c),
        liveCourses: Number(courses.c),
      },
    };
  };
}

function mongoProbe(client) {
  return async () => {
    const health = await client.health();
    if (!health || health.connected !== true) {
      throw new Error('MongoDB ping did not report ok');
    }
    const collections = health.collections || {};
    return {
      measures: {
        probe: 'ping',
        version: health.version,
        database: health.database,
        collections: Object.keys(collections).length,
        courseDocuments: Number(collections.course_details || 0),
        counts: collections,
      },
    };
  };
}

function ingestionProbe(db) {
  return async () => {
    const load = await db.one(
      'SELECT id, source, rows_json, created_at FROM seed_runs ORDER BY id DESC LIMIT 1'
    );
    const runs = await db.one(
      'SELECT COUNT(*) AS c, MAX(started_at) AS last_at FROM provider_connector_runs'
    );
    const rows = (load && load.rows_json) || {};
    const written = rows.mysql || {};
    const at = load ? new Date(load.created_at).toISOString() : null;
    const fresh = freshness(at);
    const measures = {
      loadRunsRecorded: load ? 1 : 0,
      lastLoadId: load ? Number(load.id) : null,
      lastLoadAt: at,
      lastLoadSource: load ? load.source : null,
      rowsWritten: load ? { courses: written.courses, jobs: written.jobs, providers: written.providers } : null,
      connectorRunsRecorded: Number(runs.c),
      lastConnectorRunAt: runs.last_at ? new Date(runs.last_at).toISOString() : null,
    };
    if (!load) {
      return { status: NONE, measures, ageMinutes: null, note: 'no ingestion run is recorded in seed_runs' };
    }
    return { status: fresh.status, measures, ageMinutes: fresh.ageMinutes };
  };
}

function connectorsProbe(db) {
  return async () => {
    const totals = await db.one(
      `SELECT COUNT(*) AS total,
              SUM(enabled = 1) AS enabled,
              SUM(provider_id IS NULL) AS board_only,
              MAX(last_checked_at) AS last_checked
         FROM provider_connectors`
    );
    const byType = await db.queryAll(
      'SELECT connector_type AS type, COUNT(*) AS c FROM provider_connectors GROUP BY connector_type ORDER BY c DESC'
    );
    return {
      measures: {
        total: Number(totals.total),
        enabled: Number(totals.enabled || 0),
        boardsWithoutProvider: Number(totals.board_only || 0),
        lastCheckedAt: totals.last_checked ? new Date(totals.last_checked).toISOString() : null,
        byType: byType.reduce((acc, row) => {
          acc[row.type] = Number(row.c);
          return acc;
        }, {}),
      },
    };
  };
}

function verificationProbe(db) {
  return async () => {
    const run = await db.one('SELECT * FROM verification_runs ORDER BY id DESC LIMIT 1');
    if (!run) {
      return { status: NONE, measures: { runsRecorded: 0 }, ageMinutes: null, note: 'no verification run is recorded' };
    }
    const split = await db.queryAll(
      'SELECT status, COUNT(*) AS c FROM record_verifications WHERE run_id = ? GROUP BY status',
      [run.id]
    );
    const byStatus = split.reduce((acc, row) => {
      acc[row.status] = Number(row.c);
      return acc;
    }, {});
    const at = new Date(run.finished_at || run.started_at).toISOString();
    const fresh = freshness(at);
    // A run checks the records it selected, and the pass selects a sample. The panel has to say so,
    // or a two-record run reads as the state of a ten-thousand-row catalogue.
    const catalogue = await db.one('SELECT COUNT(*) AS c FROM courses WHERE stale = 0');
    const failed = await db.queryAll(
      `SELECT record_kind, record_id, status, http_status, url,
              DATE_FORMAT(checked_at, '%Y-%m-%d %H:%i') AS checked_at
         FROM record_verifications
        WHERE run_id = ? AND status <> 'ok'
        ORDER BY id LIMIT 10`,
      [run.id]
    );
    const notVerified = failed.map((row) => `${row.record_kind} ${row.record_id}: ${row.status}`
        + (row.http_status ? ` HTTP ${row.http_status}` : '')
        + (row.checked_at ? ` at ${row.checked_at}` : '') + ` - ${row.url}`);
    const scope = `${Number(run.checked)} of ${Number(catalogue.c)} catalogue rows`;
    return {
      status: fresh.status,
      ageMinutes: fresh.ageMinutes,
      note: [run.note, `${scope} were looked at: the pass samples the catalogue rather than covering it`]
        .filter(Boolean).join(' · '),
      measures: {
        runId: Number(run.id),
        startedAt: new Date(run.started_at).toISOString(),
        finishedAt: run.finished_at ? new Date(run.finished_at).toISOString() : null,
        recordsChecked: Number(run.checked),
        recordsTotal: Number(run.records_total),
        catalogueRows: Number(catalogue.c),
        runScope: scope,
        ok: Number(run.ok_count),
        mismatch: Number(run.mismatch_count),
        missing: Number(run.missing_count),
        errors: Number(run.error_count),
        runStatus: run.status,
        recordsInRun: byStatus,
        notVerified,
        note: run.note || null,
      },
    };
  };
}

// --- the check that makes a status earn itself ------------------------------

function assertMeasured(report) {
  const problems = [];
  if (!isIso(report.generatedAt)) problems.push('generatedAt is not a timestamp');
  if (!Array.isArray(report.components) || report.components.length === 0) {
    problems.push('no components were measured');
  }
  for (const c of report.components || []) {
    const name = c && c.key ? c.key : '(unnamed component)';
    if (!c || !c.key) { problems.push('a component has no key'); continue; }
    if (!STATUSES.includes(c.status)) problems.push(`${name}: status "${c.status}" is not one of ${STATUSES.join('/')}`);
    if (!isIso(c.measuredAt)) problems.push(`${name}: no measurement timestamp`);
    if (c.status === DOWN) {
      if (!c.error || typeof c.error !== 'string') problems.push(`${name}: down without the error that caused it`);
      if (c.measures) problems.push(`${name}: down but carries measures, which would be a fabricated answer`);
    } else {
      if (!c.measures || typeof c.measures !== 'object' || Object.keys(c.measures).length === 0) {
        problems.push(`${name}: status "${c.status}" with no measured value behind it`);
      }
      if (c.error) problems.push(`${name}: reports an error but not the down status`);
    }
  }
  const expected = aggregate(report.components || []);
  if (report.status !== expected) {
    problems.push(`report status "${report.status}" does not follow from the components ("${expected}" does)`);
  }
  if (problems.length) {
    const err = new Error(`health report is not measured: ${problems.join('; ')}`);
    err.problems = problems;
    throw err;
  }
  return report;
}

function aggregate(components) {
  if (!components.length) return DOWN;
  const get = (key) => components.find((c) => c.key === key);
  const backend = get('backend');
  // the process that answers this request is itself a measurement
  if (backend && backend.status === DOWN) return DOWN;
  // both stores gone is not a partial outage: nothing the site reads can be served
  const storesDown = ['mysql', 'mongodb'].every((key) => {
    const c = get(key);
    return !c || c.status === DOWN;
  });
  if (storesDown) return DOWN;
  if (components.some((c) => c.status === DOWN)) return 'degraded';
  return 'ok';
}

// --- the report -------------------------------------------------------------

async function buildHealthReport({ mysql = mysqlDb, mongoDb = mongo } = {}) {
  const started = Date.now();
  const components = await Promise.all([
    probe('backend', 'API process', backendProbe),
    probe('mysql', 'MySQL', mysqlProbe(mysql)),
    probe('mongodb', 'MongoDB', mongoProbe(mongoDb), 8000),
    probe('ingestion', 'Last ingestion run', ingestionProbe(mysql)),
    probe('connectors', 'Provider connectors', connectorsProbe(mysql)),
    probe('verification', 'Last verification run', verificationProbe(mysql)),
  ]);
  const report = {
    service: 'HuntYourTrack API',
    version: '3.0.0',
    generatedAt: new Date().toISOString(),
    latencyMs: Date.now() - started,
    staleAfterHours: STALE_AFTER_HOURS,
    status: aggregate(components),
    components,
  };
  return assertMeasured(report);
}

module.exports = {
  buildHealthReport,
  assertMeasured,
  aggregate,
  freshness,
  STATUSES,
  STALE_AFTER_HOURS,
};
