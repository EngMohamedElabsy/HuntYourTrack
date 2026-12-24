#!/usr/bin/env node
'use strict';
/*
 * The registry's two index files say how many rows the files they summarise hold. Nothing kept them
 * true: database/registry/courses/index.json said 34,300 while the catalogue held 34,589, and the
 * only reader that noticed was a test written sixteen days after the file went stale.
 *
 * A number that describes another file has to be written in the run that writes that file, which is
 * the rule scripts/build/rebuild-derived.js exists for, so this runs as one of its steps. It reads
 * the shipped files - the ones the export and the sync just wrote - and stamps the count. It does not
 * touch updatedAt unless the count actually moved, so a night that changed nothing leaves the file
 * byte-identical instead of churning a date nobody reads.
 *
 *   node scripts/build/registry-index-counts.js           stamp what is stale, leave the rest
 *   node scripts/build/registry-index-counts.js --check   exit 1 if anything is stale, write nothing
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const CHECK = process.argv.includes('--check');

/* index file, the file it summarises, the key its count lives under, and how to count that file */
const PAIRS = [
    {
        index: 'database/registry/courses/index.json',
        source: 'frontend/data/courses-catalog.json',
        key: 'totalCourses',
        count: (doc) => (Array.isArray(doc) ? doc : (doc.rows || [])).length,
    },
    {
        index: 'database/registry/internships/index.json',
        source: 'frontend/data/opportunities.json',
        key: 'totalInternships',
        count: (doc) => (Array.isArray(doc) ? doc : (doc.rows || [])).length,
    },
];

const today = new Date().toISOString().slice(0, 10);
const stale = [];

for (const pair of PAIRS) {
    const indexFile = path.join(ROOT, pair.index);
    const sourceFile = path.join(ROOT, pair.source);
    if (!fs.existsSync(indexFile) || !fs.existsSync(sourceFile)) {
        console.log(`skip ${pair.index}: ${fs.existsSync(indexFile) ? pair.source : pair.index} is not there`);
        continue;
    }
    const doc = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
    const actual = pair.count(JSON.parse(fs.readFileSync(sourceFile, 'utf8')));
    if (Number(doc[pair.key]) === actual) {
        console.log(`ok ${pair.index}: ${pair.key} ${actual}`);
        continue;
    }
    stale.push(`${pair.index}: ${pair.key} says ${doc[pair.key]}, ${pair.source} holds ${actual}`);
    if (CHECK) continue;
    doc[pair.key] = actual;
    doc.updatedAt = today;
    fs.writeFileSync(indexFile, JSON.stringify(doc, null, 2) + '\n');
    console.log(`wrote ${pair.index}: ${pair.key} ${actual}`);
}

if (CHECK) {
    if (stale.length) {
        for (const line of stale) console.error(line);
        console.error(`[registry-index] ${stale.length} index count(s) outlived the file they describe; run node scripts/build/registry-index-counts.js`);
        process.exit(1);
    }
    console.log('[registry-index] both index counts match the files they summarise');
}
