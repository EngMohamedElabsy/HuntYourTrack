#!/usr/bin/env node
'use strict';
/**
 * Read each posting's own page and store the picture it publishes about itself.
 *
 * WHY. frontend/data/jobs-live.json has never carried a picture, so every job card draws a plate:
 * the build's job loop writes tier 2 for every row and nothing has ever looked at the page. This is
 * the look, and it stores what it found against the record so the card can use it.
 *
 * WHAT A POSTING'S PICTURE IS. Measured on 163 live posting pages across the seven boards plus 25
 * internship pages (see lib/posting-image.js for the table): no page publishes a poster. What they
 * publish is the employer's own mark - a logo on greenhouse, lever and smartrecruiters, a "We're
 * hiring" card on workable, a logo or a wider social card on ashby, a careers banner on recruitee -
 * or, on amazon and sometimes workable, one image the board serves for every employer, which is
 * refused. So the field this writes says which of the two a record has, and a record with neither
 * keeps its plate.
 *
 * WHAT IT WRITES.
 *   database/registry/posting-images.json   the build record: the url, its kind, the rule that chose
 *                                           it, the page it was read from, its pixels, and the hash
 *                                           of the bytes that url served, so a changed picture is
 *                                           detectable rather than a matter of opinion.
 *   frontend/data/card-images-og.json       the same picture as a flat `job:<id>` / `internship:<id>`
 *                                           entry, which is the map scripts/build/card-images.js
 *                                           reads. Nothing else in that file is touched.
 *   frontend/data/jobs-live.json            with --write-rows, each row gains `thumbnail` (the url)
 *                                           and `image` (kind, pixels, page, the rule). The nightly
 *                                           ingest carries both forward; see keepStrongerVerdict.
 *
 * POLITENESS. Pages go through the page reader, which is the pipeline's own reader: the cheap http
 * tier first, the browser only for a page that serves nothing readable, and a refusal (401/403/429/
 * 451/503) ends at the tier that received it. The picture itself is fetched once, no more than one
 * request a second to any one host, and a host that refuses is dropped for the rest of the run
 * rather than retried.
 *
 *   node scripts/ingestion/harvest-posting-images.js --plan
 *   node scripts/ingestion/harvest-posting-images.js --source=greenhouse --limit=25 --write-rows
 *   node scripts/ingestion/harvest-posting-images.js --run
 *   node scripts/ingestion/harvest-posting-images.js --report
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readPages } = require('./lib/page-reader');
const { choosePostingImage, pickPostingCandidate, boardGenericUrls } = require('./lib/posting-image');
const { loadCdnRegistry } = require('./lib/image-source');
const { stamp: stampRows } = require('./lib/posting-image-stamp');

const ROOT = path.resolve(__dirname, '..', '..');
const JOBS_FILE = path.join(ROOT, 'frontend', 'data', 'jobs-live.json');
const OPPS_FILE = path.join(ROOT, 'frontend', 'data', 'opportunities.json');
const OG_FILE = path.join(ROOT, 'frontend', 'data', 'card-images-og.json');
const REGISTRY_FILE = path.join(ROOT, 'database', 'registry', 'posting-images.json');

const UA = 'HuntYourTrack-posting-images/1.0 (+https://github.com/EngMohamedElabsy/HuntYourTrack)';
const MAX_IMAGE = 12 * 1024 * 1024;
const TIMEOUT_MS = 20000;
const PER_HOST_MS = 1100;

const argv = process.argv.slice(2);
const flag = (name) => argv.includes('--' + name);
const opt = (name, dflt) => {
    // --name=value and --name value are both accepted; the other ingestion scripts use the first
    const inline = argv.find((arg) => arg.startsWith(`--${name}=`));
    if (inline) return inline.slice(name.length + 3);
    const i = argv.indexOf('--' + name);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt;
};

const readJson = (file, dflt) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { return dflt; } };
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/* The posting's id is a stored value, not a display format: the same rule as
 * scripts/build/card-images.js and frontend/js/job-identity.js, because the card asks the map by it.
 * If this drifts, the picture is stored and never found. */
function jobId(job) {
    const url = String((job && job.apply_url) || '').trim().split('#')[0];
    if (url) return url.slice(0, 140);
    const title = String((job && job.title) || '').trim().toLowerCase();
    const company = String((job && job.company) || '').trim().toLowerCase();
    return (title + '|' + company).slice(0, 140);
}

/** PNG, JPEG, GIF or WebP: the width and height the file itself declares. */
function pixelSize(buf) {
    if (!buf || buf.length < 24) return [0, 0];
    if (buf.readUInt32BE(0) === 0x89504e47) return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
    if (buf.slice(0, 3).toString() === 'GIF') return [buf.readUInt16LE(6), buf.readUInt16LE(8)];
    if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') {
        if (buf.slice(12, 16).toString() === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
        if (buf.slice(12, 16).toString() === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
    }
    if (buf[0] === 0xff && buf[1] === 0xd8) {
        let i = 2;
        while (i < buf.length - 9) {
            if (buf[i] !== 0xff) { i += 1; continue; }
            const marker = buf[i + 1];
            const len = buf.readUInt16BE(i + 2);
            if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
                return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
            }
            i += 2 + len;
        }
    }
    return [0, 0];
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase(); } catch (err) { return ''; } };

