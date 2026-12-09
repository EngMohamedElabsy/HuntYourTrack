'use strict';
/*
 * The export writes providers.json to frontend/data and to database/registry from one built text.
 * A checkout where the two already disagree is a checkout that will produce a green build from a
 * half-edited pair, so the export refuses to start. This proves the refusal, on a deliberately
 * mismatched pair, without a database.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { mirrorDrift, firstDifference } = require('../backend/lib/export-mirrors');

function workspace(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-guard-'));
  const shipped = path.join(dir, 'providers.json');
  const mirror = path.join(dir, 'registry', 'providers.json');
  fs.mkdirSync(path.dirname(mirror), { recursive: true });
  if (files.shipped !== undefined) fs.writeFileSync(shipped, files.shipped);
  if (files.mirror !== undefined) fs.writeFileSync(mirror, files.mirror);
  return { shipped, mirror, pair: { name: 'providers.json', shipped, mirrors: [mirror] } };
}

const rows = (logoFile) => JSON.stringify([
  { name: 'Coursera', slug: 'coursera', logo_url: 'https://example.invalid/coursera.png', logo_file: 'coursera.png' },
  { name: 'Kennesaw State University', slug: 'kennesaw-state-university', logo_url: logoFile === null ? null : 'https://example.invalid/favicon.ico', logo_file: logoFile },
], null, 2);

test('two copies that agree are not a mismatch', () => {
  const w = workspace({ shipped: rows('kennesaw.png'), mirror: rows('kennesaw.png') });
  assert.deepStrictEqual(mirrorDrift([w.pair]), []);
});

test('a half-edited pair stops the run and names the row and the fields', () => {
  const dropped = JSON.stringify([
    { name: 'Coursera', slug: 'coursera', logo_url: 'https://example.invalid/coursera.png', logo_file: 'coursera.png' },
    { name: 'Kennesaw State University', slug: 'kennesaw-state-university' },
  ], null, 2);
  const w = workspace({ shipped: dropped, mirror: rows('kennesaw.png') });
  const lines = mirrorDrift([w.pair]);
  assert.strictEqual(lines.length, 1, 'one line for the one pair that disagrees');
  assert.match(lines[0], /already differ before this run/);
  assert.match(lines[0], /row 1 \(kennesaw-state-university\)/);
  assert.match(lines[0], /logo_url/);
  assert.match(lines[0], /logo_file/);
});

test('a missing copy is not a mismatch, because the export writes it', () => {
  const w = workspace({ shipped: rows('kennesaw.png') });
  assert.deepStrictEqual(mirrorDrift([w.pair]), []);
  const w2 = workspace({ mirror: rows('kennesaw.png') });
  assert.deepStrictEqual(mirrorDrift([w2.pair]), []);
});

test('the same rows in a different format are still a mismatch, and it says so', () => {
  const w = workspace({ shipped: rows('kennesaw.png'), mirror: JSON.stringify(JSON.parse(rows('kennesaw.png'))) });
  const lines = mirrorDrift([w.pair]);
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /formatting/);
});

test('a copy that is one row short is reported by row count once the rows it has agree', () => {
  const full = JSON.parse(rows('kennesaw.png'));
  const w = workspace({ shipped: JSON.stringify(full.slice(0, 1), null, 2), mirror: rows('kennesaw.png') });
  const lines = mirrorDrift([w.pair]);
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /rows: shipped 1, registry 2/);
});

test('firstDifference survives a copy that is not JSON at all', () => {
  assert.match(firstDifference('not json', '[]'), /not valid JSON/);
});
