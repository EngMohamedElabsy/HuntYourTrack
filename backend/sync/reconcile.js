'use strict';
/**
 * Real reconciliation between the harvested dataset and MySQL.
 *
 * For every source it reads the shipped dataset, diffs it against the table,
 * inserts rows that are new, updates rows whose title, link, provider or price
 * fields changed, and marks rows that vanished from the dataset as stale
 * (stale = 1) instead of deleting them. Every run writes one sync_log document
 * to MongoDB.
 */
const { queryAll } = require('../db/mysql');
const mongo = require('../db/mongo');
const ds = require('./datasets');
const state = require('./state');

const SOURCES = [
  {
    source: 'courses-catalog.json',
    table: 'courses',
    label: 'courses',
    columns: ds.COURSE_COLUMNS,
    compare: ['title', 'provider_id', 'provider_name', 'enrollment_url', 'is_free'],
    build: (providerMap) => ds.buildCourseRows(providerMap),
  },
  {
    source: 'opportunities.json',
    table: 'internships',
    label: 'internships',
    columns: ds.INTERNSHIP_COLUMNS,
    compare: ['title', 'provider_id', 'org_name', 'apply_url', 'stipend', 'deadline', 'location'],
    build: (providerMap) => ds.buildInternshipRows(providerMap),
  },
  {
    source: 'jobs-live.json',
    table: 'jobs',
    label: 'jobs',
    columns: ds.JOB_COLUMNS,
    compare: ['title', 'company', 'location', 'country', 'apply_url', 'salary_range', 'verification'],
    build: (providerMap) => ds.buildJobRows(providerMap),
  },
];