(async () => {
    const registry = readJson(REGISTRY_FILE, { entries: {} });
    registry.entries = registry.entries || {};
    const og = readJson(OG_FILE, {});
    const jobsDoc = readJson(JOBS_FILE, { jobs: [] });
    const jobs = Array.isArray(jobsDoc.jobs) ? jobsDoc.jobs : [];
    const oppsDoc = readJson(OPPS_FILE, []);
    const opps = Array.isArray(oppsDoc) ? oppsDoc : [];
    const cdns = loadCdnRegistry();

    /* The queue: every posting in the file, minus the ones already answered. An entry is answered
     * when it holds a url; a posting with no picture is answered too, by `none: true`, so a run that
     * exists to fill in a field does not re-read the same 2,480 pages every night. */
    const wanted = (() => {
        /* Internships are the same question: a posting whose page publishes a picture, and whose
         * shipped image is too often a favicon (the Microsoft row carries .../fav-icon.png). They are
         * queued beside the jobs, keyed the way the card map keys them. */
        const rows = jobs.map((row) => ({
            key: `job:${jobId(row)}`,
            kind: 'job',
            url: String(row.apply_url || '').trim(),
            company: String(row.company || '').trim(),
            title: String(row.title || '').trim(),
            row
        })).concat(opps.map((row) => ({
            key: `internship:${String(row.id || '').trim()}`,
            kind: 'internship',
            url: String(row.applyUrl || row.url || '').trim(),
            company: String(row.orgName || '').trim(),
            title: String(row.title || '').trim(),
            row
        })));
        const source = opt('source', '');
        const filtered = source
            ? rows.filter((item) => (item.kind === 'job' ? item.row.source : item.kind) === source)
            : rows;
        const refresh = flag('refresh');
        const todo = filtered.filter((item) => item.url && (refresh || !registry.entries[item.key]));
        const limit = Number(opt('limit', '0'));
        return limit > 0 ? todo.slice(0, limit) : todo;
    })();

    if (flag('report')) {
        const entries = Object.values(registry.entries);
        const kinds = { logo: 0, banner: 0, none: 0, generic: 0 };
        for (const entry of entries) {
            if (entry.generic) kinds.generic += 1;
            else if (!entry.url) kinds.none += 1;
            else if (entry.kind === 'banner') kinds.banner += 1;
            else kinds.logo += 1;
        }
        console.log(`[posting-images] ${entries.length} posting(s) answered: ${kinds.logo} logo, ${kinds.banner} banner, ${kinds.none} with no picture on the page, ${kinds.generic} refused as the board's own furniture`);
        return;
    }

    /* Stamp the rows from what is already answered, without reading a page: the run that reads and
     * the run that writes the rows are separate so a bounded run can read 200 pages and still put
     * them on the rows without paying for the other 2,280. */
    if (flag('stamp-only')) {
        stampRows(ROOT, registry);
        return;
    }

    if (flag('plan') || !wanted.length) {
        console.log(`[posting-images] ${wanted.length} posting page(s) to read of ${jobs.length + opps.length} in the files; ${Object.keys(registry.entries).length} already answered`);
        return;
    }

    const concurrency = Number(opt('concurrency', '6'));
    const startedAt = Date.now();
    const orgNames = new Map(wanted.map((item) => [item.url, [item.company]]));
    /* The http tier only, and that is not a shortcut: the picture is in the page's head, and a board
     * that serves a JavaScript shell still publishes its og:image in the HTML it sends. Measured on
     * the 25 workable pages in the sample, every one carried its og:image in the served head while
     * the reader marked the page unreadable for text - so a browser would have bought nothing and
     * cost 20 seconds a page. `--browser=auto` is here for a run that finds a board that does not. */
    const records = await readPages(wanted.map((item) => item.url), { browser: opt('browser', 'never'), concurrency, orgNames });

    /* One picture per posting, from the page. The bytes are then fetched once to learn the pixels:
     * the kind (mark or banner) is a decision about the picture, and it is made from the file, not
     * from the address. */
    const lastHit = new Map();
    const refusedHosts = new Set();
    const chosen = [];
    let read = 0;
    let noPicture = 0;
    let errors = 0;

    for (const item of wanted) {
        const record = records.get(item.url);
        read += 1;
        if (!record || record.status !== 200) {
            errors += 1;
            registry.entries[item.key] = { url: '', kind: '', page: item.url, reason: record && record.error ? record.error : `page answered ${record ? record.status : 0}`, company: item.company, source: item.row.source || item.kind, at: new Date().toISOString().slice(0, 10), none: true, status: record ? record.status : 0 };
            continue;
        }
        const first = pickPostingCandidate(record, { pageUrl: record.finalUrl || item.url, registry: cdns });
        if (!first) {
            noPicture += 1;
            registry.entries[item.key] = { url: '', kind: '', page: record.finalUrl || item.url, reason: 'the page publishes no picture of its own', company: item.company, source: item.row.source || item.kind, at: new Date().toISOString().slice(0, 10), none: true, status: 200 };
            continue;
        }
        const host = hostOf(first.url);
        let probed = null;
        if (host && !refusedHosts.has(host)) {
            const wait = (lastHit.get(host) || 0) + PER_HOST_MS - Date.now();
            if (wait > 0) await sleep(wait);
            lastHit.set(host, Date.now());
            try {
                const res = await fetch(first.url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
                if ([401, 403, 429, 451, 503].includes(res.status)) refusedHosts.add(host);
                const type = res.headers.get('content-type') || '';
                const buf = Buffer.from(await res.arrayBuffer());
                if (res.ok && buf.length && buf.length <= MAX_IMAGE) {
                    const [width, height] = pixelSize(buf);
                    probed = { width, height, bytes: buf.length, type, sha256: sha256(buf) };
                }
            } catch (err) {
                probed = null;
            }
        }
        const sizes = new Map([[first.url, probed || { width: 0, height: 0, bytes: 0, type: '' }]]);
        const decided = choosePostingImage(record, { pageUrl: record.finalUrl || item.url, registry: cdns, sizes });
        if (!decided) {
            noPicture += 1;
            registry.entries[item.key] = { url: '', kind: '', page: record.finalUrl || item.url, reason: 'the picture the page publishes could not be measured', company: item.company, source: item.row.source || item.kind, at: new Date().toISOString().slice(0, 10), none: true, status: 200 };
            continue;
        }
        registry.entries[item.key] = {
            url: decided.url,
            kind: decided.kind,
            page: record.finalUrl || item.url,
            rule: decided.rule,
            width: decided.width,
            height: decided.height,
            bytes: decided.bytes,
            type: decided.type,
            sourceSha256: (probed && probed.sha256) || '',
            company: item.company,
            source: item.row.source,
            at: new Date().toISOString().slice(0, 10)
        };
        chosen.push({ key: item.key, url: decided.url, company: item.company });
    }

    /* The board's own furniture, refused here as well as in the build: one image under two or more
     * employers on the same run is the board's, whatever it looks like. */
    const generic = boardGenericUrls(chosen);
    let refused = 0;
    for (const [url, companies] of generic) {
        for (const entry of Object.values(registry.entries)) {
            if (entry.url !== url) continue;
            entry.generic = true;
            entry.reason = `the board publishes this picture for ${companies} employers, so it is the board's and not this posting's`;
            entry.url = '';
            entry.kind = '';
            refused += 1;
        }
    }

    const seconds = Number(((Date.now() - startedAt) / 1000).toFixed(1));
    const entries = Object.values(registry.entries);
    const counts = { logo: 0, banner: 0, none: 0, generic: 0 };
    for (const entry of entries) {
        if (entry.generic) counts.generic += 1;
        else if (!entry.url) counts.none += 1;
        else if (entry.kind === 'banner') counts.banner += 1;
        else counts.logo += 1;
    }
    const document = {
        about: 'The picture each posting page publishes about itself: the url, what kind it is, the rule that chose it, the page it was read from, its pixels and the sha256 of the bytes that url served. Written by scripts/ingestion/harvest-posting-images.js; read by scripts/build/card-images.js.',
        generated: new Date().toISOString().slice(0, 10),
        postings_in_file: jobs.length + opps.length,
        answered: entries.length,
        counts,
        run: { pages_read: read, errors, no_picture: noPicture, refused_as_board_furniture: refused, seconds },
        entries: registry.entries
    };
    fs.mkdirSync(path.dirname(REGISTRY_FILE), { recursive: true });
    fs.writeFileSync(REGISTRY_FILE, `${JSON.stringify(document, null, 1)}\n`);

    /* The map the build reads. Only a picture that survived is written; a posting with none is
     * removed from the map rather than left holding a stale url. */
    for (const [key, entry] of Object.entries(registry.entries)) {
        if (entry.url) og[key] = { url: entry.url, kind: entry.kind, width: entry.width, height: entry.height, company: entry.company || '' };
        else delete og[key];
    }
    fs.writeFileSync(OG_FILE, `${JSON.stringify(og, null, 1)}\n`);

    if (flag('write-rows')) stampRows(ROOT, registry);

    console.log(`[posting-images] read ${read} page(s) in ${seconds}s: ${counts.logo} logo, ${counts.banner} banner, ${counts.none} with no picture, ${counts.generic} refused as board furniture, ${errors} error(s)`);
    console.log(`[posting-images] wrote ${path.relative(ROOT, REGISTRY_FILE)} and ${path.relative(ROOT, OG_FILE)}`);
})().catch((err) => {
    console.error('[posting-images] failed:', (err && err.stack) || err);
    process.exit(1);
});
