#!/usr/bin/env node
'use strict';
/*
 * Keeps our own copy of every picture a card paints, and the source URL beside it.
 *
 * WHY THIS EXISTS. Until now a card pointed its <img> at whatever URL the provider's page
 * published. That URL is not a fact we hold: the file behind it can be replaced at any time, and
 * on 15 December one was. A course row's picture came from a page that had been poisoned and the
 * card painted a gambling poster, and nothing in the repository could tell anyone the picture had
 * changed, because the repository never had the picture - only a link to it.
 *
 * WHAT IS STORED, AND WHAT IT IS NOT. What is stored is a copy of the image each source page
 * published for its own record, re-encoded to the size a card slot draws. It is kept so the card
 * can be served from this site and so the bytes can be compared against what the page serves now.
 * It is not a claim of ownership: a provider's course art, and a provider's mark, are the
 * provider's. The README already says the logos are the providers' own marks and the same holds
 * here. Nothing in this file relicenses them, and nothing here draws, generates or substitutes
 * one provider's picture for another's.
 *
 * WHAT ONE RECORD GETS. The bytes as served (hashed, then discarded), a card-size rendition kept
 * at frontend/assets/card-images/<provider>/<record>.<hash>.webp, and a manifest entry in
 * frontend/data/card-images-stored.json carrying the source URL, the sha256 of the bytes the
 * source served, the sha256 of the file we wrote, its size and its pixels. The hash of the source
 * bytes is the point: it is what lets scripts/ci/card-image-drift.js say "this picture changed"
 * instead of "this picture looks wrong".
 *
 * A card with no stored copy is not broken. It keeps the provider URL it has today, or the plate
 * drawn from its own id, exactly as before; the stored copy is an improvement, never a
 * requirement. scripts/build/card-images.js only rewrites an entry when a stored file exists.
 *
 *   npm i --no-save sharp        (the same ad-hoc install scripts/build-flags-sprite.mjs uses)
 *   node scripts/covers/store-card-images.js --plan          what is missing, write nothing
 *   node scripts/covers/store-card-images.js --limit 300     store up to 300 missing pictures
 *   node scripts/covers/store-card-images.js --limit 300 --spread  an evenly spaced 300, so a
 *                                                            bounded run is not one provider
 *   node scripts/covers/store-card-images.js --run           store everything missing
 *   node scripts/covers/store-card-images.js --only-changed  re-read every source, re-store the
 *                                                            ones whose bytes no longer match
 *   node scripts/covers/store-card-images.js --report        sizes and counts, write nothing
 *   node scripts/covers/store-card-images.js --prune         delete files no entry points at
 *
 * Resumable: a record with a stored entry is not fetched again unless --refresh or --only-changed
 * is passed. A site that answers 403 or 429 has said no: that host is dropped for the rest of the
 * run and the record is recorded as refused, not retried and not worked around.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const STORE_DIR = path.join(ROOT, 'frontend', 'assets', 'card-images');
/* A build record, not a page payload: it lives with the other registries, so the published
   site does not carry 4.6 MB of hashes nothing in the browser reads. */
const MANIFEST = path.join(ROOT, 'database', 'registry', 'card-images-stored.json');
const MAP = path.join(DATA, 'card-images.json');

// It says what it is, so a site owner can tell who is asking and ask us to stop.
const UA = 'HuntYourTrack-card-images/1.0 (+https://github.com/EngMohamedElabsy/HuntYourTrack)';
const MAX_IMAGE = 12 * 1024 * 1024;
const TIMEOUT_MS = 20000;
const PER_HOST_MS = 340;          // ~3 requests a second to any one host, and no more
const CONCURRENCY = 16;
const WIDTH = 480;                // the card slot is ~380-420 CSS px; 480 covers it at 1x
const QUALITY = 68;

const argv = process.argv.slice(2);
const flag = (n) => argv.includes('--' + n);
const opt = (n, d) => {
    const i = argv.indexOf('--' + n);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};

const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return d; } };
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/* A name a reviewer can read: the provider first, then the record, then the first eight
 * characters of the file's own hash. The hash in the name is what makes a changed picture a new
 * URL, so a browser holding the old copy cannot show it under the new one. */