function chunks(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function norm(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

async function upsertRows(table, columns, rows, chunkSize = 300) {
  if (!rows.length) return 0;
  const placeholders = `(${columns.map(() => '?').join(',')})`;
  const updates = columns.filter((c) => c !== 'external_id').map((c) => `${c}=VALUES(${c})`).join(',');
  for (const chunk of chunks(rows, chunkSize)) {
    const sql = `INSERT INTO ${table} (${columns.join(',')}) VALUES ${chunk.map(() => placeholders).join(',')} ON DUPLICATE KEY UPDATE ${updates}`;
    await queryAll(sql, chunk.flat());
  }
  return rows.length;
}

async function providerMap() {
  const rows = await queryAll('SELECT id, slug, name FROM providers');
  const map = new Map();
  for (const r of rows) {
    map.set(r.slug, r.id);
    map.set(`name:${String(r.name).toLowerCase()}`, r.id);
  }
  return map;
}

async function runSource(config, providerIdMap) {
  const startedAt = new Date();
  const errors = [];
  let added = 0;
  let updated = 0;
  let staled = 0;
  let unchanged = 0;
  let restored = 0;

  try {
    const rows = config.build(providerIdMap);
    state.update({ phase: 'reading', currentSource: config.source, rowsSeen: rows.length });
    const index = new Map(config.columns.map((c, i) => [c, i]));
    const selectCols = ['id', 'external_id', 'stale', ...config.compare.filter((c) => c !== 'external_id')];
    const existing = await queryAll(`SELECT ${[...new Set(selectCols)].join(', ')} FROM ${config.table}`);
    const byKey = new Map(existing.map((r) => [String(r.external_id), r]));

    const toInsert = [];
    const toUpdate = [];
    const seen = new Set();

    for (const row of rows) {
      const key = String(row[index.get('external_id')]);
      seen.add(key);
      const current = byKey.get(key);
      if (!current) {
        toInsert.push(row);
        continue;
      }
      let changed = false;
      for (const field of config.compare) {
        const incoming = norm(row[index.get(field)]);
        const present = norm(current[field]);
        if (incoming !== present) {
          changed = true;
          break;
        }
      }
      if (changed) toUpdate.push(row);
      else if (Number(current.stale) === 1) toUpdate.push(row), (restored += 1);
      else unchanged += 1;
    }

    const staleKeys = existing.filter((r) => !seen.has(String(r.external_id)) && Number(r.stale) === 0).map((r) => String(r.external_id));

    state.update({ phase: 'writing', currentSource: config.source, rowsSeen: rows.length, pending: toInsert.length + toUpdate.length });
    added = await upsertRows(config.table, config.columns, toInsert);
    updated = await upsertRows(config.table, config.columns, toUpdate);

    const touched = [...toInsert, ...toUpdate].map((row) => String(row[index.get('external_id')]));
    for (const chunk of chunks(touched, 500)) {
      if (!chunk.length) continue;
      await queryAll(`UPDATE ${config.table} SET stale = 0, stale_since = NULL WHERE external_id IN (${chunk.map(() => '?').join(',')})`, chunk);
    }
    for (const chunk of chunks(staleKeys, 500)) {
      if (!chunk.length) continue;
      await queryAll(`UPDATE ${config.table} SET stale = 1, stale_since = NOW() WHERE external_id IN (${chunk.map(() => '?').join(',')})`, chunk);
    }
    staled = staleKeys.length;
  } catch (err) {
    errors.push(err.message);
  }

  return {
    source: config.source,
    table: config.table,
    startedAt,
    finishedAt: new Date(),
    added,
    updated,
    staled,
    unchanged,
    restored,
    errors,
  };
}

async function runReconcile({ actorId = null, trigger = 'manual', runId = null } = {}) {
  const startedAt = new Date();
  if (!state.isActive()) state.reserve({ sourcesTotal: SOURCES.length, trigger, mode: 'full', runId });
  // the database clock, so "created since the last run" compares in the same timezone
  const clock = await queryAll('SELECT NOW() AS now');
  const dbStartedAt = clock[0].now;
  const providerIdMap = await providerMap();
  const results = [];
  for (let index = 0; index < SOURCES.length; index += 1) {
    const config = SOURCES[index];
    state.update({ phase: 'running', currentSource: config.source, sourcesDone: index });
    results.push(await runSource(config, providerIdMap));
    state.update({
      sourcesDone: index + 1,
      added: results.reduce((sum, r) => sum + r.added, 0),
      updated: results.reduce((sum, r) => sum + r.updated, 0),
      staled: results.reduce((sum, r) => sum + r.staled, 0),
      unchanged: results.reduce((sum, r) => sum + r.unchanged, 0),
      errors: results.flatMap((r) => r.errors),
    });
  }
  const finishedAt = new Date();
  const totals = results.reduce(
    (acc, r) => {
      acc.added += r.added;
      acc.updated += r.updated;
      acc.staled += r.staled;
      acc.unchanged += r.unchanged;
      acc.errors.push(...r.errors);
      return acc;
    },
    { added: 0, updated: 0, staled: 0, unchanged: 0, errors: [] }
  );

  const doc = {
    startedAt,
    dbStartedAt,
    finishedAt,
    source: 'frontend/data harvest',
    trigger,
    actorId,
    durationMs: finishedAt - startedAt,
    added: totals.added,
    updated: totals.updated,
    staled: totals.staled,
    unchanged: totals.unchanged,
    errors: totals.errors,
    sources: results.map((r) => ({
      source: r.source,
      table: r.table,
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
      added: r.added,
      updated: r.updated,
      staled: r.staled,
      unchanged: r.unchanged,
      restored: r.restored,
      errors: r.errors,
    })),
  };

  try {
    await mongo.connect();
    const db = mongo.getDb();
    await db.collection('sync_log').insertOne({ ...doc });
    await db.collection('sync_log').createIndex({ startedAt: -1 });
  } catch (err) {
    /* A run that cannot record itself has not finished, it has failed. Finishing here reported a run
       the console can never show (it answers from sync_log) and left a caller polling for the new row
       to wait out its whole deadline for one that was never written. The state says failed, and the
       error reaches the route's catch and the CLI, which exits non-zero. */
    const reason = `the run could not be written to sync_log: ${err.message}`;
    doc.errors = [...doc.errors, reason];
    state.fail(reason);
    throw new Error(reason);
  }
  state.finish({
    phase: 'done',
    added: doc.added,
    updated: doc.updated,
    staled: doc.staled,
    unchanged: doc.unchanged,
    errors: doc.errors,
    durationMs: doc.durationMs,
    currentSource: null,
    sourcesDone: SOURCES.length,
  });
  await mongo.logEvent('admin.sync.run', {
    added: doc.added,
    updated: doc.updated,
    staled: doc.staled,
    unchanged: doc.unchanged,
    actorId,
  });
  return doc;
}

async function latestRun() {
  await mongo.connect();
  const db = mongo.getDb();
  const log = db.collection('sync_log');
  const [latest] = await log.find({}).sort({ startedAt: -1 }).limit(1).toArray();
  if (!latest) return null;
  const previous = await log.find({ startedAt: { $lt: latest.startedAt } }).sort({ startedAt: -1 }).limit(1).toArray();
  const since = (previous[0] && previous[0].dbStartedAt) || latest.dbStartedAt;

  const newSince = {};
  for (const table of ['courses', 'internships', 'jobs']) {
    const row = await queryAll(`SELECT COUNT(*) AS c FROM ${table} WHERE created_at >= ?`, [since]);
    newSince[table] = Number(row[0].c);
  }
  const staleNow = {};
  for (const table of ['courses', 'internships', 'jobs']) {
    const row = await queryAll(`SELECT COUNT(*) AS c FROM ${table} WHERE stale = 1`);
    staleNow[table] = Number(row[0].c);
  }
  return { ...latest, newSinceLastSync: newSince, staleNow };
}

module.exports = { runReconcile, latestRun, SOURCES };
