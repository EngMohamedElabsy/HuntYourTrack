'use strict';
/**
 * The health report has to be measured. These tests fail if a status can be set without
 * a measurement behind it: a component that cannot be reached must report down with its
 * error, a component that reports up must carry the value the probe produced, and the
 * report's own status must follow from the components rather than from a constant.
 */
const test = require('node:test');
const assert = require('node:assert');
const { buildHealthReport, assertMeasured, aggregate } = require('../../backend/lib/health-report');

const MINUTE = 60 * 1000;
const isoAgo = (ms) => new Date(Date.now() - ms).toISOString();

function mysqlFake({ fail = null, seedRuns = true, verificationRuns = true } = {}) {
  const boom = () => { throw new Error(fail); };
  return {
    async one(sql) {
      if (fail) boom();
      if (/SELECT 1 AS ok/.test(sql)) return { ok: 1 };
      if (/VERSION\(\) AS version/.test(sql)) return { version: '8.0.44', db: 'huntyourtrack' };
      if (/information_schema\.tables/.test(sql)) return { c: 36 };
      if (/FROM courses WHERE stale = 0/.test(sql)) return { c: 10243 };
      if (/FROM seed_runs/.test(sql)) {
        if (!seedRuns) return null;
        return {
          id: 7,
          source: 'frontend/data',
          rows_json: { mysql: { courses: 10243, jobs: 864, providers: 5304 } },
          created_at: new Date(Date.now() - 20 * MINUTE),
        };
      }
      if (/FROM provider_connector_runs/.test(sql)) return { c: 12, last_at: new Date(Date.now() - 10 * MINUTE) };
      if (/FROM provider_connectors\s+WHERE|SUM\(enabled/.test(sql)) {
        return { total: 5358, enabled: 5358, board_only: 54, last_checked: null };
      }
      if (/GROUP BY connector_type/.test(sql)) {
        return [{ type: 'unknown', c: 4181 }, { type: 'ats', c: 61 }];
      }
      if (/FROM verification_runs/.test(sql)) {
        if (!verificationRuns) return null;
        return {
          id: 2, started_at: new Date(Date.now() - 30 * MINUTE), finished_at: new Date(Date.now() - 29 * MINUTE),
          records_total: 40, checked: 40, ok_count: 31, mismatch_count: 5, missing_count: 3, error_count: 1,
          status: 'partial', note: '9 record(s) did not verify',
        };
      }
      throw new Error(`unexpected query in test: ${sql.slice(0, 60)}`);
    },
    async queryAll(sql) {
      if (fail) boom();
      if (/GROUP BY connector_type/.test(sql)) return [{ type: 'unknown', c: 4181 }, { type: 'ats', c: 61 }];
      if (/GROUP BY status/.test(sql)) return [{ status: 'ok', c: 31 }, { status: 'mismatch', c: 5 }, { status: 'missing', c: 3 }, { status: 'error', c: 1 }];
      if (/FROM record_verifications/.test(sql)) {
        return [
          { record_kind: 'course', record_id: 'course-ai-02', status: 'missing', http_status: 404, url: 'https://cs50.harvard.edu/ai/' },
        ];
      }
      throw new Error(`unexpected query in test: ${sql.slice(0, 60)}`);
    },
  };
}

function mongoFake({ fail = null } = {}) {
  return {
    async health() {
      if (fail) throw new Error(fail);
      return {
        connected: true,
        engine: 'mongodb',
        version: '7.0.21',
        database: 'huntyourtrack_catalog',
        collections: { course_details: 10243, course_localizations: 1757 },
      };
    },
  };
}

const byKey = (report, key) => report.components.find((c) => c.key === key);

test('every component answers with the value its probe measured', async () => {
  const report = await buildHealthReport({ mysql: mysqlFake(), mongoDb: mongoFake() });
  assert.strictEqual(report.status, 'ok');
  for (const c of report.components) {
    assert.strictEqual(c.status, 'up', `${c.key} should be up`);
    assert.ok(!Number.isNaN(Date.parse(c.measuredAt)), `${c.key} has a timestamp`);
    assert.ok(c.measures && Object.keys(c.measures).length > 0, `${c.key} carries a measurement`);
    assert.strictEqual(c.error, null);
    assert.strictEqual(typeof c.latencyMs, 'number');
  }
  assert.strictEqual(byKey(report, 'mysql').measures.tables, 36);
  assert.strictEqual(byKey(report, 'mysql').measures.version, '8.0.44');
  assert.strictEqual(byKey(report, 'mongodb').measures.courseDocuments, 10243);
  assert.strictEqual(byKey(report, 'ingestion').measures.rowsWritten.jobs, 864);
  assert.strictEqual(byKey(report, 'connectors').measures.total, 5358);
  assert.strictEqual(byKey(report, 'verification').measures.ok, 31);
  assert.strictEqual(byKey(report, 'verification').measures.mismatch, 5);
  // a run is a sample, and the panel has to say so and name what did not verify
  const v = byKey(report, 'verification');
  assert.strictEqual(v.measures.recordsTotal, 40);
  assert.strictEqual(v.measures.catalogueRows, 10243);
  assert.strictEqual(v.measures.runScope, '40 of 10243 catalogue rows');
  assert.ok(v.measures.notVerified.some((line) => /course-ai-02/.test(line)), 'the panel must name the record that did not verify');
  assert.match(v.note, /samples the catalogue/);
});

test('a database that cannot be reached reports down with its error, never a default', async () => {
  const error = 'connect ECONNREFUSED 127.0.0.1:3307';
  const report = await buildHealthReport({ mysql: mysqlFake({ fail: error }), mongoDb: mongoFake() });
  const mysql = byKey(report, 'mysql');
  assert.strictEqual(mysql.status, 'down');
  assert.match(mysql.error, /ECONNREFUSED 127\.0\.0\.1:3307/);
  assert.strictEqual(mysql.measures, null, 'a down component must not carry numbers');
  // everything that reads MySQL through the same connection is down for the same reason
  for (const key of ['ingestion', 'connectors', 'verification']) {
    assert.strictEqual(byKey(report, key).status, 'down', `${key} reads MySQL and must be down`);
    assert.match(byKey(report, key).error, /ECONNREFUSED/);
  }
  assert.strictEqual(byKey(report, 'mongodb').status, 'up', 'MongoDB is unaffected and must stay up');
  assert.strictEqual(report.status, 'degraded');
});

test('both databases down is reported as down, not degraded', async () => {
  const report = await buildHealthReport({
    mysql: mysqlFake({ fail: 'connect ECONNREFUSED 127.0.0.1:3307' }),
    mongoDb: mongoFake({ fail: 'MongoServerSelectionError: connect ECONNREFUSED 127.0.0.1:27018' }),
  });
  assert.strictEqual(report.status, 'down');
  assert.strictEqual(byKey(report, 'backend').status, 'up', 'the process answering is itself a measurement');
});

test('an empty run table is reported as none, with the zero it measured', async () => {
  const report = await buildHealthReport({
    mysql: mysqlFake({ seedRuns: false, verificationRuns: false }),
    mongoDb: mongoFake(),
  });
  const ingestion = byKey(report, 'ingestion');
  assert.strictEqual(ingestion.status, 'none');
  assert.strictEqual(ingestion.measures.loadRunsRecorded, 0);
  assert.match(ingestion.note, /no ingestion run/i);
  assert.strictEqual(byKey(report, 'verification').status, 'none');
  assert.strictEqual(byKey(report, 'verification').measures.runsRecorded, 0);
});

test('a status with no measurement behind it is refused', () => {
  const report = {
    generatedAt: new Date().toISOString(),
    status: 'ok',
    components: [
      { key: 'backend', label: 'API', status: 'up', measuredAt: new Date().toISOString(), measures: { pid: 1 } },
      { key: 'mysql', label: 'MySQL', status: 'up', measuredAt: new Date().toISOString(), measures: {} },
    ],
  };
  assert.throws(() => assertMeasured(report), /mysql: status "up" with no measured value behind it/);
});

test('a hand-set aggregate status is refused', () => {
  const report = {
    generatedAt: new Date().toISOString(),
    status: 'ok',
    components: [
      { key: 'backend', label: 'API', status: 'up', measuredAt: new Date().toISOString(), measures: { pid: 1 } },
      { key: 'mysql', label: 'MySQL', status: 'down', measuredAt: new Date().toISOString(), measures: null, error: 'gone' },
      { key: 'mongodb', label: 'MongoDB', status: 'up', measuredAt: new Date().toISOString(), measures: { ping: 1 } },
    ],
  };
  assert.throws(() => assertMeasured(report), /report status "ok" does not follow from the components/);
  assert.strictEqual(aggregate(report.components), 'degraded');
});

test('a down component that still carries numbers is refused', () => {
  const report = {
    generatedAt: new Date().toISOString(),
    status: 'degraded',
    components: [
      { key: 'backend', label: 'API', status: 'up', measuredAt: new Date().toISOString(), measures: { pid: 1 } },
      { key: 'mysql', label: 'MySQL', status: 'down', measuredAt: new Date().toISOString(), measures: { tables: 0 }, error: 'gone' },
    ],
  };
  assert.throws(() => assertMeasured(report), /down but carries measures/);
});

test('a component with no timestamp is refused', () => {
  const report = {
    generatedAt: new Date().toISOString(),
    status: 'ok',
    components: [{ key: 'backend', label: 'API', status: 'up', measures: { pid: 1 } }],
  };
  assert.throws(() => assertMeasured(report), /backend: no measurement timestamp/);
});
