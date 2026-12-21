/*
 * Generate the provider-page shards from the shipped registry.
 *
 * provider.html needs exactly one provider row: its name, type, country, region, website, the
 * courses the catalogue files under it, and the sentence that says why a provider has none.
 * Today it reads all three files that carry those facts - providers.json (2.1 MB),
 * provider-courses.json (562 KB) and provider-coverage.json (811 KB) - to find one row, and the
 * page's heading stays the bare word "Provider" until the last of them lands. Measured on the
 * deployed build, that is the ten seconds a visitor spends looking at a heading that names
 * nothing.
 *
 * This writes a fixed set of shard files keyed by the provider slug, so the page fetches one file
 * of roughly thirty kilobytes and paints from it. The row it renders is the registry row verbatim,
 * so the page shows exactly what providers.json would have given it.
 *
 *   npm run providers:shards
 *
 * The shard a provider lands in is a pure function of its slug (FNV-1a 32-bit, modulo
 * SHARD_COUNT), implemented identically in frontend/js/provider-shard.js. Run this on the final tip
 * as the last commit before shipping: the shards are generated data, and a shard set that
 * disagrees with providers.json is what scripts/ci/verify-provider-shards.js fails on.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PROVIDERS = path.join(ROOT, 'frontend', 'data', 'providers.json');
const COURSES = path.join(ROOT, 'frontend', 'data', 'provider-courses.json');
const COVERAGE = path.join(ROOT, 'frontend', 'data', 'provider-coverage.json');
const MANUAL = path.join(ROOT, 'frontend', 'data', 'manual-postings.json');
const OUT_DIR = path.join(ROOT, 'frontend', 'data', 'provider-shards');

/* 128 shards hold ~43 providers and ~35 KB each at 5,474 rows; the guard fails above 200 KB
 * uncompressed. The builder, the guard and frontend/js/provider-shard.js read this one number, so
 * a count cannot drift between the file names a page asks for and the files the build wrote. */
const SHARD_COUNT = 128;

/** FNV-1a over the slug's UTF-16 code units; the same loop lives in frontend/js/provider-shard.js. */
function hashId(id) {
    let hash = 0x811c9dc5;
    const text = String(id);
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
}

function shardName(slug, count = SHARD_COUNT) {
    const n = hashId(slug) % count;
    return `${String(n).padStart(2, '0')}.json`;
}

/* The same rule js/manual-postings.js applies: a hand-added row whose link the health pass recorded
 * as dead is in the ledger but not in the list, so it is not in the count either. */
function showable(row) {
    return String((row && row.verification && row.verification.verdict) || '') !== 'dead';
}

function build(providers, courses, coverage, handRows) {
    const shards = new Map();
    for (let i = 0; i < SHARD_COUNT; i += 1) shards.set(`${String(i).padStart(2, '0')}.json`, {});
    const handByProvider = {};
    (handRows || []).forEach((row) => {
        if (!row || row.kind !== 'course' || !showable(row)) return;
        const name = String(row.provider || '').trim();
        if (!name || !row.id) return;
        (handByProvider[name] = handByProvider[name] || []).push(String(row.id));
    });
    let entries = 0;
    for (const p of providers) {
        if (!p || !p.slug) continue;
        const slug = String(p.slug);
        /* the ledger's rows name their provider, not its slug, so this is the join key */
        const name = String(p.name || '').trim();
        const cov = (coverage && coverage[slug]) || {};
        shards.get(shardName(slug))[slug] = {
            /* the registry row, verbatim: the page prints what providers.json holds */
            p,
            /* the courses the collectors filed under this provider */
            c: Array.isArray(courses[slug]) ? courses[slug].map(String) : [],
            /* the courses an administrator added by hand, which the catalogue lists beside them */
            h: handByProvider[name] || [],
            /* why a provider has nothing, in the coverage file's own words */
            n: cov.note || '',
            s: cov.source || ''
        };
        entries += 1;
    }
    return { shards, entries, handProviders: Object.keys(handByProvider).length };
}

function main() {
    const providers = JSON.parse(fs.readFileSync(PROVIDERS, 'utf8'));
    const courses = JSON.parse(fs.readFileSync(COURSES, 'utf8'));
    const coverageDoc = JSON.parse(fs.readFileSync(COVERAGE, 'utf8'));
    const manualDoc = JSON.parse(fs.readFileSync(MANUAL, 'utf8'));
    if (!Array.isArray(providers)) throw new Error(`${PROVIDERS} holds no array of providers`);
    const { shards, entries, handProviders } = build(
        providers,
        courses || {},
        (coverageDoc && coverageDoc.providers) || {},
        (manualDoc && manualDoc.rows) || []
    );
    fs.mkdirSync(OUT_DIR, { recursive: true });
    for (const existing of fs.readdirSync(OUT_DIR)) {
        if (!shards.has(existing)) fs.unlinkSync(path.join(OUT_DIR, existing));
    }
    let biggest = { name: '', kb: 0 };
    for (const [name, doc] of shards) {
        const text = JSON.stringify({
            generated: (coverageDoc && coverageDoc.generated) || '',
            providers: doc
        });
        fs.writeFileSync(path.join(OUT_DIR, name), text, 'utf8');
        const kb = Buffer.byteLength(text) / 1024;
        if (kb > biggest.kb) biggest = { name, kb };
    }
    console.log(`[provider-shards] ${providers.length} provider row(s) -> ${shards.size} shard(s), ${entries} entry(s), ${handProviders} provider(s) with hand-added courses`);
    console.log(`[provider-shards] largest shard ${biggest.name} at ${biggest.kb.toFixed(0)} KB`);
    if (entries !== providers.length) throw new Error(`[provider-shards] ${providers.length} rows but ${entries} entries`);
}

if (require.main === module) main();

module.exports = { hashId, shardName, build, SHARD_COUNT };
