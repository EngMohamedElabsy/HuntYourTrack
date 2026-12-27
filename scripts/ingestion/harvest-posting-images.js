#!/usr/bin/env node
'use strict';
/**
 * Read each posting's own page and store the picture it publishes about itself.
 *
 * WHY. frontend/data/jobs-live.json has never carried a picture, so every job card draws a plate:
 * the build's job loop wrote tier 2 for every row and nothing had ever looked at the page. This is
 * the look, and it stores what it found against the record so the card can use it.
 *
 * WHAT A POSTING'S PICTURE IS. Measured on 252 live posting pages (the seven boards the jobs file
 * ships, plus internship pages): no page publishes a poster. What they publish is the employer's own
 * mark - a logo on greenhouse, lever and smartrecruiters, a square "We're hiring" card on workable, a
 * logo or a wider social card on ashby, a careers banner on recruitee - or, on amazon and part of
 * workable, one image the board serves for every employer, which is refused. So the field this
 * writes says which of the two a record has, and a record with neither keeps its plate.
 *
 * WHAT IT WRITES.
 *   database/registry/posting-images.json   the build record: the url, its kind, the rule that chose
 *                                           it, the page it was read from, its pixels, and the sha256
 *                                           of the bytes that url served, so a changed picture is
 *                                           detectable rather than a matter of opinion.
 *   frontend/data/card-images-og.json       the same picture as a flat `job:<id>` / `internship:<id>`
 *                                           entry, which is the map scripts/build/card-images.js
 *                                           reads. Nothing else in that file is touched.
 *   the shipped rows, with --write-rows or --stamp-only: `thumbnail` (the url) and `image` (kind,
 *                                           pixels, page, the rule). The nightly ingest carries both
 *                                           forward; see keepStrongerVerdict.
 *
 * POLITENESS. Pages go through the pipeline's own reader on the http tier: the picture is in the
 * page's head, and a board that serves a JavaScript shell still publishes its og:image in the HTML -
 * measured on 25 workable pages, every one carried it there while the reader called the page
 * unreadable for text. Files are fetched once, no more than three a second to any one host, and a
 * host that refuses is dropped for the rest of the run rather than retried. The run is chunked and
 * checkpoints the registry, so a bounded run keeps what it read.
 *
 *   node scripts/ingestion/harvest-posting-images.js --plan
 *   node scripts/ingestion/harvest-posting-images.js --source=greenhouse --limit=50
 *   node scripts/ingestion/harvest-posting-images.js --minutes 8 --chunk 200
 *   node scripts/ingestion/harvest-posting-images.js --run
 *   node scripts/ingestion/harvest-posting-images.js --stamp-only
 *   node scripts/ingestion/harvest-posting-images.js --report
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readPages, postingIdentity } = require('./lib/page-reader');
const { choosePostingImage, pickPostingCandidate, boardGenericUrls, isUsableAddress, isBoardFurniture } = require('./lib/posting-image');
const { posterVerdict, isRefused: isRefusedPoster } = require('./lib/poster-rules');
const { loadCdnRegistry, imageBelongsToPage } = require('./lib/image-source');
const { stamp: stampRows } = require('./lib/posting-image-stamp');

const ROOT = path.resolve(__dirname, '..', '..');
const JOBS_FILE = path.join(ROOT, 'frontend', 'data', 'jobs-live.json');
const OPPS_FILE = path.join(ROOT, 'frontend', 'data', 'opportunities.json');
const OG_FILE = path.join(ROOT, 'frontend', 'data', 'card-images-og.json');
const REGISTRY_FILE = path.join(ROOT, 'database', 'registry', 'posting-images.json');

const UA = 'HuntYourTrack-posting-images/1.0 (+https://github.com/EngMohamedElabsy/HuntYourTrack)';
const MAX_IMAGE = 12 * 1024 * 1024;
const TIMEOUT_MS = 20000;
const PER_HOST_MS = 340;            // the same ~3 requests a second that scripts/covers/store-card-images.js uses
const REFUSAL = [401, 403, 429, 451, 503];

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
const today = () => new Date().toISOString().slice(0, 10);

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

    const writeRegistry = () => {
        const entries = Object.values(registry.entries);
        const counts = { logo: 0, banner: 0, none: 0, generic: 0 };
        /* Why a posting ended with nothing, so "why has this card no picture" is a count and not an
         * opinion: the page published none, the page is dead, or what it published was the board's. */
        const reasons = { no_picture_published: 0, dead_posting: 0, board_furniture_refused: 0, dropped_inherited: 0, could_not_be_read: 0 };
        for (const entry of entries) {
            if (entry.generic) { counts.generic += 1; reasons.board_furniture_refused += 1; continue; }
            if (!entry.url) {
                counts.none += 1;
                if (entry.status === 404 || entry.status === 410) reasons.dead_posting += 1;
                else if (entry.unreadable) reasons.could_not_be_read += 1;
                else if (entry.dropped) reasons.dropped_inherited += 1;
                else reasons.no_picture_published += 1;
                continue;
            }
            if (entry.kind === 'banner') counts.banner += 1; else counts.logo += 1;
        }
        const doc = {
            about: 'The picture each posting page publishes about itself: the url, what kind it is, the rule that chose it, the page it was read from, its pixels and the sha256 of the bytes that url served. Written by scripts/ingestion/harvest-posting-images.js; read by scripts/build/card-images.js.',
            generated: today(),
            postings_in_file: jobs.length + opps.length,
            answered: entries.length,
            counts,
            reasons,
            entries: registry.entries
        };
        fs.mkdirSync(path.dirname(REGISTRY_FILE), { recursive: true });
        fs.writeFileSync(REGISTRY_FILE, `${JSON.stringify(doc, null, 1)}\n`);
        return { counts, reasons };
    };

    if (flag('report')) {
        const { counts, reasons } = writeRegistry();
        console.log(`[posting-images] ${Object.keys(registry.entries).length} posting(s) answered: ${counts.logo} logo, ${counts.banner} banner, ${counts.none} with no picture, ${counts.generic} refused as board furniture`);
        console.log(`[posting-images] nothing, by reason: ${reasons.no_picture_published} the page publishes none, ${reasons.dead_posting} dead posting, ${reasons.could_not_be_read} could not be read, ${reasons.dropped_inherited} the image the row carried was not one`);
        return;
    }

    if (flag('stamp-only')) {
        stampRows(ROOT, registry);
        return;
    }

    /* The queue: every posting in the files, minus the ones already answered. An entry is answered
     * when it holds a url; a posting with no picture is answered too, by `none: true`, so a run that
     * exists to fill in a field does not re-read the same pages every night. */
    const all = jobs.map((row) => ({
        key: `job:${jobId(row)}`,
        kind: 'job',
        url: String(row.apply_url || '').trim(),
        company: String(row.company || '').trim(),
        row
    })).concat(opps.map((row) => ({
        key: `internship:${String(row.id || '').trim()}`,
        kind: 'internship',
        url: String(row.applyUrl || row.url || '').trim(),
        company: String(row.orgName || '').trim(),
        row
    })));
    const source = opt('source', '');
    /* A board's bot protection can be per host: measured 2026-12-20, greenhouse's US board answered
     * 406 while its EU board answered 200 from the same machine, so a run can work the half that is
     * open and leave the rest for after the cooldown. */
    const hostFilter = opt('url-host', '');
    const filtered = all.filter((item) => {
        if (source && (item.kind === 'job' ? item.row.source : item.kind) !== source) return false;
        if (hostFilter && hostOf(item.url) !== hostFilter) return false;
        return true;
    });
    const refresh = flag('refresh');
    /* THE QUEUE IS "NOT ANSWERED YET", AND A PAGE THAT REFUSED THE READ HAS NOT ANSWERED. An entry
     * says answered when the page was read: it holds a picture, or `none: true` because the page
     * publishes none. An entry marked `unreadable` says the opposite - the page refused the read, or
     * its picture could not be measured - and that is a question still open, so the next run asks it
     * again instead of counting it as done. A page that was read and publishes nothing carries no
     * marker, so those stay answered and a run that exists to fill a field does not re-read them. */
    const answered = (entry) => !!entry && entry.unreadable !== true;
    const unanswered = Object.values(registry.entries).filter((entry) => entry && entry.unreadable === true).length;
    const todo = filtered.filter((item) => item.url && (refresh || !answered(registry.entries[item.key])));
    const queue = todo.length;
    const limit = Number(opt('limit', '0'));
    let remaining = limit > 0 ? todo.slice(0, limit) : todo.slice();

    if (flag('plan') || !remaining.length) {
        console.log(`[posting-images] ${remaining.length} posting page(s) to read of ${all.length} in the files; ${all.length - queue} answered, ${queue} unanswered (${unanswered} of those in the registry)`);
        return;
    }

    const concurrency = Number(opt('concurrency', '4'));
    const chunkSize = Math.max(1, Number(opt('chunk', '150')));
    const budgetMs = Number(opt('minutes', '1.5')) * 60000;
    const probeWorkers = Math.max(1, Number(opt('probe-workers', '6')));
    const startedAt = Date.now();
    const lastHit = new Map();
    const refusedHosts = new Set();

    const probe = async (url) => {
        const host = hostOf(url);
        if (!host || refusedHosts.has(host)) return null;
        const wait = (lastHit.get(host) || 0) + PER_HOST_MS - Date.now();
        if (wait > 0) await sleep(wait);
        lastHit.set(host, Date.now());
        try {
            const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
            if (REFUSAL.includes(res.status)) { refusedHosts.add(host); return null; }
            const type = res.headers.get('content-type') || '';
            const buf = Buffer.from(await res.arrayBuffer());
            if (res.ok && buf.length && buf.length <= MAX_IMAGE) {
                const [width, height] = pixelSize(buf);
                return { width, height, bytes: buf.length, type, sha256: sha256(buf) };
            }
        } catch (err) {
            return null;
        }
        return null;
    };

    /* The board's own furniture, refused here as well as in the build. Two tests, because a board can
     * give itself away two ways: one picture under two or more employers (amazon's single og file,
     * workable's facebook-preview), and one picture for nearly every posting a board lists, which is
     * the board's own house style rather than any employer's mark (measured: 61 of 61 amazon postings
     * share one file; the widest per-employer repeat on any other board is 69 of 350). */
    const refuseBoardFurniture = () => {
        const chosen = Object.entries(registry.entries)
            .filter(([, entry]) => entry.url)
            .map(([key, entry]) => ({ key, url: entry.url, company: entry.company }));
        const generic = boardGenericUrls(chosen);
        const bySource = new Map();
        for (const [key, entry] of Object.entries(registry.entries)) {
            if (!entry.url) continue;
            const source = entry.source || 'unknown';
            if (!bySource.has(source)) bySource.set(source, { total: 0, urls: new Map() });
            const bucket = bySource.get(source);
            bucket.total += 1;
            bucket.urls.set(entry.url, (bucket.urls.get(entry.url) || 0) + 1);
        }
        for (const [source, bucket] of bySource) {
            for (const [url, count] of bucket.urls) {
                if (bucket.total >= 10 && count / bucket.total >= 0.9) generic.set(url, generic.get(url) || `every ${source} posting`);
            }
        }
        /* The boards that publish their own template, named in lib/posting-image.js with the evidence
         * for each. A picture from one of those is refused however many employers share it. */
        for (const entry of Object.values(registry.entries)) {
            if (!entry.url || entry.generic) continue;
            const furniture = isBoardFurniture(entry.url);
            if (!furniture) continue;
            entry.generic = true;
            entry.reason = `the picture is ${furniture.why}, so it is the board's and not this posting's`;
            entry.url = '';
            entry.kind = '';
        }
        let refused = 0;
        for (const [url, why] of generic) {
            for (const entry of Object.values(registry.entries)) {
                if (entry.url !== url) continue;
                entry.generic = true;
                entry.reason = typeof why === 'number'
                    ? `the board publishes this picture for ${why} employers, so it is the board's and not this posting's`
                    : `the board publishes this picture for ${why}, so it is the board's and not this posting's`;
                entry.url = '';
                entry.kind = '';
                refused += 1;
            }
        }
        return refused;
    };

    /* A board that publishes one file for every posting it lists has, in effect, already told us what
     * its other postings would publish. Measured on greenhouse 2026-12-20: every posting read on a
     * board shared one url (tamara 39 of 39, binance 64 of 64, speechify 66 of 66, anduril 23 of 23).
     * So a posting whose page could not be read may take its board's file - but only when the board
     * was read at least three times and at least nine in ten of those reads published the same file.
     * The entry says it came this way, so nothing downstream mistakes it for a page read. */
    if (flag('board-fallback')) {
        const boardOf = (url) => {
            try {
                const parsed = new URL(url);
                const first = parsed.pathname.split('/').filter(Boolean)[0] || '';
                return `${parsed.hostname}/${first}`;
            } catch (err) { return ''; }
        };
        const boards = new Map();
        for (const [key, entry] of Object.entries(registry.entries)) {
            if (!entry.url || entry.generic) continue;
            const item = all.find((candidate) => candidate.key === key);
            if (!item) continue;
            const board = boardOf(item.url);
            if (!board) continue;
            if (!boards.has(board)) boards.set(board, { read: 0, urls: new Map(), source: entry.source });
            const bucket = boards.get(board);
            bucket.read += 1;
            bucket.urls.set(entry.url, (bucket.urls.get(entry.url) || 0) + 1);
        }
        const uniform = new Map();
        for (const [board, bucket] of boards) {
            if (bucket.read < 3) continue;
            const [url, count] = Array.from(bucket.urls.entries()).sort((a, b) => b[1] - a[1])[0];
            if (count / bucket.read >= 0.9) uniform.set(board, { url, read: bucket.read, count });
        }
        /* The pixels of the board's file, from a posting on that board that was actually read: the
         * kind is a fact about the file, and it does not change because this row's page was blocked. */
        const measured = new Map();
        for (const [key, entry] of Object.entries(registry.entries)) {
            if (!entry.url || !entry.kind || entry.boardFallback) continue;
            if (!measured.has(entry.url)) measured.set(entry.url, entry);
        }
        let filled = 0;
        for (const item of all) {
            if (registry.entries[item.key] && !registry.entries[item.key].unreadable) continue;
            const board = boardOf(item.url);
            const found = uniform.get(board);
            if (!found) continue;
            const source = registry.entries[item.key] ? registry.entries[item.key].source : (item.row.source || item.kind);
            const example = measured.get(found.url) || {};
            registry.entries[item.key] = {
                url: found.url, kind: example.kind || '', page: item.url,
                width: example.width, height: example.height, bytes: example.bytes, type: example.type,
                sourceSha256: example.sourceSha256 || '',
                rule: `the board publishes one file for every posting it lists: ${found.count} of ${found.read} postings read on this board published it, and this page could not be read`,
                company: item.company, source, at: today(), boardFallback: true
            };
            filled += 1;
        }
        /* an earlier fallback run may have filled rows before their board's file was measured */
        for (const entry of Object.values(registry.entries)) {
            if (!entry.boardFallback || !entry.url || entry.kind) continue;
            const example = measured.get(entry.url);
            if (!example) continue;
            entry.kind = example.kind; entry.width = example.width; entry.height = example.height;
            entry.bytes = example.bytes; entry.type = example.type; entry.sourceSha256 = example.sourceSha256 || '';
        }
        for (const [key, entry] of Object.entries(registry.entries)) {
            if (entry.url) og[key] = { url: entry.url, kind: entry.kind, width: entry.width, height: entry.height, company: entry.company || '' };
            else delete og[key];
        }
        fs.writeFileSync(OG_FILE, `${JSON.stringify(og, null, 1)}\n`);
        writeRegistry();
        console.log(`[posting-images] board fallback: ${uniform.size} board(s) uniform, ${filled} posting(s) filled from their board's file`);
        return;
    }

    if (flag('regroup')) {
        const refused = refuseBoardFurniture();
        for (const [key, entry] of Object.entries(registry.entries)) {
            if (entry.url) og[key] = { url: entry.url, kind: entry.kind, width: entry.width, height: entry.height, company: entry.company || '' };
            else delete og[key];
        }
        fs.writeFileSync(OG_FILE, `${JSON.stringify(og, null, 1)}\n`);
        const { counts, reasons } = writeRegistry();
        console.log(`[posting-images] regrouped: ${counts.logo} logo, ${counts.banner} banner, ${counts.none} none, ${counts.generic} refused as board furniture (${refused} entr(ies) this pass)`);
        return;
    }

    let read = 0;
    let noPicture = 0;
    let errors = 0;
    let chunks = 0;
    /* Pages that answered nothing this run. A dead host and a slow one look the same from here, so
     * they are not settled unless the caller says so: --settle-unreadable records them as read and
     * unanswered, which drains the queue honestly instead of retrying a host that is gone forever. */
    const unreadable = new Map();

    while (remaining.length && (Date.now() - startedAt) < budgetMs) {
        const chunk = remaining.splice(0, chunkSize);
        chunks += 1;
        const orgNames = new Map(chunk.map((item) => [item.url, [item.company]]));
            const records = await readPages(chunk.map((item) => item.url), {
            browser: opt('browser', 'never'),
            concurrency,
            maxRequestsPerMinute: Number(opt('per-minute', '90')) || undefined,
            orgNames
        });

        /* Phase one, no network: what each page offers, and a settled answer for the pages that offer
         * nothing. A row that already carries an image keeps it only if that image passes the same
         * rule a fresh one does: a favicon blown up in a cover is worse than an honest empty. */
        const pending = [];
        for (const item of chunk) {
            const record = records.get(item.url);
            read += 1;
            const pageUrl = (record && (record.finalUrl || item.url)) || item.url;
            const origin = item.row.source || item.kind;
            /* A page that answered nothing is not a posting with no picture, and a board that
             * refused us (greenhouse answers 406 to a burst) has told us nothing at all. Only a dead
             * posting is settled here; everything else stays in the queue for a later run. */
            const dead = record && (record.status === 404 || record.status === 410);
            if (!record || record.status !== 200) {
                errors += 1;
                /* The page did not answer, but the row may still carry an image an earlier run took
                 * from it. That image is judged on its own: it is fetched and measured even when the
                 * page cannot be re-read, so a good picture is not thrown away with a dead host and a
                 * favicon does not survive because its page was unreachable. */
                const carried = String(item.row.thumbnail || item.row.imageUrl || '').trim();
                if (carried && isUsableAddress(carried) && imageBelongsToPage(carried, item.url, { registry: cdns }).ok) {
                    pending.push({ item, record: null, pageUrl: item.url, url: carried, inherited: true });
                    continue;
                }
                if (!dead) unreadable.set(item.key, { item, origin, page: item.url, status: record ? record.status : 0, reason: record && record.error ? record.error : `page answered ${record ? record.status : 0}` });
                if (dead) {
                    registry.entries[item.key] = {
                        url: '', kind: '', page: item.url, reason: `page answered ${record.status}`,
                        company: item.company, source: origin, at: today(), none: true, status: record.status,
                        dropped: carried || ''
                    };
                }
                continue;
            }
            const first = pickPostingCandidate(record, { pageUrl, registry: cdns });
            if (first) { pending.push({ item, record, pageUrl, url: first.url, inherited: false }); continue; }
            /* Nothing to take, but is this the posting at all? A block page, a JavaScript shell and a
             * posting with no picture all look alike from here; the page has to show the role or the
             * company before "it publishes no picture" is an answer rather than a failure to read. */
            const identity = postingIdentity(record, item.row);
            if (record.needsBrowser && !identity.showsRole && !identity.showsCompany) {
                /* It answered, but not with the posting: a shell, a challenge or a redirect. That is a
                 * failure to read, not a posting without a picture, so it is left for a later run
                 * unless the caller settles it. */
                unreadable.set(item.key, { item, origin, page: pageUrl, status: 200, reason: 'the page did not show the posting' });
                continue;
            }
            const inherited = String(item.row.thumbnail || item.row.imageUrl || '').trim();
            if (inherited && isUsableAddress(inherited) && imageBelongsToPage(inherited, pageUrl, { registry: cdns }).ok) {
                pending.push({ item, record, pageUrl, url: inherited, inherited: true });
                continue;
            }
            noPicture += 1;
            registry.entries[item.key] = {
                url: '', kind: '', page: pageUrl,
                reason: inherited
                    ? `the page publishes no picture, and the image the row already carried is not one (${inherited})`
                    : 'the page publishes no picture of its own',
                company: item.company, source: origin, at: today(), none: true, status: 200,
                dropped: inherited || ''
            };
        }

        /* Phase two, the network: one fetch of each file, three a second to any one host, with the
         * pool spread across hosts - a second to Greenhouse's CDN does not cost Lever anything. */
        let cursor = 0;
        await Promise.all(Array.from({ length: Math.min(probeWorkers, pending.length) }, async () => {
            while (cursor < pending.length) {
                const entry = pending[cursor];
                cursor += 1;
                entry.probe = await probe(entry.url);
            }
        }));

        /* Phase three: the decision, from the measured file rather than from the words in its address. */
        for (const entry of pending) {
            const item = entry.item;
            const origin = item.row.source || item.kind;
            const sizes = new Map([[entry.url, entry.probe || { width: 0, height: 0, bytes: 0, type: '' }]]);
            const decided = choosePostingImage(
                entry.inherited ? { url: entry.pageUrl, finalUrl: entry.pageUrl, ogImage: entry.url, images: [] } : entry.record,
                { pageUrl: entry.pageUrl, registry: cdns, sizes }
            );
            if (!decided || !decided.kind) {
                noPicture += 1;
                /* NO PICTURE IS TWO FACTS, AND `unreadable` IS WHAT TELLS THEM APART. A page that was
                 * read and publishes no picture is an answer; a page whose picture could not be
                 * measured is a question nobody got to ask. Written the same way, the second read as
                 * the first and the posting was frozen as a plate forever: measured on 27 December
                 * 2026, three pages whose picture could not be measured were indistinguishable in this
                 * file from the 235 that publish none, so no later run would look at them again. The
                 * marker is the one the unreadable settle below already writes and the one the queue
                 * reads, so the two paths cannot mean different things by it. The reason string stays:
                 * "could not be measured" and "a session error" are different evidence. */
                const couldNotBeMeasured = !entry.inherited;
                registry.entries[item.key] = {
                    url: '', kind: '', page: entry.pageUrl,
                    reason: entry.inherited
                        ? `the page publishes no picture, and the image the row already carried is not one (${entry.url})`
                        : 'the picture the page publishes could not be measured',
                    company: item.company, source: origin, at: today(), none: true, status: 200,
                    ...(couldNotBeMeasured ? { unreadable: true } : {}),
                    dropped: entry.inherited ? entry.url : ''
                };
                continue;
            }
            /* His ruling of 23 December, before the picture is written: a poster is the employer's own
               asset. A rendering of the page, a board-generated card that repeats the posting's own
               title, and a list of other companies are refused here, at the one place a picture is
               chosen, so a re-derive cannot bring one back. `looksLikePageRender` is the pixel verdict
               when the reader could measure one; without it the answer is `unsure` and the picture is
               kept, because refusing on no evidence would delete real posters. */
            const poster = posterVerdict(
                { thumbnail: decided.url, title: item.row.title, orgName: item.company },
                { alt: decided.alt, filename: decided.url, looksLikePageRender: decided.pageRender }
            );
            if (isRefusedPoster(poster)) {
                noPicture += 1;
                registry.entries[item.key] = {
                    url: '', kind: '', page: entry.pageUrl,
                    reason: poster.rule,
                    company: item.company, source: origin, at: today(), none: true, status: 200,
                    dropped: decided.url
                };
                continue;
            }
            registry.entries[item.key] = {
                url: decided.url,
                kind: decided.kind,
                page: entry.pageUrl,
                rule: entry.inherited
                    ? `the page publishes nothing new; the image the row already carried passes the same rule (${decided.rule})`
                    : decided.rule,
                width: decided.width,
                height: decided.height,
                bytes: decided.bytes,
                type: decided.type,
                sourceSha256: (entry.probe && entry.probe.sha256) || '',
                company: item.company,
                source: origin,
                at: today()
            };
        }

        const { counts } = writeRegistry();
        console.log(`[posting-images] chunk ${chunks}: ${read} page(s) read, ${Object.keys(registry.entries).length} answered (${counts.logo} logo, ${counts.banner} banner, ${counts.none} none, ${counts.generic} board furniture), ${errors} error(s)`);
    }

    if (flag('settle-unreadable')) {
        for (const [key, failed] of unreadable) {
            if (registry.entries[key]) continue;
            registry.entries[key] = {
                url: '', kind: '', page: failed.page,
                reason: `the page could not be read (${failed.reason})`,
                company: failed.item.company, source: failed.origin, at: today(),
                none: true, status: failed.status, unreadable: true
            };
        }
        console.log(`[posting-images] settled ${unreadable.size} unreadable page(s)`);
    }

    refuseBoardFurniture();

    /* The map the build reads: only a picture that survived, and a posting with none is removed from
     * it rather than left holding a stale url. */
    for (const [key, entry] of Object.entries(registry.entries)) {
        if (entry.url) og[key] = { url: entry.url, kind: entry.kind, width: entry.width, height: entry.height, company: entry.company || '' };
        else delete og[key];
    }
    fs.writeFileSync(OG_FILE, `${JSON.stringify(og, null, 1)}\n`);
    const { counts, reasons } = writeRegistry();

    if (flag('write-rows')) stampRows(ROOT, registry);

    const seconds = Number(((Date.now() - startedAt) / 1000).toFixed(1));
    console.log(`[posting-images] ${chunks} chunk(s), ${read} page(s) in ${seconds}s: ${counts.logo} logo, ${counts.banner} banner, ${counts.none} with no picture, ${counts.generic} refused as board furniture, ${errors} error(s)`);
    console.log(`[posting-images] nothing, by reason: ${reasons.no_picture_published} the page publishes none, ${reasons.dead_posting} dead posting, ${reasons.could_not_be_read} could not be read, ${reasons.dropped_inherited} the image the row carried was not one`);
    console.log(`[posting-images] ${remaining.length} posting page(s) left; wrote ${path.relative(ROOT, REGISTRY_FILE)} and ${path.relative(ROOT, OG_FILE)}`);
})().catch((err) => {
    console.error('[posting-images] failed:', (err && err.stack) || err);
    process.exit(1);
});
