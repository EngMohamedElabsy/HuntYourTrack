#!/usr/bin/env node
/*
 * The index a catalogue page reads before it reads the catalogue.
 *
 * WHY. frontend/data/courses-catalog.json is 37 MB raw / 8.0 MB gzipped and a catalogue page
 * fetches all of it before it can draw its first card: the count line, the group headers, the
 * filter rail and the search all need one field per row, and today they get it by loading the
 * whole row - 8.55 MB of which is description text and 5.95 MB of which is the photograph URL.
 *
 * So this writes the fields those four things actually read, as a header plus one array per row,
 * from the catalogue itself. It is derived, like the shards and the packed card map: a script
 * writes it, the nightly rebuilds it, and --check fails when it no longer agrees with the rows it
 * summarises. A page that reads this file and then fetches the row it is about to draw from the
 * shard it already fetches (data/course-shards/<NN>.json) never needs the 37 MB file at all.
 *
 * The field list is a decision, not an accident. `description` is deliberately not in it, and so is
 * the search text that used to carry it: descriptions are the largest field in the catalogue (8.55
 * MB), and shipping them for the search box measured 10.03 MB raw / 3.98 MB gzipped, about four
 * seconds at 8 Mbps on the first keystroke. That was judged not worth putting in front of a search
 * box, so search matches titles, providers, tracks and skills and stops reading descriptions. The
 * box says "Search courses, skills or providers" and never promised descriptions, so this makes the
 * label true rather than narrowing a promise. Anyone who wants description matching back is choosing
 * to pay those four seconds, and the measurement is in the record for them.
 *
 * usage: node scripts/build/catalogue-index.js [--check]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..', '..');
const CATALOGUE = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const OUT = path.join(ROOT, 'frontend', 'data', 'catalogue-index.json');
/* The text the search box matches, in its own file, for the moment a reader actually types. A page
   that is scrolled pays the 1.51 MB index; a page that is searched pays this as well, once, when
   the reader asked for it. */

/* What the count line, the group headers, the filter rail, the search ranking and the card's own
   text need. Everything else - description, enrollmentUrl, source_url, skills - stays in the row
   the shard serves. */
const FIELDS = [
    'id', 'title', 'provider', 'platform', 'track', 'faculty',
    'duration', 'level', 'language', 'isFree', 'certificate', 'region', 'type', 'skills'
];

function build() {
    const doc = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
    const ids = Object.keys(doc);
    const rows = new Array(ids.length);
    for (let i = 0; i < ids.length; i += 1) {
        const row = doc[ids[i]];
        const out = new Array(FIELDS.length);
        for (let f = 0; f < FIELDS.length; f += 1) {
            const value = row[FIELDS[f]];
            out[f] = value === undefined || value === null ? '' : value;
        }
        rows[i] = out;
    }
    return { v: 1, fields: FIELDS, rows };
}

function main() {
    const check = process.argv.includes('--check');
    const index = build();
    const indexText = JSON.stringify(index);
    const gz = zlib.gzipSync(indexText, { level: 6 }).length;
    const catalogueGz = zlib.gzipSync(fs.readFileSync(CATALOGUE), { level: 6 }).length;
    console.log(`frontend/data/catalogue-index.json: ${index.rows.length} rows, ${(indexText.length / 1048576).toFixed(2)} MB raw / ${(gz / 1048576).toFixed(2)} MB gzipped (the catalogue is ${(catalogueGz / 1048576).toFixed(2)} MB gzipped)`);
    if (check) {
        const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
        if (current !== indexText) {
            console.error('[catalogue-index] the shipped index does not describe the shipped catalogue; rebuild it');
            process.exit(1);
        }
        console.log('[catalogue-index] the index describes the catalogue it ships with');
        return;
    }
    fs.writeFileSync(OUT, indexText);
}

if (require.main === module) main();
module.exports = { build, FIELDS, OUT };
