#!/usr/bin/env node
'use strict';
/**
 * No two rows in a shipped file are one posting.
 *
 * The internships file held 307 rows for 301 postings on 24 December, and the page printed both
 * cards. The harvest had the rule that folds them and the committed file had never been through it,
 * so the fix is not only the repair: a file that nobody checks goes back. This is the check.
 *
 * The two identities are the ones the readers use, not new ones:
 *   - internships: backend/lib/posting-identity.js, the rule the harvest applies before it writes;
 *   - jobs: jobExternalId from backend/lib/job-identity.js, the id a saved posting is stored against.
 *
 * It names every id in every group rather than counting them, because a guard that says "3
 * duplicates" costs a second session to the first person who reads it.
 */
const fs = require('fs');
const path = require('path');
const { duplicateGroups } = require('../../backend/lib/posting-identity');
const { jobExternalId } = require('../../backend/lib/job-identity');

const ROOT = path.join(__dirname, '..', '..');

const FILES = [
    {
        rel: 'frontend/data/opportunities.json',
        noun: 'posting',
        rows: (doc) => (Array.isArray(doc) ? doc : doc.rows || doc.internships || []),
        groups: (rows) => duplicateGroups(rows)
    },
    {
        rel: 'frontend/data/jobs-live.json',
        noun: 'job',
        rows: (doc) => (Array.isArray(doc) ? doc : doc.jobs || doc.rows || []),
        groups: (rows) => {
            const by = new Map();
            for (const row of rows) {
                const key = jobExternalId(row);
                if (!key) continue;
                if (!by.has(key)) by.set(key, []);
                by.get(key).push(String((row && (row.id || row.external_id)) || key));
            }
            return [...by.values()].filter((ids) => ids.length > 1).map((ids) => [...ids].sort());
        }
    }
];

let failed = 0;
for (const file of FILES) {
    const full = path.join(ROOT, file.rel);
    if (!fs.existsSync(full)) {
        console.log(`ok ${file.rel}: not in this tree`);
        continue;
    }
    const rows = file.rows(JSON.parse(fs.readFileSync(full, 'utf-8')));
    const groups = file.groups(rows);
    if (!groups.length) {
        console.log(`ok ${file.rel}: ${rows.length} row(s), no two are one ${file.noun}`);
        continue;
    }
    failed += 1;
    const extra = groups.reduce((total, ids) => total + ids.length - 1, 0);
    console.error(`FAIL ${file.rel}: ${rows.length} rows hold ${groups.length} duplicate group(s), ${extra} extra row(s)`);
    for (const ids of groups) console.error(`  ${ids.join(' = ')}`);
}
if (failed) {
    console.error('[duplicates] fold them where the file is written, then run node scripts/ci/repair-internships.js');
    process.exit(1);
}
