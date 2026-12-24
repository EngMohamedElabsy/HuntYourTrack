'use strict';
/*
 * The registry copy of the catalogue has one writer.
 *
 * run-providers.js used to write database/registry/courses-catalog.json from its own fetched rows,
 * in the same pipeline step as the Coursera harvest, which also writes it. The file therefore had
 * two authors in one step and whichever finished last defined what the record was - and the harvest
 * read a provider fetch's partial view as the copy on disk it guards against. On 24 December 23 rows
 * left the catalogue and this is the shape that explains it without needing another.
 *
 * The fetch leaves its rows in provider-fetch.json now; the harvest merges them and is the record's
 * only writer. size-card-photos rewrites one field of the record in place and is the third hand,
 * named in its own header.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('writeCatalogueCopies is called from exactly one place', () => {
  const callers = [];
  for (const rel of ['scripts/ingestion/reverse-api-ingestion.js', 'scripts/ingestion/run-providers.js',
    'scripts/export/frontend-data.js', 'scripts/build/size-card-photos.js', 'scripts/build/data-settle.js']) {
    const src = read(rel);
    const calls = (src.match(/writeCatalogueCopies\(/g) || []).length - (src.match(/function writeCatalogueCopies\(/g) || []).length;
    if (calls > 0) callers.push(`${rel} (${calls})`);
  }
  assert.deepStrictEqual(callers, ['scripts/ingestion/reverse-api-ingestion.js (1)'],
    'one writer of the record; a second is how the record came to have two authors in one step');
});

test('the provider fetch leaves its rows for the harvest, and writes no catalogue', () => {
  const src = read('scripts/ingestion/run-providers.js');
  assert.match(src, /provider-fetch\.json/, 'the fetch-side file is named');
  assert.match(src, /function publishCatalogue/, 'the publish step still exists');
  const body = src.slice(src.indexOf('function publishCatalogue'), src.indexOf('function parseArgs'));
  assert.match(body, /fs\.writeFileSync\(out,/, 'it writes its own file');
  assert.ok(!/writeCatalogueCopies/.test(body), 'and never the record');
  assert.ok(!/paths\.registry/.test(body), 'no path to the catalogue is even offered to it');
});

test('the harvest reads what the fetch left and merges it', () => {
  const src = read('scripts/ingestion/reverse-api-ingestion.js');
  assert.match(src, /PROVIDER_FETCH_FILE = path\.join\(ROOT_DIR, 'database', 'registry', 'provider-fetch\.json'\)/);
  assert.match(src, /\.\.\.openCourses, \.\.\.providerFetched, \.\.\.courseraCourses/, 'the fetch rows join the merge, so they still reach the catalogue');
  assert.match(src, /fs\.unlinkSync\(PROVIDER_FETCH_FILE\)/, 'and are consumed once');
});
