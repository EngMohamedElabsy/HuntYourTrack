#!/usr/bin/env node
'use strict';
/*
 * The index a catalogue page reads must be able to finish every card it starts.
 *
 * A page reads frontend/data/catalogue-index.json for its count line, groups, filters and search,
 * and takes each drawn card's own row from the shard its id hashes to. Two ways that breaks
 * silently, both of them as a card that is blank where a photograph should be:
 *
 *   1. an id in the index that no shard holds - the page draws a row it can never complete;
 *   2. an id in the catalogue that the index does not describe - a course nobody can find.
 *
 * So this checks both directions, against the shipped files, using the same hash the page uses
 * (frontend/js/course-shard.js, whose SHARD_COUNT the shard builder is already held to).
 *
 * usage: node scripts/ci/verify-catalogue-index.js
 */
const fs = require('fs');
const path = require('path');
const SHARD = require('../../frontend/js/course-shard');

const ROOT = path.resolve(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const INDEX = path.join(DATA, 'catalogue-index.json');
const CATALOGUE = path.join(DATA, 'courses-catalog.json');
const SHARDS = path.join(DATA, 'course-shards');

function fail(lines) {
    for (const line of lines) console.error(line);
    console.error(`[catalogue-index] ${lines.length} problem(s); the page would draw cards it cannot complete`);
    process.exit(1);
}

function main() {
    for (const file of [INDEX, CATALOGUE]) {
        if (!fs.existsSync(file)) fail([`${path.relative(ROOT, file)} is missing; run node scripts/build/catalogue-index.js`]);
    }
    const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
    const catalogue = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
    const idAt = index.fields.indexOf('id');
    if (idAt < 0) fail(['catalogue-index.json has no id field']);

    const catalogueIds = new Set(Object.keys(catalogue).map((k) => String(catalogue[k].id)));
    const problems = [];

    const byShard = new Map();
    const ids = [];
    for (const row of index.rows) {
        const id = String(row[idAt]);
        ids.push(id);
        if (!catalogueIds.has(id)) problems.push(`index row ${id} is not a row of the catalogue`);
        const name = SHARD.shardName(id);
        if (!byShard.has(name)) byShard.set(name, []);
        byShard.get(name).push(id);
    }
    for (const id of catalogueIds) {
        if (!ids.includes(id) && problems.length < 50) problems.push(`catalogue row ${id} is not in the index`);
    }

    /* Every id the index names must be in the shard its own hash names - the page asks for exactly
       that file, and a row that lives in a different one is a card that never completes. */
    for (const [name, want] of byShard) {
        const file = path.join(SHARDS, name);
        if (!fs.existsSync(file)) { problems.push(`shard ${name} is missing (${want.length} index rows point at it)`); continue; }
        const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
        const missing = want.filter((id) => !doc[id]);
        if (missing.length) problems.push(`shard ${name} is missing ${missing.length} row(s) the index names, e.g. ${missing[0]}`);
    }

    if (problems.length) fail(problems.slice(0, 50));
    console.log(`[catalogue-index] ${index.rows.length} index rows, each with a row in the shard its id hashes to`);
}

if (require.main === module) main();