function slug(value, max) {
    const s = String(value == null ? '' : value)
        .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return (s || 'unknown').slice(0, max || 60).replace(/-+$/g, '') || 'unknown';
}

function targetPath(provider, id, hash) {
    const dir = slug(provider, 48);
    const name = slug(id, 70) + '-' + hash.slice(0, 8) + '.webp';
    return { dir, name, rel: `assets/card-images/${dir}/${name}` };
}

/* What a fetched body is, from its own first bytes. A server can answer 200 with an HTML error
 * page and a content type of image/jpeg; the magic number cannot lie about it. */
function sniff(buf) {
    if (!buf || buf.length < 12) return '';
    if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
    if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
    if (buf.slice(0, 3).toString('latin1') === 'GIF') return 'image/gif';
    if (buf.slice(0, 2).toString('latin1') === 'BM') return 'image/bmp';
    if (buf.slice(4, 12).toString('latin1') === 'ftypavif') return 'image/avif';
    return '';
}

/* One request a time per host, hosts in parallel: a second to Coursera costs Udemy nothing, and
 * a site that sees sixteen requests at once has a fair reason to stop answering. */
const hostQueue = new Map();
const stopped = new Map();
function schedule(host, task) {
    const now = Date.now();
    const last = hostQueue.get(host) || 0;
    const at = Math.max(now, last);
    hostQueue.set(host, at + PER_HOST_MS);
    return new Promise((resolve) => setTimeout(resolve, at - now)).then(task);
}

async function fetchImage(url) {
    const host = (() => { try { return new URL(url).host; } catch (e) { return ''; } })();
    if (!host) return { ok: false, reason: 'bad-url' };
    if (stopped.has(host)) return { ok: false, reason: 'host-refused', host };
    return schedule(host, async () => {
        try {
            const res = await fetch(url, {
                headers: { 'user-agent': UA, accept: 'image/avif,image/webp,image/*,*/*;q=0.8' },
                redirect: 'follow',
                signal: AbortSignal.timeout(TIMEOUT_MS),
            });
            if (res.status === 403 || res.status === 429) {
                stopped.set(host, res.status);
                return { ok: false, reason: 'host-refused', host, status: res.status };
            }
            if (!res.ok) return { ok: false, reason: 'status-' + res.status, host, status: res.status };
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length > MAX_IMAGE) return { ok: false, reason: 'too-large', host, bytes: buf.length };
            const type = sniff(buf);
            if (!type) return { ok: false, reason: 'not-an-image', host, contentType: res.headers.get('content-type') || '' };
            return { ok: true, buf, type, host, bytes: buf.length };
        } catch (e) {
            return { ok: false, reason: /timeout|abort/i.test(String(e && e.message)) ? 'timeout' : 'fetch-failed', host };
        }
    });
}

