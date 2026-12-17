#!/usr/bin/env node
'use strict';
/*
 * Removes Coursera's printed rating from the copies of their posters we serve, and records which
 * copies came out clean.
 *
 * Why: the XDP poster prints the course's rating and student count inside the picture. A card that
 * paints it shows two ratings at once - ours in the chip, theirs in the JPEG - and theirs cannot be
 * corrected when the course page moves on. See scripts/covers/xdp-rating-band.js for how the band is
 * found and why a fixed strip is not used.
 *
 * What it writes: for every manifest entry whose source URL is XDP artwork, a masked file under the
 * same provider directory, named with the hash of the new bytes, with the old file removed; and
 * `masked: true` on the entry. A poster the mask cannot clean keeps its file untouched and gets
 * `masked: false`, so the card falls back to its plate rather than painting a number we know is
 * wrong. `masked` is only ever true when the residue check passed.
 *
 *   npm i --no-save sharp
 *   node scripts/covers/mask-scored-covers.js --plan     what would be masked, write nothing
 *   node scripts/covers/mask-scored-covers.js --limit 300  mask up to 300 not yet decided
 *   node scripts/covers/mask-scored-covers.js --run      mask everything not yet decided
 *   node scripts/covers/mask-scored-covers.js --redo     re-decide entries already marked
 *
 * Resumable: an entry with `masked` set is not looked at again unless --redo is passed, so a bounded
 * run can be repeated until the plan is empty.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { maskBuffer } = require('./xdp-rating-band');

const ROOT = path.resolve(__dirname, '..', '..');
const MANIFEST = path.join(ROOT, 'database', 'registry', 'card-images-stored.json');
const XDP = /meta_images\/generated\/XDP\//i;

const argv = process.argv.slice(2);
const flag = (n) => argv.includes('--' + n);
const opt = (n, d) => {
    const i = argv.indexOf('--' + n);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const slug = (value, max) => {
    const s = String(value == null ? '' : value)
        .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return (s || 'unknown').slice(0, max || 60).replace(/-+$/g, '') || 'unknown';
};

async function main() {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
    const entries = manifest.entries || {};
    const keys = Object.keys(entries).filter((k) => entries[k] && entries[k].file && XDP.test(String(entries[k].source || '')));
    const redo = flag('redo');
    const pending = keys.filter((k) => redo || typeof entries[k].masked !== 'boolean');
    const limit = Number(opt('limit', 0)) || pending.length;
    const todo = pending.slice(0, limit);
    console.log(`xdp posters in the manifest: ${keys.length}; already decided: ${keys.length - pending.length}; in this run: ${todo.length}`);
    if (flag('plan')) return;

    let masked = 0;
    const failed = [];
    for (const key of todo) {
        const entry = entries[key];
        const abs = path.join(ROOT, 'frontend', entry.file);
        if (!fs.existsSync(abs)) { entry.masked = false; entry.maskedReason = 'file-missing'; failed.push(key); continue; }
        const before = fs.readFileSync(abs);
        /* The first pass reads ink against the dominant background, which is what finds the band on a
           saturated poster. A pale poster - white rating text on a light ground - does not clear that
           distance, so the same band is tried again with a gentler one before the cover is given up.
           The fill and the residue check are identical; only the threshold for calling a pixel ink
           changes, and a poster that still will not come clear is recorded as unmasked. */
        let res = await maskBuffer(before);
        if (!res.ok) res = await maskBuffer(before, 45);
        if (!res.ok) {
            entry.masked = false;
            entry.maskedReason = res.reason;
            failed.push(key);
            continue;
        }
        const hash = sha256(res.buf);
        const id = key.split(':').slice(1).join(':');
        const dir = path.dirname(entry.file);
        const name = slug(id, 70) + '-' + hash.slice(0, 8) + '.webp';
        const rel = path.join(dir, name).split(path.sep).join('/');
        fs.writeFileSync(path.join(ROOT, 'frontend', rel), res.buf);
        if (rel !== entry.file) { try { fs.unlinkSync(abs); } catch (e) { /* already gone */ } }
        entry.file = rel;
        entry.sha256 = hash;
        entry.bytes = res.buf.length;
        entry.masked = true;
        entry.maskedAt = new Date().toISOString().slice(0, 10);
        masked += 1;
        if ((masked + failed.length) % 200 === 0) {
            fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + '\n');
            console.log(`  ${masked} masked, ${failed.length} left alone`);
        }
    }
    manifest.about = (manifest.about || '') .replace(/\s*masked:[^.]*\./, '');
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + '\n');
    console.log(`masked ${masked}, left alone ${failed.length}, of ${todo.length} in this run`);
    const left = Object.keys(entries).filter((k) => entries[k] && entries[k].file && XDP.test(String(entries[k].source || '')) && typeof entries[k].masked !== 'boolean');
    console.log(`still undecided: ${left.length}`);
}

main().catch((e) => { console.error(e && e.message); process.exit(1); });
