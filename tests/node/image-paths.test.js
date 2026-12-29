'use strict';
/**
 * Every image a data file names must be a file that exists, and from the directory that will read it.
 *
 * This is the guard for the defect that shipped in #1078: frontend/data/opportunities.json named
 * "assets/logos/nti logo.jpg" three times and "assets/logos/iti-logo-text.png" six times, and neither
 * file was ever on disk. The details page rendered a broken image over the NTI and ITI rows for as
 * long as that was true, and nothing failed - no test, no CI step and no guard read these fields.
 *
 * Two readings, because the data carries two conventions and both are live:
 *   "assets/logos/x.png"      read from the site root (index.html and its band)
 *   "../assets/logos/x.png"   read from a page under /pages/ (details.html, provider.html)
 * A path that resolves under neither is a broken image. A path that starts with "../" and resolves
 * only from the root is the wrong-directory case: it exists, but not where the page that prints it
 * looks. Both fail here, and the message says which readings were tried.
 *
 * A bare filename (providers' logo_file, strip-marks' file) is read from frontend/assets/logos,
 * which is the only directory those two fields mean.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { assetFile, normalizeOpportunityImages } = require('../../backend/lib/opportunity-images');
const { datasetOpportunity } = require('../../backend/lib/dataset-shapes');
const { internshipOut } = require('../../backend/lib/shapes');

const ROOT = require('../paths').ROOT;
const DATA = path.join(ROOT, 'frontend', 'data');
const LOGOS = path.join(ROOT, 'frontend', 'assets', 'logos');

/* field -> how its value is read */
const BARE_IN_LOGOS = 'logos';
const PATH_FIELDS = 'path';

const FILES = [
  { file: 'opportunities.json', rows: (d) => (Array.isArray(d) ? d : []), fields: { file: 'assets' } },
  /* No row in this file carries a thumbnail today. The entry stays so the first one that does is
     checked, and mayBeEmpty says that "none yet" is not the same as "the guard is blind". */
  { file: 'manual-postings.json', rows: (d) => (Array.isArray(d) ? d : (d.rows || [])), fields: { thumbnail: PATH_FIELDS }, mayBeEmpty: true },
  { file: 'providers.json', rows: (d) => (Array.isArray(d) ? d : (d.providers || [])), fields: { logo_url: PATH_FIELDS, logo_file: BARE_IN_LOGOS } },
  { file: 'providers-first.json', rows: (d) => (Array.isArray(d) ? d : (d.providers || [])), fields: { logo_url: PATH_FIELDS, logo_file: BARE_IN_LOGOS } },
  { file: 'strip-marks.json', rows: (d) => [...(d.rowA || []), ...(d.rowB || [])], fields: { file: BARE_IN_LOGOS } },
];

const isLocal = (value) => !!value && !/^(https?:|data:|blob:|\/\/)/i.test(value);

/* What a row is called in a failure message: the id it carries, or its name, or its place in the
   file. A reader has to be able to find the row. */
function labelOf(row, index) {
  return String(row.id || row.slug || row.name || row.title || row.orgName || ('row ' + index));
}

const exists = (p) => fs.existsSync(p);

function check(field, value, mode) {
  if (mode === 'assets') {
    const target = path.join(ROOT, 'frontend', 'assets', value);
    return assetFile(value) === value && exists(target) && fs.statSync(target).isFile()
      ? null : { tried: ['assets/' + value] };
  }
  if (mode === BARE_IN_LOGOS) {
    return exists(path.join(LOGOS, value)) ? null : { tried: ['assets/logos/' + value] };
  }
  /* A path: from the site root, and from a page under /pages/. */
  const fromRoot = path.normalize(path.join(ROOT, 'frontend', value));
  const fromPages = path.normalize(path.join(ROOT, 'frontend', 'pages', value));
  const rootOk = exists(fromRoot);
  const pagesOk = exists(fromPages);
  if (value.startsWith('../')) {
    /* only a page under /pages/ can read this one; from the root it points outside the site */
    return pagesOk ? null : { tried: ['frontend/pages/' + value] };
  }
  return (rootOk || pagesOk) ? null : { tried: ['frontend/' + value, 'frontend/pages/' + value] };
}

for (const spec of FILES) {
  test(`every image ${spec.file} names is a file, read the way its page reads it`, () => {
    const doc = JSON.parse(fs.readFileSync(path.join(DATA, spec.file), 'utf8'));
    const rows = spec.rows(doc);
    assert.ok(rows.length > 0, `${spec.file} parsed to no rows, so this guard would pass without checking anything`);

    const failures = [];
    let checked = 0;
    rows.forEach((row, index) => {
      if (!row || typeof row !== 'object') return;
      for (const [field, mode] of Object.entries(spec.fields)) {
        const value = typeof row[field] === 'string' ? row[field].trim() : '';
        if (!isLocal(value)) continue; // absolute URLs are somebody else's file
        checked += 1;
        const miss = check(field, value, mode);
        if (miss) failures.push(`${labelOf(row, index)} -> ${field}: "${value}" (tried ${miss.tried.join(' and ')})`);
      }
    });

    if (!spec.mayBeEmpty) {
      assert.ok(checked > 0, `${spec.file} names no local image at all, so this guard would pass without checking anything`);
    }
    assert.deepStrictEqual(failures, [], `${spec.file} names ${failures.length} image(s) that are not files:\n  ` + failures.join('\n  '));
  });
}


test('opportunity documents, old SQL rows, and API projection name a site-independent file', () => {
  /* database/nosql is deliberately not read here. The copy of opportunities.json that lived there was
     retired with the rest of that mirror (139a00d0e, "One opportunities list, not two: the nosql copy
     goes"), so reading it asserted nothing about the data: it only ever failed on the missing file.
     The two copies that ship are the two below, and they are the ones a page or the API can read. */
  for (const dir of ['frontend/data', 'database/registry']) {
    const rows = JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'opportunities.json'), 'utf8'));
    for (const row of rows) {
      assert.deepEqual(normalizeOpportunityImages(row), row, `${dir} ${row.id}`);
      for (const key of ['imageUrl', 'thumbnail']) assert.ok(!isLocal(row[key]), `${dir} ${row.id} ${key}`);
      if (row.file) assert.strictEqual(check('file', row.file, 'assets'), null, `${dir} ${row.id}`);
    }
  }
  const row = { external_id: 'nti', field_order: 'id,imageUrl,thumbnail,localFallbackThumbnail',
    image_url: '../assets/logos/national-telecommunication-institute.jpg' };
  assert.deepEqual(datasetOpportunity(row), { id: 'nti', imageUrl: '', thumbnail: '',
    file: 'logos/national-telecommunication-institute.jpg' });
  const api = internshipOut({ ...row, image_url: 'https://example.invalid/cover.jpg',
    local_fallback_thumbnail: 'assets/logos/fawry-logo.webp' });
  assert.equal(api.imageUrl, 'https://example.invalid/cover.jpg');
  assert.equal(api.file, 'logos/fawry-logo.webp');
  assert.equal(assetFile('logos/../opportunities/a.png'), '');
});