function queue() {
    const map = readJson(MAP, {});
    const manifest = readJson(MANIFEST, { entries: {} });
    const out = [];
    for (const [key, entry] of Object.entries(map)) {
        if (!entry || entry.tier !== 1 || !entry.url) continue;
        if (/^assets\//.test(String(entry.url))) continue;  // already a stored path
        const stored = manifest.entries[key];
        out.push({ key, url: entry.url, track: entry.track || '', company: entry.company || '', stored });
    }
    return out;
}

function loadProviders() {
    const courses = readJson(path.join(DATA, 'courses-catalog.json'), []);
    const byId = new Map();
    for (const row of courses) {
        if (row && row.id) byId.set(String(row.id), String(row.provider || row.platform || ''));
    }
    return byId;
}

async function main() {
    const manifest = readJson(MANIFEST, { about: '', entries: {} });
    manifest.entries = manifest.entries || {};
    const rows = queue();
    const byId = loadProviders();
    const stored = rows.filter((r) => r.stored && r.stored.file).length;

    if (flag('report') || flag('plan')) {
        let bytes = 0, files = 0;
        for (const r of rows) {
            if (!r.stored || !r.stored.file) continue;
            files += 1;
            bytes += Number(r.stored.bytes || 0);
        }
        const missing = rows.length - files;
        console.log(`card images in the map: ${rows.length}`);
        console.log(`stored: ${files} file(s), ${(bytes / 1e6).toFixed(1)} MB, mean ${files ? Math.round(bytes / files / 1024) : 0} KB`);
        console.log(`missing: ${missing}`);
        if (missing) {
            const byHost = {};
            for (const r of rows) if (!r.stored || !r.stored.file) byHost[new URL(r.url).host] = (byHost[new URL(r.url).host] || 0) + 1;
            console.log('missing by host: ' + Object.entries(byHost).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([h, n]) => `${h} ${n}`).join(', '));
        }
        return;
    }

    let sharp;
    try {
        sharp = require('sharp');
    } catch (e) {
        console.error('sharp is not installed: run `npm i --no-save sharp` first. Nothing was written.');
        process.exit(1);
    }
    const { maskBuffer } = require('./xdp-rating-band');

    const onlyChanged = flag('only-changed');
    const refresh = flag('refresh') || onlyChanged;
    const limit = Number(opt('limit', 0)) || (onlyChanged ? 0 : Infinity);
    let pending = rows.filter((r) => refresh || !(r.stored && r.stored.file));
    /* --spread takes an evenly spaced slice instead of the first N, so a bounded run spans
       providers and hosts rather than starting and ending inside one of them. */
    if (flag('spread') && Number.isFinite(limit) && limit < pending.length) {
        const step = pending.length / limit;
        pending = Array.from({ length: limit }, (_, i) => pending[Math.floor(i * step)]);
    } else if (Number.isFinite(limit)) {
        pending = pending.slice(0, limit);
    }
    const todo = pending;
    console.log(`map ${rows.length}, stored ${stored}, in this run ${todo.length}${onlyChanged ? ' (re-reading every stored source)' : ''}`);

    fs.mkdirSync(STORE_DIR, { recursive: true });
    const changed = [], added = [], failed = [], unchanged = [];
    let cursor = 0;

    async function worker() {
        while (cursor < todo.length) {
            const row = todo[cursor++];
            const got = await fetchImage(row.url);
            if (!got.ok) {
                failed.push({ key: row.key, url: row.url, reason: got.reason });
                /* A picture that will not come down is recorded, not skipped: the run's number is
                   only honest if the ones it could not store are named with the reason. */
                manifest.failures = manifest.failures || {};
                manifest.failures[row.key] = { source: row.url, reason: got.reason, at: new Date().toISOString().slice(0, 10) };
                continue;
            }
            const sourceSha = sha256(got.buf);
            const prior = manifest.entries[row.key];
            if (onlyChanged && prior && prior.sourceSha256 === sourceSha) { unchanged.push(row.key); continue; }
            /* Coursera's generated XDP artwork prints the course's rating and student count inside the
               picture, and a card that paints it shows two ratings at once. The line is removed here,
               on the bytes as served and before the resize, so the fill is at full resolution; the
               flag is only set when the residue check passed, and a poster it cannot clean is stored
               as it is with masked:false so the card falls back to its plate instead. */
            const isScoredCover = /meta_images\/generated\/XDP\//i.test(String(row.url || ''));
            let source = got.buf;
            let maskedFlag;
            if (isScoredCover) {
                let res = await maskBuffer(source);
                if (!res.ok) res = await maskBuffer(source, 45);
                if (res.ok) { source = res.buf; maskedFlag = true; } else { maskedFlag = false; }
            }
            let out;
            try {
                out = await sharp(source, { failOn: 'none' })
                    .rotate()
                    .resize({ width: WIDTH, withoutEnlargement: true })
                    .webp({ quality: QUALITY, effort: 4 })
                    .toBuffer({ resolveWithObject: true });
            } catch (e) {
                failed.push({ key: row.key, url: row.url, reason: 'decode-failed' });
                continue;
            }
            const storedSha = sha256(out.data);
            const id = row.key.split(':').slice(1).join(':');
            /* A course is filed under its provider; a posting has no provider row, so it is filed
             * under its employer, which is the name a person would look for. */
            const provider = byId.get(id) || row.company || '';
            const target = targetPath(provider || id, id, storedSha);
            fs.mkdirSync(path.join(STORE_DIR, target.dir), { recursive: true });
            fs.writeFileSync(path.join(STORE_DIR, target.dir, target.name), out.data);
            const entry = {
                file: target.rel,
                source: row.url,
                sourceSha256: sourceSha,
                sourceBytes: got.bytes,
                sourceType: got.type,
                sha256: storedSha,
                bytes: out.data.length,
                width: out.info.width,
                height: out.info.height,
                provider,
                fetched: new Date().toISOString().slice(0, 10),
            };
            if (maskedFlag !== undefined) entry.masked = maskedFlag;
            if (prior && prior.file && prior.file !== entry.file) {
                // the source changed under us: the old file stops being referenced
                try { fs.unlinkSync(path.join(ROOT, 'frontend', prior.file)); } catch (e) { /* already gone */ }
            }
            manifest.entries[row.key] = entry;
            if (manifest.failures) delete manifest.failures[row.key];
            (prior ? changed : added).push(row.key);
            if ((added.length + changed.length) % 100 === 0) {
                writeManifest(manifest);
                console.log(`  stored ${added.length + changed.length}/${todo.length} (${failed.length} failed)`);
            }
        }
    }

    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    writeManifest(manifest);

    const totalBytes = Object.values(manifest.entries).reduce((n, e) => n + Number(e.bytes || 0), 0);
    console.log(`added ${added.length}, changed ${changed.length}, unchanged ${unchanged.length}, failed ${failed.length}`);
    console.log(`stored set: ${Object.keys(manifest.entries).length} file(s), ${(totalBytes / 1e6).toFixed(1)} MB`);
    if (failed.length) {
        const byReason = {};
        for (const f of failed) byReason[f.reason] = (byReason[f.reason] || 0) + 1;
        console.log('failures: ' + Object.entries(byReason).map(([r, n]) => `${r} ${n}`).join(', '));
        failed.slice(0, 60).forEach((f) => console.log(`  ${f.reason} ${f.key} ${f.url}`));
    }
    if (changed.length) {
        console.log('changed sources (the whole point of holding a copy):');
        changed.slice(0, 40).forEach((k) => console.log(`  ${k}  ${manifest.entries[k].source}`));
    }
    if (flag('prune')) prune(manifest);
}

