/*
 * Generate the detail-page shards from the shipped catalogue.
 *
 * details.html needs exactly one course row. Today it downloads the whole catalogue - 11.9 MB
 * uncompressed, about 1.77 MB gzipped - and parses 10,241 records to find that row. This writes a
 * fixed set of shard files keyed by the course id, so the page can fetch one file of roughly a
 * hundred kilobytes and render the same record from the same bytes.
 *
 *   npm run shards:build
 *
 * The shard a course lands in is a pure function of its id (FNV-1a 32-bit, modulo SHARD_COUNT),
 * implemented identically in frontend/js/course-shard.js. A shard is a JSON object mapping id to
 * the catalogue row, verbatim, so the page renders exactly what the full catalogue would give it.
 *
 * Run this on the final tip as the last commit before shipping: the shards are generated data, and
 * a shard set that disagrees with courses-catalog.json is what scripts/ci/verify-course-shards.js
 * fails on.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const CATALOGUE = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const OUT_DIR = path.join(ROOT, 'frontend', 'data', 'course-shards');
/* The number of shards is a size decision, and the size is the guard's: a shard may not exceed
 * 200 KB gzipped (scripts/ci/verify-course-shards.js). At 10,276 rows 16 shards held ~80 KB each;
 * at 32,587 rows the same 16 hold ~1.0 MB each and the guard fails the build. 128 shards hold
 * ~255 rows and 130-160 KB gzipped, measured on the 15 December full-Coursera tree. The builder,
 * the guard and frontend/js/course-shard.js read this one number, so a count cannot drift between
 * the file names a page asks for and the files the build wrote. */
const SHARD_COUNT = 128;

/** FNV-1a over the id's UTF-16 code units; the same loop lives in frontend/js/course-shard.js. */
function hashId(id) {
    let hash = 0x811c9dc5;
    const text = String(id);
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
}

function shardName(id, count = SHARD_COUNT) {
    const n = hashId(id) % count;
    return `${String(n).padStart(2, '0')}.json`;
}

function build(catalogueRows, count = SHARD_COUNT) {
    const shards = new Map();
    for (let i = 0; i < count; i += 1) shards.set(`${String(i).padStart(2, '0')}.json`, {});
    for (const row of catalogueRows) {
        if (!row || row.id === undefined || row.id === null) continue;
        const name = shardName(row.id, count);
        shards.get(name)[String(row.id)] = row;
    }
    return shards;
}

function main() {
    const rows = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
    if (!Array.isArray(rows)) throw new Error(`${CATALOGUE} holds no array of courses`);
    const shards = build(rows);
    fs.mkdirSync(OUT_DIR, { recursive: true });
    // a stale file from an earlier shard count would be shipped forever
    for (const existing of fs.readdirSync(OUT_DIR)) {
        if (!shards.has(existing)) fs.unlinkSync(path.join(OUT_DIR, existing));
    }
    const summary = [];
    for (const [name, doc] of shards) {
        const text = JSON.stringify(doc);
        fs.writeFileSync(path.join(OUT_DIR, name), text, 'utf8');
        summary.push(`${name}: ${Object.keys(doc).length} rows, ${(Buffer.byteLength(text) / 1024).toFixed(0)} KB`);
    }
    const total = [...shards.values()].reduce((n, doc) => n + Object.keys(doc).length, 0);
    console.log(`[shards] ${rows.length} catalogue row(s) -> ${shards.size} shard(s), ${total} entry(s)`);
    for (const line of summary) console.log(`[shards] ${line}`);
    if (total !== rows.length) throw new Error(`[shards] ${rows.length} rows but ${total} entries`);
}

if (require.main === module) {
    try {
        main();
    } catch (err) {
        console.error('[shards] failed:', err.message);
        process.exit(1);
    }
}

module.exports = { hashId, shardName, build, main, SHARD_COUNT, OUT_DIR, CATALOGUE };
