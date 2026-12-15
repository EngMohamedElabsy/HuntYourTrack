/*
 * Fail the build when the shipped course shards disagree with the shipped catalogue.
 *
 * The detail page's fast path trusts that frontend/data/course-shards/<NN>.json holds exactly the
 * rows frontend/data/courses-catalog.json holds, in the shard the id hashes to. Generated data
 * that drifts from its source has bitten this repository four times, so this check is the guard,
 * not the generator's own summary:
 *
 *   - a course in the catalogue with no shard entry        -> red
 *   - a shard entry with no course in the catalogue        -> red
 *   - an entry in the wrong shard for its id               -> red
 *   - more files than the builder writes (SHARD_COUNT), or a shard over MAX_GZIP -> red
 *
 *   node scripts/ci/verify-course-shards.js
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..', '..');
const CATALOGUE = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const SHARD_DIR = path.join(ROOT, 'frontend', 'data', 'course-shards');

const { shardName, hashId, SHARD_COUNT } = require('../build/course-shards');
/* The count is the builder's, not a second number: a shard set is wrong when it is not the set the
 * builder writes, and a hard-coded 32 here let the two drift apart. */
const MAX_SHARDS = SHARD_COUNT;
const MAX_GZIP_BYTES = 200 * 1024;

/**
 * @param {object[]} catalogueRows rows of courses-catalog.json
 * @param {Map<string, {rows: object, gzBytes?: number}>} shardDocs file name -> parsed shard
 * @returns {string[]} problems; empty means the shard set agrees with the catalogue
 */
function verify(catalogueRows, shardDocs, limits = {}) {
    const maxShards = limits.maxShards || MAX_SHARDS;
    const maxGzip = limits.maxGzipBytes || MAX_GZIP_BYTES;
    const problems = [];
    const catalogueIds = new Map();
    for (const row of catalogueRows) {
        if (!row || row.id === undefined || row.id === null) continue;
        catalogueIds.set(String(row.id), row);
    }
    if (shardDocs.size > maxShards) problems.push(`${shardDocs.size} shard file(s), the limit is ${maxShards}`);
    const seen = new Map();
    for (const [name, doc] of shardDocs) {
        const rows = (doc && doc.rows) || {};
        if (doc && typeof doc.gzBytes === 'number' && doc.gzBytes > maxGzip) {
            problems.push(`${name} is ${doc.gzBytes} bytes gzipped, the limit is ${maxGzip}`);
        }
        for (const [id, record] of Object.entries(rows)) {
            if (!catalogueIds.has(id)) {
                problems.push(`${name} holds ${id}, which is not in courses-catalog.json`);
                continue;
            }
            if (seen.has(id)) {
                problems.push(`${id} appears in both ${seen.get(id)} and ${name}`);
                continue;
            }
            seen.set(id, name);
            const expected = shardName(id);
            if (expected !== name) problems.push(`${id} is in ${name} but hashes to ${expected}`);
            const source = catalogueIds.get(id);
            if (JSON.stringify(record) !== JSON.stringify(source)) {
                problems.push(`${id} in ${name} differs from its courses-catalog.json row`);
            }
        }
    }
    const missing = [...catalogueIds.keys()].filter((id) => !seen.has(id));
    if (missing.length) {
        problems.push(`${missing.length} course(s) in courses-catalog.json with no shard entry (e.g. ${missing.slice(0, 3).join(', ')})`);
    }
    return problems;
}

function loadShards(dir = SHARD_DIR) {
    const docs = new Map();
    if (!fs.existsSync(dir)) return docs;
    for (const name of fs.readdirSync(dir).sort()) {
        if (!name.endsWith('.json')) continue;
        const file = path.join(dir, name);
        const bytes = fs.readFileSync(file);
        docs.set(name, { rows: JSON.parse(bytes.toString('utf8')), gzBytes: zlib.gzipSync(bytes).length });
    }
    return docs;
}

function main() {
    if (!fs.existsSync(CATALOGUE)) {
        console.error(`MISSING ${CATALOGUE}`);
        process.exit(1);
    }
    const catalogue = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
    const shards = loadShards();
    const problems = verify(Array.isArray(catalogue) ? catalogue : [], shards);
    let rows = 0;
    let largest = { name: '', gzBytes: 0 };
    for (const [name, doc] of shards) {
        rows += Object.keys(doc.rows || {}).length;
        if ((doc.gzBytes || 0) > largest.gzBytes) largest = { name, gzBytes: doc.gzBytes };
    }
    if (problems.length) {
        for (const problem of problems.slice(0, 20)) console.error(`SHARD-DRIFT ${problem}`);
        if (problems.length > 20) console.error(`SHARD-DRIFT ... and ${problems.length - 20} more`);
        console.error(`SHARD-DRIFT ${problems.length} problem(s) between frontend/data/courses-catalog.json and frontend/data/course-shards/`);
        process.exit(1);
    }
    console.log(`ok course shards: ${shards.size} file(s), ${rows} entries for ${Array.isArray(catalogue) ? catalogue.length : 0} catalogue row(s), largest ${largest.name} at ${largest.gzBytes} bytes gzipped`);
}

if (require.main === module) main();

module.exports = { verify, loadShards, main, MAX_SHARDS, MAX_GZIP_BYTES };
