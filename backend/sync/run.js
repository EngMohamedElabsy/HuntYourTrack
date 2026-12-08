#!/usr/bin/env node
'use strict';
/**
 * npm run sync
 *
 * One command, both modes:
 *   1. fetch new courses from the live Coursera catalogue API
 *   2. append the ones the dataset does not have to frontend/data/courses-catalog.json
 *   3. in full mode, reconcile MySQL against the updated dataset (insert / update / mark stale)
 *   4. write a sync log and print before and after counts
 */
const { resolveMode } = require('../mode');
const { syncLive } = require('./live');
const { writeLog, LOG_FILE } = require('./log');

function line(label, value) {
  console.log(`  ${label.padEnd(22)} ${value}`);
}

async function main() {
  const { mode, reason } = await resolveMode();
  const startedAt = new Date().toISOString();
  console.log('[sync] HuntYourTrack catalogue sync');
  console.log(`[sync] mode: ${mode} (${reason})`);
  console.log(`[sync] source: Coursera public catalogue API, ${process.env.SYNC_API_BASE || 'https://api.coursera.org/api/courses.v1'}`);
  console.log('');

  const result = await syncLive({
    pages: Number(process.env.SYNC_PAGES || 12),
    maxNew: Number(process.env.SYNC_MAX_NEW || 300),
    log: (message) => console.log(message),
  });

  const entry = {
    startedAt,
    finishedAt: new Date().toISOString(),
    mode,
    source: 'coursera:courses.v1',
    trigger: 'cli',
    dataset: { before: result.before, after: result.after, added: result.added, scanned: result.scanned },
    errors: result.errors,
    backup: result.backup,
  };

  if (mode === 'full') {
    const { runReconcile } = require('./reconcile');
    const doc = await runReconcile({ trigger: 'cli', actorId: null });
    entry.mysql = {
      added: doc.added,
      updated: doc.updated,
      staled: doc.staled,
      unchanged: doc.unchanged,
      syncLogId: doc._id ? String(doc._id) : null,
    };
    const { one, pool } = require('../db/mysql');
    const row = await one('SELECT COUNT(*) AS c FROM courses WHERE stale = 0');
    entry.coursesAfter = Number(row.c);
    const mongo = require('../db/mongo');
    try { await mongo.close(); } catch (err) { /* already closed */ }
    try { await pool.end(); } catch (err) { /* already closed */ }
  }

  writeLog(entry);

  if (result.errors.length && result.scanned === 0) {
    console.log('');
    console.log('[sync] FAILED: the live source did not answer, so nothing was changed.');
    for (const message of result.errors) console.log(`[sync]   ${message}`);
    console.log(`[sync] The catalogue is untouched (${result.before} courses). Check the network or the source and run it again.`);
    process.exit(1);
  }
  if (result.errors.length) {
    console.log('');
    console.log(`[sync] WARNING: the source stopped early (${result.errors.join('; ')}).`);
    console.log(`[sync] ${result.added} new course${result.added === 1 ? '' : 's'} were kept and written; the rest was not reached.`);
  }

  console.log('');
  console.log('[sync] result');
  line('dataset before', result.before);
  line('dataset after', result.after);
  line('live records scanned', result.scanned);
  line('new courses added', result.added);
  if (entry.mysql) {
    line('mysql inserted', entry.mysql.added);
    line('mysql updated', entry.mysql.updated);
    line('mysql marked stale', entry.mysql.staled);
    line('mysql unchanged', entry.mysql.unchanged);
    line('mysql courses now', entry.coursesAfter);
  }
  if (result.errors.length) line('source errors', result.errors.join('; '));
  line('backup of previous', result.backup);
  line('sync log', LOG_FILE);
  console.log('');
  console.log(`[sync] ${result.added} new course${result.added === 1 ? '' : 's'} added from the live source.`);
}

main().catch((err) => {
  console.error('[sync] failed:', err.message);
  process.exit(1);
});
