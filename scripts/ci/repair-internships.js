#!/usr/bin/env node
'use strict';
/**
 * The internships file, brought back to what its own writer would write.
 *
 * Two faults, both fixed where the value is produced rather than where it is drawn:
 *
 * 1. Duplicates. `backend/lib/posting-identity.js` is the rule the harvest already calls before it
 *    writes this file, and the file it shipped on 24 December still held rows that rule folds: 307
 *    rows for 301 postings. The harvest runs the rule; the committed copy had never been through it.
 *
 * 2. Regions. 253 of the 307 rows recorded no region because the harvest reads a region off the
 *    provider record, and a provider's record says "North America" for every Amazon posting in the
 *    world. 238 of those rows carry a location the posting itself states; `backend/lib/internship-region.js`
 *    reads the country out of it.
 *
 * The two copies are one document (frontend/data/opportunities.json is the shipped copy,
 * database/registry/opportunities.json is the one the seed reads), so both are written the same way.
 *
 *   node scripts/ci/repair-internships.js          rewrite both copies
 *   node scripts/ci/repair-internships.js --check  exit 1 if either copy is not what the writer writes
 */
const fs = require('fs');
const path = require('path');
const { dedupePostings, preferRicher } = require('../../backend/lib/posting-identity');
const { deriveRegions } = require('../../backend/lib/internship-region');

const ROOT = path.join(__dirname, '..', '..');
const COPIES = ['frontend/data/opportunities.json', 'database/registry/opportunities.json'];
const check = process.argv.indexOf('--check') >= 0;

let stale = 0;
for (const rel of COPIES) {
    const file = path.join(ROOT, rel);
    if (!fs.existsSync(file)) continue;
    const current = fs.readFileSync(file, 'utf-8');
    const before = JSON.parse(current);
    const merged = dedupePostings(before, { prefer: preferRicher });
    const derived = deriveRegions(merged.rows);
    const text = `${JSON.stringify(derived.rows, null, 2)}\n`;
    if (text === current) {
        console.log(`[internships] ${rel}: ${before.length} rows, nothing to do`);
        continue;
    }
    stale += 1;
    console.log(`[internships] ${rel}: ${before.length} rows -> ${derived.rows.length} (${merged.dropped.length} folded as the same posting, ${derived.changed.length} region(s) derived, ${derived.underived.length} still state none)`);
    if (merged.dropped.length) console.log(`[internships] folded: ${merged.dropped.join(', ')}`);
    if (!check) fs.writeFileSync(file, text);
}
if (check && stale) {
    console.error(`[internships] ${stale} copy/copies are not what the writer would write: run node scripts/ci/repair-internships.js`);
    process.exit(1);
}
