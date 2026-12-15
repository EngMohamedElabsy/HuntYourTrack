#!/usr/bin/env node
'use strict';
/*
 * Writes the figures README.md prints from the files they copy.
 *
 * The README states the catalogue's counts, the jobs meta block's counts and two dates, and every one
 * of them moves when the harvest changes the data. The guard reads them back and refuses a build where
 * they disagree, and its instruction is to correct the README, never the count - so this is the writer
 * that instruction assumes. Before it existed the nightly could only ever commit a night in which
 * nothing changed, which is no night at all.
 *
 * Every figure comes from counts.json, the jobs meta block, the manual postings document, the catalogue
 * or the connector registry. If one has no source the run stops and names it rather than writing a
 * zero or leaving a stale number, and the locators are the guard's own, so a figure the check reads
 * cannot be missed here.
 */
const fs = require('fs');
const path = require('path');
const { expectedFigures, rewriteReadme } = require('./lib/readme-figures');

const ROOT = path.join(__dirname, '..', '..');
const README = path.join(ROOT, 'README.md');

const before = fs.readFileSync(README, 'utf-8');
const { readme, problems, changed } = rewriteReadme(before, expectedFigures(ROOT));

if (problems.length) {
    for (const problem of problems) console.error(`README ${problem}`);
    console.error('');
    console.error(`${problems.length} figure(s) in README.md cannot be written from the data files. The README is a`);
    console.error('copy of counts.json and the jobs meta block; a figure with no source is a figure nobody can');
    console.error('check, so this stops rather than writing a zero or leaving the old number in place.');
    process.exit(1);
}

if (!changed) {
    console.log('README figures: already what the data files say');
    process.exit(0);
}

fs.writeFileSync(README, readme, 'utf-8');
console.log(`README figures: ${changed} corrected from counts.json and the jobs meta block`);
