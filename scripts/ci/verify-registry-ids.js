#!/usr/bin/env node
'use strict';
/**
 * No registry lists the same id twice, because every reader that builds a Map from one keeps only
 * the last record and says nothing. backend/lib/registry-ids.js holds the list of registries and the
 * rule - the seed reads it through data-inputs.readRegistry, so a duplicate stops the seed too - and
 * this is the check that runs it over the files, before anything is seeded or exported.
 *
 *   node scripts/ci/verify-registry-ids.js
 */
const guard = require('../../backend/lib/registry-ids');

const problems = guard.allDuplicates();
if (!problems.length) {
  console.log(`ok registry ids: ${guard.REGISTRIES.length} container(s) across the registries, `
    + 'each id appears once');
  process.exit(0);
}
console.error(`\nFAIL: ${problems.length} duplicate id line(s) in the registries\n`);
for (const line of problems) console.error(line);
console.error('\nA second record for an id does not merge and does not overwrite: it makes the first '
  + 'one unreachable for every reader that builds a Map keyed by id. Merge the records into one.');
process.exit(1);
