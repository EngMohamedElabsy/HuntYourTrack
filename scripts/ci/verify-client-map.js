#!/usr/bin/env node
'use strict';
/*
 * The card's picture map and the card's data have to be the same map.
 *
 * WHICH FILE IS THE RECORD: frontend/data/card-images.json. That is the shipped data, the file
 * scripts/build/card-images.js writes and the file every check in scripts/ci reads. The map the
 * browser loads is frontend/js/card-images.js, and its SRC table is a copy of that record in the
 * shape a card can read without a request. A copy with no rebuild step is a copy that goes stale,
 * and this repository has already paid for that: on 15 December the spam purge removed
 * course:course-universidad-mayor-a89161 from the data, nothing rebuilt the client map, and the
 * card for that row - which has no thumbnail of its own - kept painting a QQPALACE gambling poster
 * from the stale copy. It was live until the map was fixed.
 *
 * What this fails on, all of it against frontend/data/card-images.json:
 *   stale    a client SRC entry whose key has no record in the data (a picture of nothing)
 *   wrong    a client SRC entry that is neither the stored file nor the source URL the data carries
 *   missing  a record the data says has a picture, with no client SRC entry (the card loses it)
 *
 * What it reports and does not fail on, and why each one is not the poster:
 *   an ART entry with no record. ART is a track index, not a picture - the plate is drawn in the
 *     browser from the record id and claims nothing - so a leftover ART entry paints a designed
 *     plate where a stale SRC would paint a stranger's poster.
 *   a stale SRC entry whose id is recorded as merged away in database/registry/merged-course-ids.json.
 *     A merge removes a row on purpose, records the pair, and leaves the map so a saved roadmap or
 *     favourite keeps resolving; no card asks for that id any more, so the entry is dead weight
 *     rather than a picture of something that is gone. Without this, the night that lands a merge
 *     would fail on the row the merge itself created, and the fix would be to weaken the check that
 *     caught the poster. A stale entry for any id the merge pass did not remove is still a failure.
 *
 *   node scripts/ci/verify-client-map.js            exit 1 on any of the three above
 *   node scripts/ci/verify-client-map.js --json     machine-readable
 *   node scripts/ci/verify-client-map.js --client <file> --data <file>   check another pair of files
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const opt = (n, d) => {
    const i = argv.indexOf('--' + n);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const DATA = path.resolve(opt('data', path.join(ROOT, 'frontend', 'data', 'card-images.json')));
const CLIENT = path.resolve(opt('client', path.join(ROOT, 'frontend', 'js', 'card-images.js')));
const MERGED = path.resolve(opt('merged', path.join(ROOT, 'database', 'registry', 'merged-course-ids.json')));

/* The ids the merge pass removed, with the survivor each one resolves to. Read as a set of ids: a
   key in this map is an identity that was retired on purpose and written down, not a row that
   vanished. A missing or unreadable map is not an excuse to pass - it just means nothing is
   excused, which is the strict reading. */
function readMergedAway(file) {
    try {
        const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
        const alias = doc && (doc.alias || doc);
        return new Set(Object.keys(alias || {}));
    } catch (err) {
        return new Set();
    }
}

function readClientMap(file) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const readBlock = (prefix) => {
        const i = lines.findIndex((line) => line.startsWith(prefix));
        if (i < 0) throw new Error(`${path.basename(file)} has no ${prefix.trim()} line`);
        if (lines[i].trim().endsWith(';')) {
            return JSON.parse(lines[i].slice(prefix.length).replace(/;\s*$/, ''));
        }
        const end = lines.findIndex((line, n) => n > i && line.trim() === '};');
        if (end < 0) throw new Error(`${path.basename(file)} has an unterminated ${prefix.trim()} block`);
        return JSON.parse(lines.slice(i, end + 1).join('\n').slice(prefix.length).replace(/;\s*$/, ''));
    };
    /* MARK carries a posting's picture: the builder keeps a mark out of SRC on purpose, because SRC
       is the photograph slot and a mark put there is cropped to a cover. A picture is present in the
       client if it is in either map, so the check reads both. */
    let mark = {};
    try { mark = readBlock('  var MARK = '); } catch (err) { mark = {}; }
    return { src: readBlock('  var SRC = '), art: readBlock('  var ART = '), mark: mark };
}

function main() {
    const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    const { src, art, mark } = readClientMap(CLIENT);
    const mergedAway = readMergedAway(MERGED);

    const stale = [];
    const retired = [];
    const wrong = [];
    const missing = [];
    for (const [key, value] of Object.entries(src)) {
        const record = data[key];
        if (!record) {
            const id = key.slice(key.indexOf(':') + 1);
            if (mergedAway.has(id)) retired.push({ key, src: value });
            else stale.push({ key, src: value });
            continue;
        }
        const expected = record.file || (record.tier === 1 ? record.url : '');
        if (!expected || value !== expected) wrong.push({ key, src: value, expected: expected || '(no picture in the data)' });
    }
    for (const [key, record] of Object.entries(data)) {
        if (!record) continue;
        const hasPicture = !!record.file || (record.tier === 1 && !!record.url);
        if (hasPicture && !src[key] && !mark[key]) missing.push({ key, expected: record.file || record.url });
    }
    const orphanArt = Object.keys(art).filter((key) => !data[key]);

    const summary = {
        data: path.relative(ROOT, DATA),
        client: path.relative(ROOT, CLIENT),
        records: Object.keys(data).length,
        clientSrc: Object.keys(src).length,
        clientMark: Object.keys(mark).length,
        stale: stale.length,
        retired: retired.length,
        wrong: wrong.length,
        missing: missing.length,
        orphanArt: orphanArt.length,
    };

    if (argv.includes('--json')) {
        console.log(JSON.stringify({ summary, stale, retired, wrong, missing, orphanArt }, null, 2));
    } else {
        for (const s of stale.slice(0, 40)) console.log(`STALE ${s.key}: the client map paints ${s.src}, and the data has no record for it`);
        for (const w of wrong.slice(0, 40)) console.log(`WRONG ${w.key}: the client map paints ${w.src}, the data says ${w.expected}`);
        for (const m of missing.slice(0, 40)) console.log(`MISSING ${m.key}: the data has ${m.expected}, the client map has no entry`);
        if (retired.length) console.log(`note: ${retired.length} client entr(y/ies) for a record the merge pass removed, so no card asks for them: ${retired.slice(0, 8).map((r) => r.key).join(', ')}`);
        if (orphanArt.length) console.log(`note: ${orphanArt.length} art entr(y/ies) with no record, painting a generated plate and nothing else: ${orphanArt.slice(0, 8).join(', ')}`);
        console.log(JSON.stringify(summary));
    }
    if (stale.length || wrong.length || missing.length) process.exit(1);
}

if (require.main === module) main();
module.exports = { readClientMap };
