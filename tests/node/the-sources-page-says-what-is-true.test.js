'use strict';
/*
 * The admin's sources page says only what is true about what reads each source.
 *
 * It is the one surface whose whole job is to say what the system does, so a claim on it is acted on:
 * an admin reading "posting page text, employer mark and og:image, 587 row(s)" beside the reader
 * "read-postings.js, harvest-posting-images.js" concludes the posting pages are being read. On 26
 * December neither script was called by any workflow, no posting in frontend/data/jobs-live.json
 * carried a page record at all, and the row's last-run date came from the link-health check - a
 * different question with a different answer.
 *
 * Three rules, all read from the tree rather than from a list of known-bad rows:
 *
 *   1. A script the page names as a reader must exist.
 *   2. A script the page names as a reader must be one some workflow runs - or the row must say, in
 *      words, that nothing reads the source. A script nothing calls is not a reader.
 *   3. A row that says nothing has been read may not carry a last-run date, and a row with a date may
 *      not say nothing has been read.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { routesState } = require('../../backend/lib/ingestion-routes');

const state = routesState(ROOT);
const rows = (state.scrapes || []).concat(state.routes || []);

/**
 * Every script a workflow runs, directly or through a script it runs.
 *
 * A provider module is dispatched by scripts/ingestion/run-providers.js, which the workflow calls by
 * name - so "no workflow mentions mit-learn.js" is not evidence that nothing runs it. One level of
 * require() is enough to see that, and it is read from the tree rather than assumed.
 */
function dispatchedScripts() {
  const dir = path.join(ROOT, '.github', 'workflows');
  const text = fs.readdirSync(dir)
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => fs.readFileSync(path.join(dir, name), 'utf-8'))
    .join('\n');
  const reachable = new Set((text.match(SCRIPTS) || []).map((rel) => path.basename(rel)));
  const addDir = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) { addDir(path.join(dir, entry.name)); continue; }
      if (entry.name.endsWith('.js')) reachable.add(entry.name);
    }
  };
  for (const rel of text.match(SCRIPTS) || []) {
    const file = path.join(ROOT, rel);
    if (!fs.existsSync(file)) continue;
    const source = fs.readFileSync(file, 'utf-8');
    for (const hit of source.match(/require\([^)]*\)/g) || []) {
      const inside = (hit.match(/['"`]([^'"`]+)['"`]/) || [])[1];
      if (!inside) continue;
      const base = (inside.match(/([A-Za-z0-9_.-]+\.js)$/) || [])[1];
      if (base) reachable.add(base);
      /* A directory a dispatched script reads wholesale - scripts/ingestion/run-providers.js
         requires './providers', which is one module per provider - dispatches everything in it. */
      const resolved = path.resolve(path.dirname(file), inside);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) addDir(resolved);
    }
  }
  return reachable;
}

const SCRIPTS = /scripts\/[A-Za-z0-9_.\/-]+\.js/g;

test('the page has rows to hold, so a check of nothing cannot pass', () => {
  assert.ok(rows.length > 10, `the sources state held ${rows.length} rows`);
  assert.ok(rows.some((row) => SCRIPTS.test(String(row.reader || row.connectorFile || ''))), 'at least one row names a script');
});

test('every script the page names as a reader exists', () => {
  const missing = [];
  for (const row of rows) {
    const named = String(row.reader || row.connectorFile || '').match(SCRIPTS) || [];
    for (const rel of named) {
      if (!fs.existsSync(path.join(ROOT, rel))) missing.push(`${row.id}: ${rel}`);
    }
  }
  assert.deepStrictEqual(missing, [], 'the page names a script that is not in the tree');
});

test('a script the page names as a reader is one a workflow runs, or the row says nothing reads it', () => {
  const workflows = dispatchedScripts();
  const idle = [];
  for (const row of rows) {
    const text = String(row.reader || row.connectorFile || '');
    const named = text.match(SCRIPTS) || [];
    if (!named.length) continue;
    const excused = /nothing reads|no workflow|by hand|not run/i.test(text);
    for (const rel of named) {
      const base = path.basename(rel);
      if (!workflows.has(base) && !excused) idle.push(`${row.id}: names ${base}, which no workflow runs, and does not say so`);
    }
  }
  assert.deepStrictEqual(idle, [], 'the page claims a reader that nothing runs');
});

test('a row that says nothing has been read carries no last-run date, and the other way round', () => {
  const wrong = [];
  for (const row of rows) {
    const text = `${row.what || ''} ${row.reader || ''} ${(row.lastRun && row.lastRun.from) || ''}`;
    const saysNothingRead = /no page has been read|nothing has been read|nothing reads/i.test(text);
    const at = String((row.lastRun && row.lastRun.at) || '');
    if (saysNothingRead && at) wrong.push(`${row.id}: says nothing is read but carries the date ${at}`);
    if (!saysNothingRead && !at && String(row.what || '').startsWith('posting pages')) wrong.push(`${row.id}: claims a reader and no date`);
  }
  assert.deepStrictEqual(wrong, []);
});

test('the posting pages say what the postings actually hold', () => {
  const posting = rows.filter((row) => String(row.what || '').startsWith('posting pages'));
  assert.ok(posting.length > 0, 'the posting hosts are on the page at all');
  const jobs = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/jobs-live.json'), 'utf-8'));
  const read = (jobs.jobs || []).filter((row) => row && row.page && row.page.read_at).length;
  if (read === 0) {
    for (const row of posting) {
      assert.strictEqual(String(row.lastRun && row.lastRun.at), '', `${row.id} claims a last read and no posting carries a page record`);
      assert.match(String(row.reader), /nothing reads these pages/, `${row.id} must say nothing reads the posting pages`);
    }
  } else {
    for (const row of posting) assert.match(String(row.what), /posting page text/, `${row.id} should describe what was read`);
  }
});
