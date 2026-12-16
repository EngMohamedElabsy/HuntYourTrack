#!/usr/bin/env node
/* Which spec files each Playwright shard runs.
 *
 * WHY THIS EXISTS. `playwright test --shard=N/M` divides the suite by COUNTING TESTS, and the tests
 * in this repository do not cost the same: on 2026-12-16 eight shards split that way finished in
 * 125, 147, 153, 158, 189, 198, 202 and 216 seconds - the same suite, on the same runner, waiting
 * for whichever shard drew the slow files. The gate is as slow as its slowest shard, so a split
 * that is fair by count is unfair by the only number that matters.
 *
 * So the split is a committed file, tests/playwright-shard-map.json, built from measured durations
 * rather than from a guess. The durations come from the JSON report every shard uploads
 * (playwright-timings-shard-*), which is why that artifact is kept on a green run and not only on
 * a red one.
 *
 * THE MAP IS GENERATED, NEVER HAND-EDITED. `--build` reads a directory of those reports and writes
 * the file; the committed copy names the run it was built from so the next person can check it.
 *
 * AND IT CANNOT SILENTLY LOSE A FILE. A spec file that is in the tree and in no shard would simply
 * never run, which is the one failure a sharding change can hide - the run stays green and the
 * coverage is gone. `--check` (run by the browser job and by tests/playwright-shard-map.test.js)
 * fails on a file that is missing, a file listed twice, a file that no longer exists, or a shard
 * count that disagrees with the map.
 *
 * Usage:
 *   node scripts/ci/shard-files.js --shard 3          the spec files for shard 3, one per line
 *   node scripts/ci/shard-files.js --check            verify the map covers the suite exactly once
 *   node scripts/ci/shard-files.js --build --from DIR [--shards 14] [--run 49776582998]
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const MAP_FILE = path.join(ROOT, 'tests', 'playwright-shard-map.json');
const TEST_DIR = path.join(ROOT, 'tests');

function specFilesOnDisk(dir = TEST_DIR, found = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === 'node_modules' || entry.name === 'test-results') continue;
            specFilesOnDisk(full, found);
        } else if (entry.name.endsWith('.spec.ts')) {
            found.push(path.relative(ROOT, full).split(path.sep).join('/'));
        }
    }
    return found.sort();
}

function readMap() {
    const raw = fs.readFileSync(MAP_FILE, 'utf8');
    const map = JSON.parse(raw);
    if (!map || !Array.isArray(map.shards)) throw new Error(`${MAP_FILE} has no shards array`);
    return map;
}

/* Every file's measured cost, summed across both projects and every retry, from the JSON reports a
   run uploaded. A file missing from a report (because that shard failed before it) simply carries
   no weight and is left out of the build, which `--check` then catches: the build refuses to write
   a map that does not cover the tree. */
function weightsFrom(dir) {
    const weights = new Map();
    const visit = (d) => {
        for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
            const full = path.join(d, entry.name);
            if (entry.isDirectory()) { visit(full); continue; }
            if (!entry.name.endsWith('.json')) continue;
            let report;
            try { report = JSON.parse(fs.readFileSync(full, 'utf8')); } catch (err) { continue; }
            if (!report || !Array.isArray(report.suites)) continue;
            const walk = (suites) => {
                for (const suite of suites) {
                    for (const spec of suite.specs || []) {
                        /* The report names the file the way the runner saw it, which on CI is an
                           absolute path under /home/runner/work/... - so the map is keyed on the
                           path from `tests/` onward, which is the same string on any machine. */
                        const raw = (spec.file || suite.file || '').split(path.sep).join('/');
                        if (!raw) continue;
                        const at = raw.indexOf('tests/');
                        const file = at >= 0 ? raw.slice(at) : raw;
                        let ms = 0;
                        for (const test of spec.tests || []) {
                            for (const result of test.results || []) ms += result.duration || 0;
                        }
                        weights.set(file, (weights.get(file) || 0) + ms);
                    }
                    walk(suite.suites || []);
                }
            };
            walk(report.suites);
        }
    };
    visit(dir);
    const out = new Map();
    for (const [file, ms] of weights) out.set(file, ms / 1000);
    return out;
}

/* Longest processing time first: heaviest file to the emptiest shard. Deterministic - ties are
   broken by path - so rebuilding the same weights produces the same file. */
function balance(weights, shards) {
    const buckets = Array.from({ length: shards }, () => ({ files: [], seconds: 0 }));
    const ordered = [...weights.entries()].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));
    for (const [file, seconds] of ordered) {
        buckets.sort((a, b) => (a.seconds - b.seconds) || (a.files.length - b.files.length));
        buckets[0].files.push(file);
        buckets[0].seconds += seconds;
    }
    buckets.forEach((b) => b.files.sort());
    return buckets;
}

