'use strict';
/*
 * The ingestion run prints one line saying where it wrote the catalogue. It named
 * huntyourtrack_catalog as a fixed string, so a run pointed at another database wrote there and
 * reported the main one. This checks the line names whatever database the driver handed back.
 */
const test = require('node:test');
const assert = require('node:assert');

const { mongoUpsertLine } = require('../../backend/lib/ingest-log');

test('the line names the database the write went to, not a fixed one', () => {
  const line = mongoUpsertLine(1981, 'hyt_diag_catalog');
  assert.strictEqual(line, '[MongoDB] Upserted 1981 verified courses into hyt_diag_catalog.courses.');
  assert.doesNotMatch(line, /huntyourtrack_catalog/);
});

test('the default database still prints as itself', () => {
  assert.strictEqual(mongoUpsertLine(5, 'huntyourtrack_catalog'), '[MongoDB] Upserted 5 verified courses into huntyourtrack_catalog.courses.');
});

test('a handle that reports no name says so instead of guessing', () => {
  assert.match(mongoUpsertLine(1, ''), /unnamed database/);
});
