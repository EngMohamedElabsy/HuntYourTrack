#!/usr/bin/env node
'use strict';
/*
 * Reads the picture behind every card, and records what it read. Keeps no bytes.
 *
 * WHY THIS EXISTS. A card points its <img> at whatever URL the provider's page published, and that
 * URL is not a fact we hold: the file behind it can be replaced at any time. On 15 December one
 * was - a course row's picture came from a page that had been poisoned and the card painted a
 * gambling poster - and nothing in the repository could say the picture had changed, because the
 * repository never had the picture, only a link to it.
 *
 * WHAT IS RECORDED, AND WHAT IS NOT. This reads the URL, hashes the bytes it served, and writes
 * that hash down. The bytes themselves are discarded: the tree keeps no copy of a provider's
 * picture, and nothing here writes a file. The hash is the part that matters - it is what lets
 * scripts/ci/card-image-drift.js say "this picture changed" instead of "this picture looks wrong".
 *
 * The second thing recorded is `masked`. Coursera's generated XDP artwork prints the course's
 * rating and student count inside the picture, so a card painting it shows two ratings at once.
 * scripts/covers/xdp-rating-band.js removes the line from the pixels, and a poster it changed is
 * marked `masked: true` here. scripts/build/card-images.js sends those to their plate instead of
 * painting a rating nobody can keep current; a poster the pass could not clean is `masked: false`
 * and the card keeps the provider's URL, so the fallback is never silent.
 *
 *   node scripts/covers/store-card-images.js --plan          what has been read and what has not
 *   node scripts/covers/store-card-images.js --limit 300     read up to 300 pictures not yet read
 *   node scripts/covers/store-card-images.js --limit 300 --spread  an evenly spaced 300, so a
 *                                                            bounded run is not one provider
 *   node scripts/covers/store-card-images.js --run           read everything not yet read
 *   node scripts/covers/store-card-images.js --only-changed  re-read every source and record the
 *                                                            ones whose bytes no longer match
 *   node scripts/covers/store-card-images.js --report        counts, write nothing
 *   node scripts/covers/store-card-images.js --prune         delete any bytes left under
 *                                                            frontend/assets/card-images
 *
 * Resumable: a record whose source has been read is not fetched again unless --refresh or
 * --only-changed is passed. A site that answers 403 or 429 has said no: that host is dropped for
 * the rest of the run and the record is recorded as refused, not retried and not worked around.
 *
 * The manifest is database/registry/card-images-stored.json. It is a build record, not a page
 * payload, which is why it lives with the other registries rather than in frontend/.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
/* The directory the tree used to carry a copy in. Nothing writes here any more; --prune removes
   anything a person or an old script left behind, and the path is named so the proof that this
   script does not recreate it has something to look for. */
const OLD_STORE_DIR = path.join(ROOT, 'frontend', 'assets', 'card-images');
const MANIFEST = path.join(ROOT, 'database', 'registry', 'card-images-stored.json');
const MAP = path.join(DATA, 'card-images.json');

// It says what it is, so a site owner can tell who is asking and ask us to stop.
const UA = 'HuntYourTrack-card-images/1.0 (+https://github.com/EngMohamedElabsy/HuntYourTrack)';
const MAX_IMAGE = 12 * 1024 * 1024;
const TIMEOUT_MS = 20000;
const PER_HOST_MS = 340;          // ~3 requests a second to any one host, and no more
const CONCURRENCY = 16;

const argv = process.argv.slice(2);
const flag = (n) => argv.includes('--' + n);
const opt = (n, d) => {
    const i = argv.indexOf('--' + n);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};

