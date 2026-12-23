#!/usr/bin/env node
/* Card image URLs arrive from a page's own meta tags, and a meta tag's content is HTML: the
 * attribute holds "&amp;" where the URL has "&". A browser decodes the attribute once before it
 * uses it; the harvester used to store the attribute as written.
 *
 * That is how 21 catalogue rows came to carry a thumbnail like
 *   https://www.hull.ac.uk/image-library/.../photo.jpg?w=1200&amp;h=800&amp;crop=1200,630,0,65
 * The URL still answered 200, so no card broke and no check failed - the display-text gate skips
 * url fields on purpose, because they are fetched rather than read. What was lost was every query
 * parameter after the first: the server saw a parameter named "amp;h" and the picture came back at
 * the wrong size or crop. Small, invisible, and wrong.
 *
 * The readers are fixed - scripts/ingestion/reverse-api-ingestion.js extractOgImage and
 * scripts/build/crawl-og-images.js ogImage both decode once now - so the next harvest writes the
 * URL a browser would use. This repairs the rows already shipped the same way, rather than by
 * editing the file by hand: it re-reads each row's own page through the fixed reader, and falls
 * back to decoding the stored attribute once (which is what the fixed reader would have produced
 * for the same page) only when the page cannot be read, naming those rows.
 *
 * frontend/data/catalogue-index.json is not repaired here: it is rebuilt from the catalogue by
 * scripts/build/catalogue-index.js, and scripts/ci/verify-data-counts.js fails on it if it is left
 * behind, which is how the 21 encoded thumbnails in the index were found on 23 December. Run the
 * builder after this.
 *
 * Every copy of the catalogue is written or none is: a repair that fixes the shipped copy and
 * leaves the registry copy holding the encoding is the same defect in a different place. The files
 * built from the catalogue are repaired by the same pairs, because a shard that still holds the
 * encoded URL is the card on the details page.
 *
 *   node scripts/ci/decode-image-urls.js            # repair and report
 *   node scripts/ci/decode-image-urls.js --check    # report only, exit 1 if anything is encoded
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { decodeEntitiesOnce, hasEntity } = require(path.join(__dirname, '..', '..', 'backend', 'lib', 'display-text.js'));
const { extractOgImage } = require(path.join(__dirname, '..', 'ingestion', 'lib', 'og-image.js'));

const ROOT = path.join(__dirname, '..', '..');
const CHECK_ONLY = process.argv.includes('--check');
const UA = 'HuntYourTrackBot/1.0 (+https://github.com/EngMohamedElabsy/HuntYourTrack; card images)';
const TIMEOUT_MS = 20000;

/* The catalogue ships in two copies since 23 December (the nosql mirror went), and a row lives in
   both. Listed here rather than discovered, so a copy that stops being written is a loud failure
   instead of a quiet one. */
const COPIES = [
    path.join('frontend', 'data', 'courses-catalog.json'),
    path.join('database', 'registry', 'courses-catalog.json'),
];

/* Files built from the catalogue that carry the same URLs: the detail page's shards, the card map,
   and the cover manifest. They are regenerated from the catalogue by their own scripts, so this
   only saves the wait - the value written here is the value the generator would produce from the
   repaired catalogue. */
const DERIVED = [
    path.join('frontend', 'data', 'card-images.json'),
    path.join('frontend', 'data', 'covers-manifest.json'),
    path.join('frontend', 'data', 'course-shards'),
];

/* The packed client is the map the cards actually read, and scripts/ci/verify-client-map.js fails
   when it disagrees with frontend/data/card-images.json. It is not JSON, so it takes the same
   value pairs by plain text rather than being parsed. */
const CLIENT = path.join('frontend', 'js', 'card-images.js');

/* The fields that hold a URL a card fetches. `title`, `provider` and the descriptions are display
   text and are handled by scripts/ci/decode-display-entities.js; a url is not read aloud, it is
   requested, so it is repaired here and nowhere else. */