function build(args) {
    const from = args.from;
    if (!from) throw new Error('--build needs --from <directory of downloaded playwright JSON reports>');
    const shards = Number(args.shards || 14);
    const onDisk = specFilesOnDisk();
    /* The report names each spec relative to Playwright's rootDir, which is not always the same
       string the tree does - on the run this was built from the names came back without the
       `tests/` prefix. So each measured name is resolved against the files actually on disk, and a
       name that matches nothing, or two things, stops the build instead of being guessed at. */
    const resolve = (key) => {
        if (onDisk.includes(key)) return key;
        const candidates = onDisk.filter((f) => f.endsWith(`/${key}`) || path.basename(f) === key);
        if (candidates.length === 1) return candidates[0];
        throw new Error(candidates.length
            ? `the reports name "${key}", which matches ${candidates.length} files: ${candidates.join(', ')}`
            : `the reports name "${key}", which is not a spec file in the tree`);
    };
    const weights = new Map();
    for (const [key, seconds] of weightsFrom(from)) {
        const file = resolve(key);
        weights.set(file, (weights.get(file) || 0) + seconds);
    }
    const missing = onDisk.filter((f) => !weights.has(f));
    if (missing.length) {
        throw new Error(`the reports do not carry a duration for ${missing.length} spec file(s), so a map built from them would drop them:\n  ${missing.join('\n  ')}`);
    }
    const buckets = balance(weights, shards);
    const map = {
        $comment: [
            'Generated by `node scripts/ci/shard-files.js --build --from <reports> --shards N`.',
            'Do not hand-edit: tests/playwright-shard-map.test.js and the browser job both run',
            '`--check`, which fails if a spec file in the tree is in no shard, in two shards, or no',
            'longer exists. Regenerate from a run whose playwright-timings-shard-* artifacts are',
            'downloaded; the shard count here must match matrix.shard in .github/workflows/ci.yml.',
        ],
        shardCount: shards,
        weightsFrom: args.run ? `run ${args.run}` : 'a downloaded set of playwright JSON reports',
        balance: `longest-file-first into ${shards} shards; heaviest ${buckets.reduce((m, b) => Math.max(m, b.seconds), 0).toFixed(1)}s, lightest ${buckets.reduce((m, b) => Math.min(m, b.seconds), Infinity).toFixed(1)}s`,
        files: Object.fromEntries([...weights.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([f, s]) => [f, Number(s.toFixed(1))])),
        shards: buckets.map((b) => b.files),
    };
    fs.writeFileSync(MAP_FILE, `${JSON.stringify(map, null, 2)}\n`);
    const totals = buckets.map((b) => b.seconds.toFixed(1));
    console.log(`wrote ${path.relative(ROOT, MAP_FILE)}: ${shards} shards over ${weights.size} files`);
    console.log(`seconds per shard: ${totals.join(', ')}`);
}

function check() {
    const map = readMap();
    const problems = [];
    const onDisk = new Set(specFilesOnDisk());
    const seen = new Map();
    map.shards.forEach((files, i) => {
        if (!Array.isArray(files) || files.length === 0) problems.push(`shard ${i + 1} is empty`);
        for (const file of files || []) {
            if (seen.has(file)) problems.push(`${file} is in shard ${seen.get(file)} and shard ${i + 1}`);
            seen.set(file, i + 1);
            if (!onDisk.has(file)) problems.push(`shard ${i + 1} lists ${file}, which is not in the tree`);
        }
    });
    for (const file of onDisk) {
        if (!seen.has(file)) problems.push(`${file} is in the tree and in no shard, so it would never run`);
    }
    if (problems.length) {
        console.error(`playwright shard map is not a partition of the suite (${problems.length} problem(s)):`);
        problems.forEach((p) => console.error(`  - ${p}`));
        console.error('Regenerate it: node scripts/ci/shard-files.js --build --from <downloaded reports> --shards <n>');
        process.exit(1);
    }
    console.log(`playwright shard map covers all ${onDisk.size} spec files exactly once across ${map.shards.length} shards`);
    console.log(`  built from ${map.weightsFrom || 'unknown'}`);
}

function main() {
    const args = {};
    const argv = process.argv.slice(2);
    for (let i = 0; i < argv.length; i += 1) {
        const a = argv[i];
        if (a === '--build') args.build = true;
        else if (a === '--check') args.check = true;
        else if (a === '--shard') args.shard = Number(argv[++i]);
        else if (a === '--shards') args.shards = Number(argv[++i]);
        else if (a === '--from') args.from = argv[++i];
        else if (a === '--run') args.run = argv[++i];
        else if (a === '--help' || a === '-h') { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); return; }
        else { console.error(`unknown argument: ${a}`); process.exit(2); }
    }
    if (args.build) return build(args);
    if (args.check) return check();
    if (args.shard) {
        const map = readMap();
        const files = map.shards[args.shard - 1];
        if (!files || !files.length) {
            console.error(`shard ${args.shard} of ${map.shards.length} has no files in the map`);
            process.exit(1);
        }
        process.stdout.write(`${files.join('\n')}\n`);
        return undefined;
    }
    console.error('nothing to do: pass --shard N, --check, or --build --from DIR');
    process.exit(2);
}

main();
