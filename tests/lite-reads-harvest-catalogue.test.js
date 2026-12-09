'use strict';
/*
 * Lite reads the catalogue the harvest writes, with the shipped copy as its fallback.
 *
 * The harvest writes database/registry/courses-catalog.json and the export writes the excerpt in
 * frontend/data. Lite used to read only the shipped copy, so a lite-mode scrape reported new
 * courses and served none of them after a restart. It now prefers the harvest's copy and falls
 * back to the shipped one when that copy is absent, and it filters the rows a page check removed
 * exactly as the seed does, so both modes serve the same catalogue.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const realData = path.join(__dirname, '..', 'frontend', 'data');
const HARVEST = [
  { id: 'course-harvested-a', title: 'A', provider: 'Coursera', enrollmentUrl: 'https://example.org/a', track: 'tech' },
  { id: 'course-harvested-b', title: 'B', provider: 'Coursera', enrollmentUrl: 'https://example.org/b', track: 'tech' },
  { id: 'course-harvested-removed', title: 'Removed', provider: 'Coursera', enrollmentUrl: 'https://example.org/r', track: 'tech' },
];

function registryWorkspace(rows) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-lite-cat-'));
  fs.writeFileSync(path.join(dir, 'courses-catalog.json'), JSON.stringify(rows));
  fs.writeFileSync(path.join(dir, 'course-corrections.json'), JSON.stringify({ removed: [{ id: 'course-harvested-removed' }] }));
  return dir;
}

function buildStore(registryDir) {
  for (const key of Object.keys(require.cache)) {
    if (key.includes(`${path.sep}backend${path.sep}lite${path.sep}`) || key.includes(`${path.sep}backend${path.sep}config${path.sep}env.js`)) delete require.cache[key];
  }
  process.env.DATABASE_MODE = 'lite';
  process.env.DATA_DIR = realData;
  process.env.REGISTRY_DIR = registryDir;
  process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-lite-state-${process.pid}-${Math.random().toString(16).slice(2)}.json`);
  return require('../backend/lite/store').build();
}

const idsOf = (store) => store.courses.map((c) => String(c.external_id || c.id));

test('lite serves the shipped catalogue plus the rows the harvest added, minus the removed ones', () => {
  const shippedRows = JSON.parse(fs.readFileSync(path.join(realData, 'courses-catalog.json'), 'utf8')).length;
  const store = buildStore(registryWorkspace(HARVEST));
  const ids = idsOf(store);
  assert.ok(ids.includes('course-harvested-a') && ids.includes('course-harvested-b'), 'the harvest rows are served');
  assert.ok(!ids.some((id) => id.startsWith('course-harvested-removed')), 'the row a page check removed is not served');
  assert.equal(ids.length, shippedRows + 2, 'the shipped rows plus the two harvest rows, and nothing twice');
});

test('a registry copy that only holds the removed rows adds nothing', () => {
  const shippedRows = JSON.parse(fs.readFileSync(path.join(realData, 'courses-catalog.json'), 'utf8')).length;
  const store = buildStore(registryWorkspace([{ id: 'course-harvested-removed', title: 'Removed', provider: 'Coursera' }]));
  assert.equal(idsOf(store).length, shippedRows, 'the two copies agree, so lite serves exactly the shipped catalogue');
});

test('lite falls back to the shipped copy when the harvest copy is absent', () => {
  const emptyRegistry = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-lite-noreg-'));
  const store = buildStore(emptyRegistry);
  const ids = idsOf(store);
  assert.ok(ids.length > 10000, `the shipped catalogue is served (${ids.length} rows)`);
  const corrections = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'database', 'registry', 'course-corrections.json'), 'utf8'));
  for (const row of corrections.removed || []) {
    assert.ok(!ids.some((id) => id.startsWith(String(row.id))), `${row.id} is filtered out of the shipped copy too`);
  }
});
