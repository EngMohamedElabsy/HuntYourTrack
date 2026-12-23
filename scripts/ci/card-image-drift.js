#!/usr/bin/env node
'use strict';
/*
 * Has the picture changed at the source? This is the check that holding a copy buys.
 *
 * The card draws the provider's URL, and database/registry/card-images-stored.json holds the
 * sha256 of the bytes that URL served when it was last read. Nothing in the tree is a copy, so the
 * hash is the only thing that can tell a replaced picture from an unchanged one. This re-reads the
 * provider's URL, hashes what it serves now, and says one of four things per record:
 *
 *   same      the bytes are the bytes we stored; the card is showing what the page shows
 *   changed   the page serves something else now, and the card is drawing it, so the picture a
 *             reader sees has changed under them
 *             under a reader - and a person is told, because a changed picture is either a
 *             provider's redesign or the same trick that put a gambling poster on a course card
 *   gone      the URL no longer answers, or no longer answers with an image
 *   unknown   the request failed in a way that says nothing about the picture (timeout, 5xx)
 *
 * `changed` is not a verdict on its own. On 15 December the row that carried a gambling poster
 * had a source page that answered 200 with an image; only a hash of the bytes could have caught
 * it, and only because we kept the bytes we had seen before.
 *
 *   node scripts/ci/card-image-drift.js                 every stored record
 *   node scripts/ci/card-image-drift.js --limit 300     a bounded pass
 *   node scripts/ci/card-image-drift.js --strict        exit 1 when anything changed or vanished
 *   node scripts/ci/card-image-drift.js --json          machine-readable
 *
 * It writes nothing. When it reports `changed`, the record is out of date: run
 * scripts/covers/store-card-images.js --only-changed, which re-reads every source, records the new
 * hashes and the masked flag, and keeps no bytes.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fetchImage, sha256 } = require('../covers/store-card-images.js');

const ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST = path.join(ROOT, 'database', 'registry', 'card-images-stored.json');

const argv = process.argv.slice(2);
const flag = (n) => argv.includes('--' + n);
const opt = (n, d) => {
    const i = argv.indexOf('--' + n);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};

async function main() {
    let manifest;
    try {
        manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
    } catch (e) {
        console.error('no database/registry/card-images-stored.json: nothing is stored, so there is nothing to compare. Nothing to do.');
        return;
    }
    const entries = Object.entries(manifest.entries || {}).filter(([, e]) => e && e.source && e.sourceSha256);
    const limit = Number(opt('limit', 0));
    const work = limit > 0 ? entries.slice(0, limit) : entries;
    console.log(`stored records ${entries.length}, reading ${work.length} source url(s)`);

    const result = { same: [], changed: [], gone: [], unknown: [] };
    let cursor = 0;
    async function worker() {
        while (cursor < work.length) {
            const [key, entry] = work[cursor++];
            const got = await fetchImage(entry.source);
            if (!got.ok) {
                const verdict = ['status-404', 'status-410', 'not-an-image'].includes(got.reason) ? 'gone' : 'unknown';
                result[verdict].push({ key, source: entry.source, why: got.reason });
                continue;
            }
            const now = sha256(got.buf);
            if (now === entry.sourceSha256) result.same.push(key);
            else result.changed.push({ key, source: entry.source, was: entry.sourceSha256.slice(0, 12), now: now.slice(0, 12) });
        }
    }
    await Promise.all(Array.from({ length: 16 }, worker));

    if (flag('json')) {
        console.log(JSON.stringify({
            summary: { stored: entries.length, read: work.length, same: result.same.length, changed: result.changed.length, gone: result.gone.length, unknown: result.unknown.length },
            changed: result.changed, gone: result.gone, unknown: result.unknown,
        }, null, 2));
    } else {
        for (const c of result.changed.slice(0, 60)) console.log(`CHANGED ${c.key}: ${c.was} -> ${c.now}  ${c.source}`);
        for (const g of result.gone.slice(0, 60)) console.log(`GONE ${g.key}: ${g.why}  ${g.source}`);
        for (const u of result.unknown.slice(0, 20)) console.log(`UNKNOWN ${u.key}: ${u.why}  ${u.source}`);
        console.log(JSON.stringify({ stored: entries.length, read: work.length, same: result.same.length, changed: result.changed.length, gone: result.gone.length, unknown: result.unknown.length }));
    }
    if (flag('strict') && (result.changed.length || result.gone.length)) process.exit(1);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
