/* A posting with no country of its own is one bucket, and it had two names.
 *
 * On 23 December the data path job went red with "[data:export] jobs-live.json ... the two already
 * differ before this run: keys: meta". Both copies held the same 2,266 rows and identical meta except
 * meta.by_country: the shipped file said "Remote / global": 724, the registry copy said "Unknown": 724.
 * scripts/ci/job-link-health.js rewrites meta.by_country and had its own name for that bucket; every
 * other writer, and the pages that print it, call it "Remote / global".
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { NO_COUNTRY, byCountry } = require('../../scripts/ci/job-link-health');

const ROOT = require('../paths').ROOT;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf-8');

test('the bucket is named the way the product names it', () => {
  assert.strictEqual(NO_COUNTRY, 'Remote / global');
  assert.deepStrictEqual(byCountry([{ country: 'Egypt' }, { country: '' }, { country: null }]), { Egypt: 1, 'Remote / global': 2 });
  assert.deepStrictEqual(byCountry([]), {});
});

test('every writer that counts postings by country uses the same name', () => {
  for (const file of [
    'backend/lib/counts-from-files.js',
    'scripts/ingestion/ats-jobs-ingestion.js',
    'scripts/ci/verify-data-counts.js',
  ]) {
    assert.match(read(file), /'Remote \/ global'/, `${file} names the bucket`);
    assert.doesNotMatch(read(file), /'Unknown'/, `${file} does not invent a second name for it`);
  }
});

test('both shipped copies carry one bucket, not two, and the buckets add up', () => {
  for (const file of ['frontend/data/jobs-live.json', 'database/registry/jobs-live.json']) {
    const doc = JSON.parse(read(file));
    const byCountryMeta = (doc.meta && doc.meta.by_country) || {};
    assert.ok(!('Unknown' in byCountryMeta), `${file} has no Unknown bucket`);
    assert.ok('Remote / global' in byCountryMeta, `${file} names the no-country bucket`);
    assert.strictEqual(
      Object.values(byCountryMeta).reduce((sum, n) => sum + Number(n || 0), 0),
      doc.meta.rows_shipped,
      `${file}: the buckets add up to the rows shipped`,
    );
  }
});

test('the two copies agree on the meta the export compares', () => {
  const shipped = JSON.parse(read('frontend/data/jobs-live.json')).meta;
  const registry = JSON.parse(read('database/registry/jobs-live.json')).meta;
  assert.deepStrictEqual(registry.by_country, shipped.by_country);
});