const IMAGE_FIELDS = ['thumbnail', 'imageUrl', 'image_url', 'image', 'url', 'src', 'cover', 'logo'];

const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

/* The image fields of one row, as [field, value] pairs. `image` may be a string or an object with
   a `url`, which is how a posting records the picture it chose and the rule that chose it. */
function imageFields(row) {
    const out = [];
    for (const field of IMAGE_FIELDS) {
        const value = row[field];
        if (typeof value === 'string' && value) out.push([field, value]);
        else if (value && typeof value === 'object' && typeof value.url === 'string' && value.url) out.push([`${field}.url`, value.url]);
    }
    return out;
}

async function pageImage(row) {
    const page = String(row.enrollmentUrl || row.source_url || row.applyUrl || '').trim();
    if (!/^https?:\/\//i.test(page)) return { url: '', why: 'the row carries no page to read' };
    try {
        const res = await fetch(page, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) return { url: '', why: `the page answered ${res.status}` };
        const html = await res.text();
        const url = extractOgImage(html, res.url || page);
        return url ? { url, why: '' } : { url: '', why: 'the page publishes no og:image' };
    } catch (e) {
        return { url: '', why: /timeout|abort/i.test(String(e && e.message)) ? 'the page timed out' : 'the page could not be fetched' };
    }
}

function derivedFiles() {
    const out = [];
    for (const rel of DERIVED) {
        const full = path.join(ROOT, rel);
        if (!fs.existsSync(full)) continue;
        if (fs.statSync(full).isDirectory()) {
            for (const name of fs.readdirSync(full)) if (name.endsWith('.json')) out.push(path.join(rel, name));
        } else out.push(rel);
    }
    return out;
}

/* Entity-bearing image urls a derived file still holds. These are records of a picture, not rows
   with a page to re-read, so one decode of the value is the whole repair. */
function derivedWork() {
    const work = [];
    for (const rel of derivedFiles()) {
        const data = read(rel);
        const rows = Array.isArray(data) ? data : Object.values(data);
        for (const row of rows) {
            if (!row || typeof row !== 'object') continue;
            for (const [field, value] of imageFields(row)) {
                if (/^https?:\/\//i.test(value) && hasEntity(value)) work.push({ rel, field, was: value });
            }
        }
    }
    /* The client is not JSON: scan its text for urls, because a card painting an encoded url is the
       defect this file exists to remove, and the client is where it paints it. */
    const clientFile = path.join(ROOT, CLIENT);
    if (fs.existsSync(clientFile)) {
        const text = fs.readFileSync(clientFile, 'utf8');
        const seen = new Set();
        for (const value of text.match(/https?:\/\/[^"\s\\]+/g) || []) {
            if (!hasEntity(value) || seen.has(value)) continue;
            seen.add(value);
            work.push({ rel: CLIENT, field: 'url', was: value });
        }
    }
    return work;
}

(async () => {
    const shipped = read(COPIES[0]);
    const work = [];
    for (const row of shipped) {
        for (const [field, value] of imageFields(row)) {
            if (hasEntity(value)) work.push({ id: row.id, field, was: value, row });
        }
    }
    console.log(`catalogue image url fields carrying an entity-encoded sequence: ${work.length}`);

    const changes = [];
    for (const item of work) {
        const decoded = decodeEntitiesOnce(item.was);
        const page = await pageImage(item.row);
        /* The page is the source of truth when it answers with the picture this row already holds
           in its decoded form; when it answers with something else, the stored attribute is what
           this row recorded and one decode of it is the honest repair. */
        const how = page.url && page.url === decoded ? 're-read from the page'
            : page.url ? 'decoded once (the page now publishes a different picture)'
                : `decoded once (${page.why})`;
        const next = page.url && page.url === decoded ? page.url : decoded;
        if (next !== item.was) changes.push({ ...item, next, how });
        console.log(`  ${item.id} ${item.field}: ${item.was.slice(0, 110)}`);
        console.log(`      -> ${next.slice(0, 110)}  [${how}]`);
    }

    const derived = derivedWork().map((d) => ({ ...d, next: decodeEntitiesOnce(d.was) })).filter((d) => d.next !== d.was);
    console.log(`derived files still holding one: ${derived.length}`);
    for (const d of derived) console.log(`  ${d.rel} ${d.field}: ${d.was.slice(0, 110)}`);

    if (!changes.length && !derived.length) {
        console.log('nothing to repair');
        return;
    }
    if (CHECK_ONLY) {
        console.error(`${changes.length} catalogue field(s) and ${derived.length} derived field(s) are entity-encoded. Run without --check to repair them.`);
        process.exit(1);
    }

    /* A textual rewrite, so every other byte of a 38 MB and a 64 MB file stays where it was; the
       replacement is the JSON-escaped string, and every copy must hold the same number of
       occurrences or nothing is written. */
    const texts = COPIES.map((rel) => ({ rel, file: path.join(ROOT, rel) }));
    if (changes.length) {
        const plan = texts.map(({ rel, text }) => ({ rel, counts: changes.map((c) => ({ c, n: (text || fs.readFileSync(path.join(ROOT, rel), 'utf8')).split(JSON.stringify(c.was)).length - 1 })) }));
        /* A value may legitimately appear more than once - two Abertay rows share one banner - so
           the rule is not "exactly once" but "the same number of times in every copy". A copy
           holding a different count is a copy that would be left disagreeing with the others. */
        for (const { c } of plan[0].counts) {
            const counts = plan.map((p) => p.counts.find((x) => x.c === c).n);
            if (counts.some((x) => x !== counts[0]) || counts[0] === 0) {
                const detail = plan.map((p, i) => `${p.rel}: ${counts[i]}`).join(', ');
                console.error(`${c.id} ${c.field} appears ${detail}. Nothing was written: a repair that lands in one copy and not the other is the defect this file exists to prevent.`);
                process.exit(1);
            }
        }
        for (const { rel } of texts) {
            const file = path.join(ROOT, rel);
            let text = fs.readFileSync(file, 'utf8');
            for (const c of changes) text = text.split(JSON.stringify(c.was)).join(JSON.stringify(c.next));
            fs.writeFileSync(file, text);
            console.log(`wrote ${rel}: ${changes.length} value(s)`);
        }
    }

    /* The client, by the same pairs, before the derived scan reports anything. */
    if (changes.length) {
        const clientFile = path.join(ROOT, CLIENT);
        if (fs.existsSync(clientFile)) {
            const before = fs.readFileSync(clientFile, 'utf8');
            let after = before;
            let n = 0;
            for (const c of changes) {
                const hits = after.split(JSON.stringify(c.was)).length - 1;
                if (!hits) continue;
                n += hits;
                after = after.split(JSON.stringify(c.was)).join(JSON.stringify(c.next));
            }
            if (after !== before) {
                fs.writeFileSync(clientFile, after);
                console.log(`wrote ${CLIENT}: ${n} value(s)`);
            }
        }
    }

    const byFile = new Map();
    for (const d of derived) byFile.set(d.rel, (byFile.get(d.rel) || []).concat([d]));
    for (const [rel, items] of byFile) {
        const file = path.join(ROOT, rel);
        let text = fs.readFileSync(file, 'utf8');
        for (const d of items) text = text.split(JSON.stringify(d.was)).join(JSON.stringify(d.next));
        fs.writeFileSync(file, text);
        console.log(`wrote ${rel}: ${items.length} value(s)`);
    }
    console.log(`repaired ${changes.length} catalogue field(s) in ${COPIES.length} copies and ${derived.length} derived field(s) in ${byFile.size} file(s)`);
})().catch((e) => { console.error(e); process.exit(1); });
