'use strict';
/**
 * Copies the canonical registry files in database/registry/ into frontend/data/,
 * which is what the pages and the lite data layer read.
 *
 *   npm run data:sync
 *
 * Run it after replacing a registry file so the two copies cannot drift.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const REGISTRY = path.join(ROOT, 'database', 'registry');
const DATA = path.join(ROOT, 'frontend', 'data');

const FILES = [
  'providers.json',
  'courses-catalog.json',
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
