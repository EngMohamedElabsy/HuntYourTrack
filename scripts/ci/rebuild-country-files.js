#!/usr/bin/env node
'use strict';
/*
 * Rebuild country-courses.json and region-courses.json from the shipped catalogue.
 *
 * Both files are derived data: the country rail and the region list are counts of the rows the
 * catalogue holds, and until now the only thing that could write them was scripts/export/frontend-data.js
 * with a MySQL connection in front of it. So a change that reached the catalogue by another road - the
 * two restores on 23 December (0bb461d9, 4af0857a) - left the files 102 rows behind, and
 * tests/country-label.test.js went red for a week of commits while nothing could fix it without a
 * database.
 *
 * This reads the file the pages actually read, counts it with the same functions the export uses
 * (backend/lib/dataset-files.js countryCoursesFrom / regionCoursesFrom), and writes both. Run it
 * after any change that edits the catalogue in place, or when the country-label test says the two
 * disagree.
 *
 *   node scripts/ci/rebuild-country-files.js           # write both files
 *   node scripts/ci/rebuild-country-files.js --check   # say what would change, write nothing
 */
const fs = require('fs');
const path = require('path');
const { countryCoursesFrom, regionCoursesFrom } = require('../../backend/lib/dataset-files');

const ROOT = path.resolve(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');

function main() {
  const check = process.argv.includes('--check');
  const catalogue = JSON.parse(fs.readFileSync(path.join(DATA, 'courses-catalog.json'), 'utf8'));
  /* The same provider join the export uses, from the file this tree ships: the two producers of
     country-courses.json have to agree about a country a provider states and no row names. */
  const stated = new Map();
  try {
    for (const row of JSON.parse(fs.readFileSync(path.join(DATA, 'providers.json'), 'utf8'))) {
      const name = String((row && row.name) || '').trim();
      const country = String((row && row.country) || '').trim();
      if (name && country) stated.set(name, country);
    }
  } catch (err) { /* a tree without providers.json falls back to the rows' own country labels */ }
  /* ONE SPLIT, TWO FILES: the same provider join reaches both, because a row the join rescues for the
     country file must leave the region file with it - otherwise the same course is counted twice and
     the two files stop summing to the rows that name a place. */
  const files = [
    { name: 'country-courses.json', build: (rows) => countryCoursesFrom(rows, stated) },
    { name: 'region-courses.json', build: (rows) => regionCoursesFrom(rows, stated) },
  ];
  let changed = 0;
  for (const file of files) {
    const target = path.join(DATA, file.name);
    const built = JSON.stringify(file.build(catalogue), null, 2) + '\n';
    const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    if (built === current) {
      console.log(`[country-files] ${file.name} already holds the catalogue's counts`);
      continue;
    }
    changed += 1;
    if (check) {
      const before = JSON.parse(current || '{}');
      const after = JSON.parse(built);
      const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
      const deltas = [...keys].filter((k) => before[k] !== after[k]).map((k) => `${k}: ${before[k] === undefined ? 'absent' : before[k]} -> ${after[k]}`);
      console.log(`[country-files] ${file.name} would change on ${deltas.length} key(s): ${deltas.slice(0, 8).join(', ')}${deltas.length > 8 ? ', ...' : ''}`);
      continue;
    }
    fs.writeFileSync(target, built);
    console.log(`[country-files] ${file.name} rebuilt from ${catalogue.length} catalogue rows`);
  }
  if (check && changed) {
    console.error('[country-files] the derived files disagree with the catalogue: run node scripts/ci/rebuild-country-files.js');
    process.exit(1);
  }
}

main();