function prune(manifest) {
    const keep = new Set(Object.values(manifest.entries).map((e) => path.basename(e.file)));
    let removed = 0;
    for (const dir of fs.existsSync(STORE_DIR) ? fs.readdirSync(STORE_DIR) : []) {
        const full = path.join(STORE_DIR, dir);
        if (!fs.statSync(full).isDirectory()) continue;
        for (const name of fs.readdirSync(full)) {
            if (keep.has(name)) continue;
            fs.unlinkSync(path.join(full, name));
            removed += 1;
        }
    }
    console.log(`pruned ${removed} file(s) no entry points at`);
}

function writeManifest(manifest) {
    manifest.about = 'Our own copy of each card picture: the file we serve, the URL it came from, '
        + 'the sha256 of the bytes that URL served, and the sha256 of the file we wrote. Written by '
        + 'scripts/covers/store-card-images.js; checked by scripts/ci/card-image-drift.js. '
        + 'The images are the providers\' own course art, kept to be displayed and compared, not claimed.';
    manifest.width = WIDTH;
    manifest.format = 'webp';
    manifest.quality = QUALITY;
    manifest.entries = Object.fromEntries(Object.entries(manifest.entries).sort(([a], [b]) => a.localeCompare(b)));
    /* One record per line. Seven and a half thousand pretty-printed records is a 5 MB file nobody
       reads and a diff in which one changed picture is invisible; one line each is a file a person
       can grep, and a changed hash is one changed line. */
    const entries = Object.entries(manifest.entries).map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
    const failures = Object.entries(manifest.failures || {}).map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
    const head = {
        about: manifest.about, width: manifest.width, format: manifest.format, quality: manifest.quality,
    };
    const body = ['{']
        .concat(Object.entries(head).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)},`))
        .concat(['  "entries": {'], entries.map((line, n) => line + (n < entries.length - 1 ? ',' : '')), ['  },'])
        .concat(['  "failures": {'], failures.map((line, n) => line + (n < failures.length - 1 ? ',' : '')), ['  }', '}', '']);
    fs.writeFileSync(MANIFEST, body.join('\n'));
}

if (require.main === module) {
    main().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { fetchImage, sha256, sniff, slug };
