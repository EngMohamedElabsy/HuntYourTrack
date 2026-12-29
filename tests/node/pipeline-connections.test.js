'use strict';

/**
 * The connections panel answers "what is connected". These tests hold it to the two things that
 * make that answer worth reading: every row says how it is connected in the same vocabulary, and a
 * row never carries a number or a licence it did not read from somewhere.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const connections = require('../../backend/lib/pipeline-connections');

const ROOT = require('../paths').ROOT;
const state = connections.connectionsState(ROOT);

test('every source says how it is connected, in one vocabulary', () => {
  const ids = connections.TRANSPORTS.map((t) => t.id);
  assert.ok(state.sources.length >= 10, 'the registry, the board table and the manual rows are all sources');
  for (const source of state.sources) {
    assert.ok(ids.includes(source.transport), `${source.name} claims a transport outside the vocabulary: ${source.transport}`);
    assert.ok(source.name, 'a row has no name');
  }
  assert.deepStrictEqual(ids, ['api', 'page', 'reverse', 'manual', 'none']);
});

test('a row never shows a number it did not read', () => {
  for (const source of state.sources) {
    assert.ok(source.rows, `${source.name} has no rows block`);
    assert.ok(String(source.rows.from || '').length > 5, `${source.name} does not say where its row count came from`);
    const shipped = source.rows.shipped;
    assert.ok(shipped === null || Number.isFinite(Number(shipped)), `${source.name} carries a row count that is neither a number nor nothing`);
    if (shipped !== null) assert.ok(Number(shipped) >= 0);
  }
});

test('a licence is either stated with its source, or said to be missing', () => {
  for (const source of state.sources) {
    const licence = source.licence || {};
    assert.ok(typeof licence.licence === 'string', `${source.name} has no licence field`);
    if (!licence.licence) {
      assert.ok(/no licence|not covered|not stated|states no/i.test(licence.note || ''),
        `${source.name} has no licence and does not say so on the row`);
    } else {
      assert.ok(licence.licenceUrl || licence.source, `${source.name} names a licence with nothing to check it against`);
    }
  }
});

test('a connector the registry has switched off is a row that says it is not connected', () => {
  const off = state.sources.filter((s) => !s.connected);
  assert.ok(off.length >= 1, 'the registry holds a disabled connector, so it has to appear');
  for (const source of off) {
    assert.strictEqual(source.transport, 'none');
    assert.ok(String(source.why || '').length > 10, `${source.name} is off and does not say why`);
    assert.strictEqual(Number(source.rows.shipped), 0, `${source.name} is off and still claims rows of its own`);
  }
  assert.ok(state.notConnected.some((n) => /openlearn/i.test(n.name)), 'openlearn is disabled in the registry and belongs in the negative list');
});

test('the board families are the table the ingest reads, not a copy of it', () => {
  const mod = require(path.join(ROOT, 'scripts', 'ingestion', 'ats-jobs-ingestion.js'));
  const families = new Set(mod.BOARDS.map((b) => String(b.source)));
  const rows = state.sources.filter((s) => s.id.indexOf('board:') === 0);
  assert.strictEqual(rows.length, families.size);
  for (const row of rows) {
    const family = row.id.replace('board:', '');
    assert.ok(families.has(family), `${family} is not in the board table`);
    assert.strictEqual(row.boards, mod.BOARDS.filter((b) => String(b.source) === family).length, `${family} reports the wrong board count`);
  }
});

test('the curated list and the API endpoint are read out of the fetch script', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'ingestion', 'reverse-api-ingestion.js'), 'utf8');
  const open = src.indexOf('const CANONICAL_OPEN_COURSES = [');
  const close = src.indexOf('\n];', open);
  const block = open === -1 || close === -1 ? '' : src.slice(open, close);
  const declared = block.split('enrollmentUrl:').length - 1;
  const curated = state.sources.filter((s) => s.id === 'page:curated')[0];
  assert.ok(curated, 'the curated list is a source');
  assert.ok(curated.what.indexOf(String(declared) + ' page') === 0, `the row says "${curated.what}" and the script declares ${declared}`);
  const api = state.sources.filter((s) => s.id === 'api:coursera')[0];
  assert.ok(api, 'the Coursera endpoint is a source');
  assert.match(api.endpoint, /^https:\/\/api\.coursera\.org\//);
  assert.doesNotMatch(api.endpoint, /\$\{/, 'the endpoint shown is the endpoint called, not a template');
});

test('the rows no connector accounts for are counted, and the count adds up', () => {
  const gaps = state.unaccounted;
  assert.ok(Array.isArray(gaps.list));
  assert.strictEqual(gaps.total, gaps.list.reduce((n, g) => n + g.rows, 0));
  assert.ok(gaps.total <= state.counts.catalogueRows, 'more rows are unaccounted for than exist');
  const accounted = state.sources.filter((s) => s.rows && s.rows.shipped !== null && s.id.indexOf('board:') !== 0)
    .reduce((n, s) => n + Number(s.rows.shipped || 0), 0);
  assert.ok(accounted + gaps.total <= state.counts.catalogueRows + 1000,
    'the sources plus the gaps are far more than the catalogue holds, so something is counted twice');
});

test('the panel says where every field came from', () => {
  assert.ok(Array.isArray(state.readFrom) && state.readFrom.length >= 5);
  assert.ok(state.readFrom.some((line) => /providers\/index\.js/.test(line)), 'the provider registry is named');
  assert.ok(state.readFrom.some((line) => /ingestion-run-report\.json/.test(line)), 'the run report is named');
  assert.ok(String(state.readAt || '').length > 10, 'the read has no timestamp');
});
