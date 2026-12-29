'use strict';
/**
 * The admin tile and the verifier must print the same number for the same question: how many
 * catalogue rows no connector or platform map names. Two computed numbers for one question, both
 * defensible-looking, is worse than one slightly wrong number, because nobody can tell which to
 * believe. This test fails if either side changes its definition.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { connectionsState } = require('../../backend/lib/pipeline-connections');
const { courseSourceMap } = require('../../scripts/verify/records');

const ROOT = require('../paths').ROOT;

test('the pipeline tile and the verifier report the same unsourced count', async () => {
  const tile = connectionsState(ROOT).counts.unaccountedRows;
  const map = await courseSourceMap();
  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/courses-catalog.json'), 'utf8'));
  const rows = Array.isArray(doc) ? doc : (doc.courses || []);
  const verifier = rows.filter((r) => !map.has(String(r.platform || ''))).length;
  assert.ok(rows.length > 1000, 'the catalogue must be read, not empty');
  assert.strictEqual(tile, verifier, 'the admin tile and the verifier disagree about unsourced rows');
});
