/*
 * The provider shards must say what the registry says.
 *
 * provider.html reads one shard (frontend/data/provider-shards/<NN>.json) instead of providers.json
 * and the two files beside it. A shard set that has drifted from the registry would make the page
 * print a name, a country or a course count the directory does not hold, and nothing would fail:
 * the page would simply be wrong, quietly, on the one surface a visitor reaches from a directory
 * row. This is the guard.
 *
 *   npm run providers:shards:check
 *
 * It fails when a provider is missing from the shards, appears twice, carries a row that differs
 * from providers.json, carries collected course ids that differ from provider-courses.json, carries
 * hand-added ids that differ from manual-postings.json's showable rows, or when a shard exceeds the
 * size ceiling the builder works to.
 */
const fs = require('fs');
const path = require('path');
const { build, shardName, SHARD_COUNT } = require('../build/provider-shards');

const ROOT = path.resolve(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const OUT_DIR = path.join(DATA, 'provider-shards');
const CEILING_KB = 200;

function readJson(name) {
    return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
}

function main() {
    const providers = readJson('providers.json');
    const courses = readJson('provider-courses.json');
    const coverageDoc = readJson('provider-coverage.json');
    const manualDoc = readJson('manual-postings.json');
    const expected = build(
        providers,
        courses || {},
        (coverageDoc && coverageDoc.providers) || {},
        (manualDoc && manualDoc.rows) || []
    );
    const problems = [];
    if (!fs.existsSync(OUT_DIR)) {
        problems.push(`${OUT_DIR} does not exist; run npm run providers:shards`);
    } else {
        const files = fs.readdirSync(OUT_DIR).sort();
        const wanted = [...expected.shards.keys()].sort();
        if (files.length !== wanted.length) {
            problems.push(`${files.length} shard file(s) on disk, ${wanted.length} expected`);
        }
        for (const name of wanted) {
            const file = path.join(OUT_DIR, name);
            if (!fs.existsSync(file)) { problems.push(`${name} is missing`); continue; }
            const text = fs.readFileSync(file, 'utf8');
            const kb = Buffer.byteLength(text) / 1024;
            if (kb > CEILING_KB) problems.push(`${name} is ${kb.toFixed(0)} KB, over the ${CEILING_KB} KB ceiling`);
            let doc;
            try { doc = JSON.parse(text); } catch (err) { problems.push(`${name} is not valid JSON`); continue; }
            const got = (doc && doc.providers) || {};
            const want = expected.shards.get(name);
            for (const slug of Object.keys(want)) {
                const a = got[slug];
                const b = want[slug];
                if (!a) { problems.push(`${name}: ${slug} is missing`); continue; }
                if (JSON.stringify(a.p) !== JSON.stringify(b.p)) problems.push(`${name}: ${slug} carries a registry row that differs from providers.json`);
                if (JSON.stringify(a.c) !== JSON.stringify(b.c)) problems.push(`${name}: ${slug} carries collected ids that differ from provider-courses.json`);
                if (JSON.stringify(a.h) !== JSON.stringify(b.h)) problems.push(`${name}: ${slug} carries hand-added ids that differ from manual-postings.json`);
                if (String(a.n || '') !== String(b.n || '')) problems.push(`${name}: ${slug} carries a coverage note that differs from provider-coverage.json`);
            }
            for (const slug of Object.keys(got)) {
                if (!want[slug]) problems.push(`${name}: ${slug} is in the shard but not in the registry (stale shard)`);
            }
        }
    }
    if (problems.length) {
        console.error(`[provider-shards:check] ${problems.length} problem(s)`);
        problems.slice(0, 40).forEach((p) => console.error('  - ' + p));
        process.exit(1);
    }
    console.log(`[provider-shards:check] ${providers.length} provider row(s) across ${SHARD_COUNT} shard(s) agree with the registry`);
}

main();
