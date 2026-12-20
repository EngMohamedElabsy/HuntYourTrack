#!/usr/bin/env node
'use strict';
/*
 * Puts the copies we keep onto the maps the cards read, without rebuilding either map.
 *
 * scripts/covers/store-card-images.js writes frontend/data/card-images-stored.json. This takes
 * that manifest and does two things to the shipped maps, and nothing else:
 *
 *   1. frontend/data/card-images.json - each record with a stored copy gains `file`, the path we
 *      serve. Nothing else: the hashes and the sizes live in database/registry/card-images-stored.json,
 *      where scripts/ci/card-image-drift.js reads them, because the page never reads them. `url` is
 *      untouched: it is the provenance, and every check in scripts/ci that asks whether an image
 *      belongs to a row needs the page it came from, not our path to it.
 *   2. frontend/js/card-images.js - the same records point their SRC entry at our file. Every
 *      other entry keeps the URL it already had.
 *
 * It also removes a client-map entry that no longer has a record in the shipped data, and says
 * which. That is not housekeeping: on 15 December the spam purge removed
 * course:course-universidad-mayor-a89161 from frontend/data/card-images.json but nothing rebuilt
 * frontend/js/card-images.js, so the client map still carried the QQPALACE poster and the card for
 * that row - which has no thumbnail of its own - still painted it. The client map is the data; an
 * entry with no record is a picture of nothing.
 *
 * It is incremental on purpose. A full `node scripts/build/card-images.js` rebuilds both maps from
 * the catalogue, and would fold in every catalogue change since the last build; that is a
 * different job with a different diff, and it is not this one.
 *
 *   node scripts/build/apply-stored-images.js [--dry]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const MAP = path.join(DATA, 'card-images.json');
const MANIFEST = path.join(ROOT, 'database', 'registry', 'card-images-stored.json');
const CLIENT = path.join(ROOT, 'frontend', 'js', 'card-images.js');

const dry = process.argv.includes('--dry');

function readJson(file, dflt) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return dflt; }
}

function main() {
    const map = readJson(MAP, null);
    const manifest = readJson(MANIFEST, { entries: {} });
    if (!map) { console.error('frontend/data/card-images.json is missing or unreadable. Nothing was written.'); return; }
    const entries = manifest.entries || {};

    let applied = 0;
    const orphans = [];
    for (const [key, entry] of Object.entries(entries)) {
        const record = map[key];
        if (!record || record.tier !== 1) { orphans.push(key); continue; }
        if (!entry || !entry.file) continue;
        /* Only the path the card paints. The hashes, the byte count and the pixels stay in the
           registry: the page never reads them, and 7,501 of them in a file the site ships is
           weight for nothing. */
        record.file = entry.file;
        applied += 1;
    }

    const text = fs.readFileSync(CLIENT, 'utf8');
    const lines = text.split('\n');
    /* SRC is one entry per line and ART is one line; read either shape so a file written by an
       older build is still read correctly rather than silently mis-parsed. */
    const readBlock = (prefix) => {
        const i = lines.findIndex((line) => line.startsWith(prefix));
        if (i < 0) throw new Error(`frontend/js/card-images.js has no ${prefix.trim()} line`);
        if (lines[i].trim().endsWith(';')) {
            return { i, end: i, value: JSON.parse(lines[i].slice(prefix.length).replace(/;\s*$/, '')) };
        }
        const end = lines.findIndex((line, n) => n > i && line.trim() === '};');
        if (end < 0) throw new Error(`frontend/js/card-images.js has an unterminated ${prefix.trim()} block`);
        return { i, end, value: JSON.parse(lines.slice(i, end + 1).join('\n').slice(prefix.length).replace(/;\s*$/, '')) };
    };
    const srcBlock = readBlock('  var SRC = ');
    const artBlock = readBlock('  var ART = ');
    const src = srcBlock.value;
    const art = artBlock.value;

    let pointed = 0;
    for (const [key, entry] of Object.entries(entries)) {
        if (!map[key] || !entry || !entry.file) continue;
        /* A posting's picture is a mark or a banner, and SRC is the photograph slot: it is recorded
           on the record (`file`, the copy we serve) and left out of SRC, so the card draws it as a
           mark instead of cropping it as a cover. Same rule as scripts/build/card-images.js. */
        if (map[key].image) continue;
        if (src[key] !== entry.file) { src[key] = entry.file; pointed += 1; }
    }

    /* an entry in the client map with no record in the shipped data is a picture of nothing */
    const dropped = Object.keys(src).filter((key) => !map[key]);
    for (const key of dropped) { delete src[key]; delete art[key]; }

    const srcKeys = Object.keys(src);
    lines.splice(srcBlock.i, srcBlock.end - srcBlock.i + 1, '  var SRC = {',
        ...srcKeys.map((key, n) => `    ${JSON.stringify(key)}: ${JSON.stringify(src[key])}${n < srcKeys.length - 1 ? ',' : ''}`),
        '  };');
    const artAt = lines.findIndex((line) => line.startsWith('  var ART = ') || line.startsWith('  var ART = {'));
    const artEnd = lines[artAt].trim().endsWith(';') ? artAt : lines.findIndex((line, n) => n > artAt && line.trim() === '};');
    lines.splice(artAt, artEnd - artAt + 1, '  var ART = ' + JSON.stringify(art) + ';');

    console.log(`records with a stored copy: ${applied}`);
    console.log(`client map entries pointed at a stored file: ${pointed}`);
    if (dropped.length) console.log(`client map entries with no record in the data, removed: ${dropped.join(', ')}`);
    if (orphans.length) console.log(`stored files with no record in the shipped data (left alone, the manifest keeps them): ${orphans.slice(0, 10).join(', ')}${orphans.length > 10 ? ` and ${orphans.length - 10} more` : ''}`);
    if (dry) { console.log('--dry: nothing written'); return; }

    fs.writeFileSync(MAP, JSON.stringify(map) + '\n');
    fs.writeFileSync(CLIENT, lines.join('\n'));
    console.log('wrote frontend/data/card-images.json and frontend/js/card-images.js');
}

if (require.main === module) main();
