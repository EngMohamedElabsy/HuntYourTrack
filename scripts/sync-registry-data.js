'use strict';
/**
 * Copies the canonical registry files in database/registry/ into frontend/data/,
 * which is what the pages and the lite data layer read.
 *
 *   npm run data:sync
 *
 * Run it after replacing a registry file so the two copies cannot drift.
 *
 * courses-catalog.json is deliberately not in this list. The ingestion writes the catalogue to
 * frontend/data, database/registry and database/nosql in the same run, so copying the registry
 * copy forward here would only be able to overwrite a fresher catalogue with an older one: on
 * Dec 8 the registry copy still held enrolledCount and hashed dates from before the generator fix.
 * scripts/ci/verify-data-counts.js fails the build if the copies disagree.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const REGISTRY = path.join(ROOT, 'database', 'registry');
const DATA = path.join(ROOT, 'frontend', 'data');

const FILES = [
  'providers.json',
  'provider-courses.json',
  'provider-coverage.json',
  'sync-diff.json',
];

for (const file of FILES) {
  const from = path.join(REGISTRY, file);
  const to = path.join(DATA, file);
  if (!fs.existsSync(from)) {
    console.error(`[data:sync] missing ${path.relative(ROOT, from)}`);
    process.exitCode = 1;
    continue;
  }
  fs.copyFileSync(from, to);
  const bytes = fs.statSync(to).size;
  console.log(`[data:sync] ${file} -> frontend/data/${file} (${bytes} bytes)`);
}
