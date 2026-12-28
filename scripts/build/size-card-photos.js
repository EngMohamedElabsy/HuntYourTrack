#!/usr/bin/env node
/*
 * Card photographs, asked for at the size a card draws them.
 *
 * A catalogue row publishes its picture through Coursera's own image proxy
 * (d3njjcbhbojbot.cloudfront.net/api/utilities/v1/imageproxy/<source>). With no query the
 * proxy answers with the source file untouched: measured on 22 December 2026, one card's
 * photograph was 659 KB and another 1.9 MB, drawn on screen at 340x190.
 *
 * The same proxy takes `auto=format,compress&w=<pixels>`, so the same photograph is asked for
 * at 900 px wide - a little over twice the width a card draws, which keeps it sharp on a
 * retina screen - and comes back at about 58 KB. Nothing about the picture changes: it is
 * the provider's own photograph of the same record, and the rule that a card may only show a
 * picture it can justify (a reviewed cover, or the record's own published image) is untouched
 * because the URL still points at the same image, only smaller.
 *
 * The rewrite is textual on purpose: it edits only the URL inside each JSON string, so the
 * shipped files keep their exact formatting and a nightly sync can run it again safely.
 * Running it twice changes nothing, because a URL that already carries a query is left alone.
 *
 * usage: node scripts/build/size-card-photos.js            rewrite
 *        node scripts/build/size-card-photos.js --check     say what it would rewrite, write nothing
 *        node scripts/build/size-card-photos.js --enforce    rewrite, then fail if any URL is still
 *                                                           unsized - the nightly's gate, so a run
 *                                                           that published full-size URLs goes red
 *                                                           instead of quiet
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');

/* The rule itself lives in scripts/build/photo-size.js, which the export also calls on its way out:
   one rule, one place, so a repair run and a nightly export cannot ask for different sizes. */
const { sizeUrl, PROXY, CARD_WIDTH } = require('./photo-size');

const FILES = [
    'courses-catalog.json',
    'jobs-live.json',
    'opportunities.json',
    'provider-courses.json',
    'manual-postings.json',
    'card-images-og.json',
    /* The home page's strip ships its own 60 rows with their photographs, and it was the one
       frontend/data file the rewrite did not cover: the Data Path job failed its data:check on
       22 December with "home.json: 51 row(s) differ in content (thumbnail on 51)", every one of
       them a photograph still asked for at full size while the catalogue asked at 900px. */
    'home.json'
];

/* The catalogue ships in two copies: the pages read frontend/data and the seed reads
   database/registry. A photograph has to be asked for at the same size in both, and it was not: the
   rewrite ran over the shipped copy and the shards only, while the copy the harvest writes kept the
   full-size URL. A run then failed its own count check with 26,453 rows differing in content - every
   photographed course, one string apart - and the check was right. The size belongs to the catalogue,
   not to one of its copies.

   The list held a third path, database/mongodb/courses-catalog.json, for a year after 60c3d498 deleted
   that file. A copy that does not exist cannot be held to anything, and a writer that keeps naming it
   recreates it the first time someone runs the step on a tree where it has come back. */
/* THE THIRD HAND ON THE RECORD. The harvest composes database/registry/courses-catalog.json and is
   its only writer; this step rewrites one field of it in place, for every photographed row, and is
   idempotent - a second run changes nothing. It is named here so nobody has to work it out again:
   two hands writing rows is a fault, one hand rewriting a single field for every row is a
   projection. */
const CATALOGUE_COPIES = [
    path.join(ROOT, 'database', 'registry', 'courses-catalog.json'),
];

/* The detail page's fast path ships the catalogue again as 128 shards, and the catalogue pages
   hydrate rows from them too: measured on 22 December, half the photographs on the first screen
   came from a shard, not from the catalogue, so the shards carry the same rewrite. */
const SHARD_DIR = path.join(DATA, 'course-shards');

/* Only a URL that ends the JSON string - no query yet - is rewritten, so a second run is a no-op
   and a URL already carrying a size is never given a second query. */


/* One URL, appended directly. sizeText() from photo-size.js is written to run over JSON text and
   its match requires the URL to end a string, so calling it on a bare URL matches nothing and hands
   the URL back unchanged - which is how this file once reported 52,872 rewrites over a tree it had
   not touched. The append is here, and photo-size.js holds the width and the pattern. */
function sizeOne(url) {
    return sizeUrl(url);
}

function run(check) {
    let totalRewritten = 0;
    for (const name of FILES) {
        const file = path.join(DATA, name);
        if (!fs.existsSync(file)) continue;
        const before = fs.readFileSync(file, 'utf8');
        let n = 0;
        const after = before.replace(PROXY, (url) => { n += 1; return sizeOne(url); });
        if (!check && n) fs.writeFileSync(file, after);
        totalRewritten += n;
        console.log(`${name}: ${n} photo URL${n === 1 ? '' : 's'} ${check ? 'would be' : ''} asked for at ${CARD_WIDTH}px (${(before.length / 1048576).toFixed(1)} MB -> ${(after.length / 1048576).toFixed(1)} MB)`);
    }
    for (const file of CATALOGUE_COPIES) {
        if (!fs.existsSync(file)) continue;
        const before = fs.readFileSync(file, 'utf8');
        let n = 0;
        const after = before.replace(PROXY, (url) => { n += 1; return sizeOne(url); });
        if (!check && n) fs.writeFileSync(file, after);
        totalRewritten += n;
        console.log(`${path.relative(ROOT, file)}: ${n} photo URL${n === 1 ? '' : 's'} ${check ? 'would be' : ''} asked for at ${CARD_WIDTH}px`);
    }
    if (fs.existsSync(SHARD_DIR)) {
        let shards = 0;
        for (const name of fs.readdirSync(SHARD_DIR)) {
            if (!name.endsWith('.json')) continue;
            const file = path.join(SHARD_DIR, name);
            const before = fs.readFileSync(file, 'utf8');
            let n = 0;
            const after = before.replace(PROXY, (url) => { n += 1; return sizeOne(url); });
            if (n && !check) fs.writeFileSync(file, after);
            if (n) shards += 1;
            totalRewritten += n;
        }
        console.log(`course-shards/: ${shards} shard files carry the same rewrite`);
    }
    console.log(`${check ? 'would rewrite' : 'rewrote'} ${totalRewritten} photo URLs`);
    return totalRewritten;
}

if (require.main === module) {
    const check = process.argv.includes('--check');
    const enforce = process.argv.includes('--enforce');
    if (!check) run(false);
    if (enforce) {
        /* After the rewrite, nothing may still carry a proxy URL with no size on it. This is the
           gate the nightly runs: a harvest that writes the catalogue again, or a new data file that
           ships photographs, fails here rather than on a reader's connection. */
        const left = run(true);
        if (left > 0) {
            console.error(`[card-photos] ${left} photograph URL(s) are still asked for at full size; refusing to publish`);
            process.exit(1);
        }
        console.log('[card-photos] every photograph is asked for at card size');
    } else if (check) run(true);
}

module.exports = { run, CARD_WIDTH, FILES, CATALOGUE_COPIES, PROXY };