const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return d; } };
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/* A name a reviewer can read, kept because the manifest's failures name the record, not a path. */
function slug(value, max) {
    const s = String(value == null ? '' : value)
        .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return (s || 'unknown').slice(0, max || 60).replace(/-+$/g, '') || 'unknown';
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
        if (/^assets\//.test(String(entry.url))) continue;  // a leftover stored path: not a source
        out.push({ key, url: entry.url, track: entry.track || '', company: entry.company || '', read: manifest.entries[key] });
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

/* An entry counts as read when the source has been hashed. The old entries that described a file
   we wrote also carry sourceSha256, so they are read and are not fetched again. */
const hasBeenRead = (entry) => !!(entry && entry.sourceSha256);

async function main() {
    const manifest = readJson(MANIFEST, { about: '', entries: {} });
    manifest.entries = manifest.entries || {};
    const rows = queue();
    const byId = loadProviders();
    const read = rows.filter((r) => hasBeenRead(r.read)).length;

    if (flag('report') || flag('plan')) {
        const missing = rows.length - read;
        console.log(`card pictures in the map: ${rows.length}`);
        console.log(`read: ${read}, not read: ${missing}`);
        const masked = Object.values(manifest.entries).filter((e) => e && e.masked === true).length;
        console.log(`masked posters (they draw their plate): ${masked}`);
        if (missing) {
            const byHost = {};
            for (const r of rows) if (!hasBeenRead(r.read)) {
                const host = (() => { try { return new URL(r.url).host; } catch (e) { return 'bad-url'; } })();
                byHost[host] = (byHost[host] || 0) + 1;
            }
            console.log('not read by host: ' + Object.entries(byHost).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([h, n]) => `${h} ${n}`).join(', '));
        }
        return;
    }

    /* The masking pass is the only thing here that needs an image decoder, so it is loaded only
       when a poster actually has to be masked. scripts/ci/card-image-drift.js imports this file
       for fetchImage and must not need sharp installed to do it. */
    let maskBuffer = null;
    const masking = () => {
        if (maskBuffer) return maskBuffer;
        try {
            maskBuffer = require('./xdp-rating-band').maskBuffer;
        } catch (e) {
            console.error('the masking pass needs sharp: run `npm i --no-save sharp` first. Nothing was written.');
            process.exit(1);
        }
        return maskBuffer;
    };

    const onlyChanged = flag('only-changed');
    const refresh = flag('refresh') || onlyChanged;
    const limit = Number(opt('limit', 0)) || (onlyChanged ? 0 : Infinity);
    let pending = rows.filter((r) => refresh || !hasBeenRead(r.read));
    /* --spread takes an evenly spaced slice instead of the first N, so a bounded run spans
       providers and hosts rather than starting and ending inside one of them. */
    if (flag('spread') && Number.isFinite(limit) && limit < pending.length) {
        const step = pending.length / limit;
        pending = Array.from({ length: limit }, (_, i) => pending[Math.floor(i * step)]);
    } else if (Number.isFinite(limit)) {
        pending = pending.slice(0, limit);
    }
    const todo = pending;
    console.log(`map ${rows.length}, read ${read}, in this run ${todo.length}${onlyChanged ? ' (re-reading every source)' : ''}`);

    const changed = [], added = [], failed = [], unchanged = [], maskedNow = [];
    let cursor = 0;

    async function worker() {
        while (cursor < todo.length) {
            const row = todo[cursor++];
            const got = await fetchImage(row.url);
            if (!got.ok) {
                failed.push({ key: row.key, url: row.url, reason: got.reason });
                /* A picture that will not come down is recorded, not skipped: the run's number is
                   only honest if the ones it could not read are named with the reason. */
                manifest.failures = manifest.failures || {};
                manifest.failures[row.key] = { source: row.url, reason: got.reason, at: new Date().toISOString().slice(0, 10) };
                continue;
            }
            const sourceSha = sha256(got.buf);
            const prior = manifest.entries[row.key];
            if (onlyChanged && prior && prior.sourceSha256 === sourceSha) { unchanged.push(row.key); continue; }
            /* Coursera's generated XDP artwork prints the course's rating and student count inside
               the picture, and a card that paints it shows two ratings at once. The line is removed
               here, on the bytes as served, and the result is hashed: the bytes are then dropped,
               because a card draws the provider's URL and the tree keeps no copy. The flag is set
               only when the residue check passed; a poster it cannot clean is recorded as
               masked:false, so the card keeps the provider's URL rather than a half-cleaned one. */
            const isScoredCover = /meta_images\/generated\/XDP\//i.test(String(row.url || ''));
            let maskedFlag;
            let maskedSha;
            if (isScoredCover) {
                let res = await masking()(got.buf);
                if (!res.ok) res = await masking()(got.buf, 45);
                if (res.ok) { maskedFlag = true; maskedSha = sha256(res.buf); } else { maskedFlag = false; }
            }
            const id = row.key.split(':').slice(1).join(':');
            /* A course is filed under its provider; a posting has no provider row, so it is filed
             * under its employer, which is the name a person would look for. */
            const provider = byId.get(id) || row.company || '';
            const entry = {
                source: row.url,
                sourceSha256: sourceSha,
                sourceBytes: got.bytes,
                sourceType: got.type,
                provider,
                fetched: new Date().toISOString().slice(0, 10),
            };
            if (maskedFlag !== undefined) entry.masked = maskedFlag;
            if (maskedSha) entry.maskedSha256 = maskedSha;
            manifest.entries[row.key] = entry;
            if (manifest.failures) delete manifest.failures[row.key];
            (prior ? changed : added).push(row.key);
            if (maskedFlag === true && !(prior && prior.masked === true)) maskedNow.push(row.key);
            if ((added.length + changed.length) % 100 === 0) {
                writeManifest(manifest);
                console.log(`  read ${added.length + changed.length}/${todo.length} (${failed.length} failed)`);
            }
        }
    }

    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    writeManifest(manifest);

    console.log(`added ${added.length}, changed ${changed.length}, unchanged ${unchanged.length}, failed ${failed.length}`);
    console.log(`recorded: ${Object.keys(manifest.entries).length} picture(s) read, no bytes kept`);
    if (maskedNow.length) console.log(`newly masked: ${maskedNow.length} poster(s) now draw their plate`);
    if (failed.length) {
        const byReason = {};
        for (const f of failed) byReason[f.reason] = (byReason[f.reason] || 0) + 1;
        console.log('failures: ' + Object.entries(byReason).map(([r, n]) => `${r} ${n}`).join(', '));
        failed.slice(0, 60).forEach((f) => console.log(`  ${f.reason} ${f.key} ${f.url}`));
    }
    if (changed.length) {
        console.log('changed sources (the whole point of holding a hash):');
        changed.slice(0, 40).forEach((k) => console.log(`  ${k}  ${manifest.entries[k].source}`));
    }
    if (flag('prune')) prune();
}

/* The tree carries no copy of a picture. If one is here - an old run, or a person who ran the
   script from before this change - it is deleted, and the count is printed so the deletion is
   visible rather than tidy. */
function prune() {
    if (!fs.existsSync(OLD_STORE_DIR)) {
        console.log('pruned 0 file(s): frontend/assets/card-images does not exist');
        return;
    }
    let removed = 0;
    for (const dir of fs.readdirSync(OLD_STORE_DIR)) {
        const full = path.join(OLD_STORE_DIR, dir);
        if (!fs.statSync(full).isDirectory()) { fs.unlinkSync(full); removed += 1; continue; }
        for (const name of fs.readdirSync(full)) { fs.unlinkSync(path.join(full, name)); removed += 1; }
        fs.rmdirSync(full);
    }
    fs.rmdirSync(OLD_STORE_DIR);
    console.log(`pruned ${removed} file(s) and removed frontend/assets/card-images`);
}

function writeManifest(manifest) {
    manifest.about = 'What each card picture\'s source URL served: the url, the sha256 of the bytes, '
        + 'their size and type, whether the masking pass changed the poster, and the sha256 of the masked '
        + 'bytes when it did. No bytes are kept: a card draws the provider\'s URL, and this record is what '
        + 'lets scripts/ci/card-image-drift.js say a picture changed. Written by '
        + 'scripts/covers/store-card-images.js; read by scripts/build/card-images.js.';
    manifest.entries = Object.fromEntries(Object.entries(manifest.entries).sort(([a], [b]) => a.localeCompare(b)));
    /* One record per line. Ten thousand pretty-printed records is a 5 MB file nobody reads and a
       diff in which one changed picture is invisible; one line each is a file a person can grep,
       and a changed hash is one changed line. */
    const entries = Object.entries(manifest.entries).map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
    const failures = Object.entries(manifest.failures || {}).map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
    const body = ['{']
        .concat([`  "about": ${JSON.stringify(manifest.about)},`])
        .concat(['  "entries": {'], entries.map((line, n) => line + (n < entries.length - 1 ? ',' : '')), ['  },'])
        .concat(['  "failures": {'], failures.map((line, n) => line + (n < failures.length - 1 ? ',' : '')), ['  }', '}', '']);
    fs.writeFileSync(MANIFEST, body.join('\n'));
}

if (require.main === module) {
    main().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { fetchImage, sha256, sniff, slug };
