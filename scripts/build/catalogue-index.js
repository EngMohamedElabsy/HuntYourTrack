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
   the shard serves.

   thumbnail and instructor are here because the card paints them before anything else can arrive:
   the cover is the record's own picture where it has one, and the line under the title names the
   person who teaches it. Leaving them out did not make the page lighter in any way a reader would
   notice (they cost 0.02 MB gzipped between them, against the 1.30 MB the picture adds) - it made
   every card draw a designed plate and lose its teacher until its shard answered, which is a
   different page. The one thing a card waits for is its description, and that is the fill the page
   does in the frame after the card is drawn. */
const FIELDS = [
    'id', 'title', 'provider', 'platform', 'track', 'faculty',
    'duration', 'level', 'language', 'isFree', 'certificate', 'region', 'type', 'skills',
    'thumbnail', 'instructor',
    /* 23 December: the rating and its review count were left out of the index, and the card that
       drew from the index stopped printing them - the figure was on every card that had one before
       the index read landed (#3160), and gone after it. The card's rating pill is data, not
       decoration: it is the only number on the card that says how the course was received. Two
       small fields, and a row that has neither carries an empty string, which the card reads as
       "no rating" and prints nothing for. */
    'rating', 'reviewsCount',
    /* 23 December: topics. 3,282 catalogue rows carry a topics list and the card draws it as the pill
       row under the track row - but the index the card draws from never carried the field, so the row
       was empty on every card the index drew. Same fault as the rating an hour ago: the surface and
       the data both existed and the index in between dropped one of them. */
    'topics',
    /* 23 December, found by the new guard test (tests/catalogue-index-covers-card-fields.test.js) the
       first time it ran: the card's back face prints "Certificate", "Taught" and "Course no." from
       these three, and the index carried none of them, so the flip face of every index-drawn card
       has been missing those facts in silence. */
    'license', 'asTaughtIn', 'courseNumber'
];

function build() {
    const doc = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
    /* The person who teaches a course is not in the catalogue: it lives in its own file, written
       from Coursera's own public API (scripts/ingestion/coursera-instructors.js). The card prints
       that name under the title, so the index carries the first one - the same first name the
       credit line prints - and a row whose course has none carries an empty string. */
    const creditsPath = path.join(ROOT, 'frontend', 'data', 'course-instructors.json');
    const credits = fs.existsSync(creditsPath) ? (JSON.parse(fs.readFileSync(creditsPath, 'utf8')).courses || {}) : {};
    const ids = Object.keys(doc);
    const rows = new Array(ids.length);
    for (let i = 0; i < ids.length; i += 1) {
        const row = doc[ids[i]];
        /* The credits file is keyed by the course's own id, which is not the catalogue object's key
           (the file's rows are numbered, their `id` is the course id every page uses). */
        const names = Array.isArray(credits[String(row && row.id)]) ? credits[String(row && row.id)] : [];
        const out = new Array(FIELDS.length);
        for (let f = 0; f < FIELDS.length; f += 1) {
            if (FIELDS[f] === 'instructor') {
                out[f] = String(names[0] || '');
                continue;
            }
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
