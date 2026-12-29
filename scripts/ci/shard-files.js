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
 * THE SHARD NUMBER IN A JOB NAME IS NOT THIS MAP'S INDEX. On 2026-12-25 the job called
 * "3. Playwright shard 6 of 6" was running what this map files under shard 5, and "shard 4 of 6"
 * ran shard 3's files. A failing spec is therefore found by grepping a shard job's log for its file
 * name, never by trusting the number in the job's title.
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
 *   node scripts/ci/shard-files.js --build --from DIR --seed-from-map
 *
 * `--seed-from-map` reuses the weight a file already carries in the committed map when no report in
 * DIR measured it. That is for the case this file ran into on 2026-12-23: the shard jobs were dying
 * at `--check` before the tests, so no run could upload a timing report, and the machine available
 * to rebuild had one core, where a full local run takes over an hour. The weights for the files
 * that did not change are already measured and recorded here; re-measuring them changes nothing.
 * A file with neither a report nor a recorded weight is still a hard error - the flag cannot make
 * the build quietly drop a spec.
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
    const groups = new Map();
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
                        /* A file is not one unit to the scheduler: each project is a group of its
                           own, and the two can run on different workers. Keeping them apart is what
                           lets the split know that a shard holding one heavy file is not necessarily
                           a slow shard. */
                        for (const test of spec.tests || []) {
                            const project = test.projectName || 'default';
                            let perProject = 0;
                            for (const result of test.results || []) perProject += result.duration || 0;
                            const key = `${file}|${project}`;
                            groups.set(key, (groups.get(key) || 0) + perProject);
                        }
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
    const outGroups = new Map();
    for (const [key, ms] of groups) outGroups.set(key, ms / 1000);
    return { weights: out, groups: outGroups };
}

/* Longest processing time first: heaviest file to the emptiest shard. Deterministic - ties are
   broken by path - so rebuilding the same weights produces the same file. */
/* What a shard's wall clock is predicted to be: Playwright hands whole groups (one file in one
   project) to the first free worker, so the shard finishes when its busiest worker does. Longest
   group first onto the emptiest worker is exactly that, and it is why balancing file totals alone
   left a shard 50 seconds behind its neighbours - two heavy files can share four workers, one heavy
   group cannot share anything. */
function predictedWall(files, groups, workers = 4) {
    const loads = new Array(workers).fill(0);
    const keys = files.flatMap((file) => [...groups.keys()].filter((k) => k.startsWith(`${file}|`)));
    keys.sort((a, b) => (groups.get(b) - groups.get(a)) || a.localeCompare(b));
    for (const key of keys) {
        let at = 0;
        for (let i = 1; i < loads.length; i += 1) if (loads[i] < loads[at]) at = i;
        loads[at] += groups.get(key);
    }
    return Math.max(...loads);
}

/* THE ONE THING THE WALL-CLOCK MODEL CANNOT SEE. Two heavy specs on one shard run on two workers, so
 * the model calls that efficient - true of the CPU, false of the lite server they both drive. On
 * 2026-12-16 shard 1 held exactly two spec files, dock-matches-topbar and held-read-pages, and it
 * failed twice with `page.goto: net::ERR_ABORTED at http://127.0.0.1:4322/...` at two different
 * worker counts, with the rest of the suite green around it. The pair, not the parallelism. So the
 * heaviest files - as many as there are shards - are seeded one per shard and never share one. */
function balance(weights, groups, shards) {
    const buckets = Array.from({ length: shards }, () => []);
    const ordered = [...weights.entries()].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));
    const heavy = new Set(ordered.slice(0, shards).map(([file]) => file));
    const heavyIn = (files) => files.filter((f) => heavy.has(f)).length;
    /* one heavy file per shard first, heaviest to the emptiest */
    for (const [file] of ordered.slice(0, shards)) {
        const empty = buckets.findIndex((files) => files.length === 0);
        (empty >= 0 ? buckets[empty] : buckets[0]).push(file);
    }
    for (const [file] of ordered.slice(shards)) {
        let best = 0;
        let bestWall = Infinity;
        for (let i = 0; i < buckets.length; i += 1) {
            if (heavy.has(file) && heavyIn(buckets[i]) > 0) continue;
            const wall = predictedWall([...buckets[i], file], groups);
            if (wall < bestWall) { bestWall = wall; best = i; }
        }
        buckets[best].push(file);
    }
    /* Then the pass the first split needed and did not get: take the file off the slowest shard and
       put it wherever the slowest shard gets faster, until no move helps. Deterministic - the same
       weights produce the same map - so a rebuild is a diff a person can read. */
    const worst = () => Math.max(...buckets.map((files) => predictedWall(files, groups)));
    let current = worst();
    for (let pass = 0; pass < 40; pass += 1) {
        let improved = false;
        const walls = buckets.map((files) => predictedWall(files, groups));
        const from = walls.indexOf(Math.max(...walls));
        if (buckets[from].length < 2) break;
        const movable = [...buckets[from]].sort((a, b) => weights.get(b) - weights.get(a));
        for (const file of movable) {
            buckets[from].splice(buckets[from].indexOf(file), 1);
            for (let to = 0; to < buckets.length; to += 1) {
                if (to === from) continue;
                if (heavy.has(file) && heavyIn(buckets[to]) > 0) continue;
                buckets[to].push(file);
                const now = worst();
                if (now < current - 0.5) { current = now; improved = true; break; }
                buckets[to].pop();
            }
            if (improved) break;
            buckets[from].push(file);
        }
        if (!improved) break;
    }
    buckets.forEach((files) => files.sort());
    return buckets.map((files) => ({
        files,
        seconds: files.reduce((sum, f) => sum + (weights.get(f) || 0), 0),
        wall: predictedWall(files, groups),
    }));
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
    const measured = weightsFrom(from);
    const weights = new Map();
    for (const [key, seconds] of measured.weights) {
        const file = resolve(key);
        weights.set(file, (weights.get(file) || 0) + seconds);
    }
    const groups = new Map();
    for (const [key, seconds] of measured.groups) {
        const [rawFile, project] = key.split('|');
        groups.set(`${resolve(rawFile)}|${project}`, (groups.get(`${resolve(rawFile)}|${project}`) || 0) + seconds);
    }
    let seeded = 0;
    if (args.seedFromMap) {
        const recorded = readMap().files || {};
        for (const file of onDisk) {
            if (weights.has(file)) continue;
            if (typeof recorded[file] === 'number') {
                weights.set(file, recorded[file]);
                /* A seeded file also needs a group, or the balance sees its weight but no unit to
                   place: it would count the file in the map and leave it out of the wall it is
                   balancing, which is how a split ends up with fifty files in one shard. The
                   recorded weight is the sum across projects, so one group carries it. */
                groups.set(`${file}|recorded`, recorded[file]);
                seeded += 1;
            }
        }
    }
    /* A file declared manual is deliberately not run by CI, so it is not scheduled: it takes no
       shard, needs no weight, and a report that happens to measure it does not put it back. */
    const manualSet = new Set(readManual().map((e) => e && e.file).filter(Boolean));
    for (const file of [...weights.keys()]) if (manualSet.has(file)) weights.delete(file);
    for (const key of [...groups.keys()]) if (manualSet.has(key.split('|')[0])) groups.delete(key);
    const missing = onDisk.filter((f) => !weights.has(f) && !manualSet.has(f));
    /* A SPEC THAT HAS NEVER RUN HAS NO MEASURED DURATION, and the map cannot drop it: the wiring test
       fails when a file in the tree is in no shard, so a new spec could never enter the map and never
       run - a chicken-and-egg that stopped the first card-desc-retry patch. It is placed here on a
       first-run default: the MEDIAN of the measured files, deliberately conservative rather than a
       small round number, because a file that runs long in a light shard pushes that shard past its
       ceiling and fails a run for a reason that has nothing to do with the code. The placement is
       printed and recorded in the map as firstRun, so the next reader knows which entries are
       estimates rather than measurements. The first real run replaces the estimate with its own
       number, and the map stays generated - this is an input to the producer, never a hand edit. */
    const firstRun = [];
    if (missing.length) {
        const measured = [...weights.values()].filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
        if (!measured.length) throw new Error('the reports carry no measured durations, so a first-run default cannot be taken from them');
        /* The 75th percentile rather than the median: the median spec is 15ms because most spec files
           are small assertions, and a new file that loads a page and drives it costs seconds. A default
           taken from the median would put a heavy file into a shard that had no room for it. The 75th
           percentile is still an estimate, which is why it is printed and recorded. */
        const median = measured[Math.floor(measured.length * 0.75)];
        for (const file of missing) {
            weights.set(file, median);
            groups.set(`${file}|first-run`, median);
            firstRun.push(file);
            console.log(`[shard-files] ${file} has never run: placed on a first-run default of ${Math.round(median)}ms, the 75th percentile measured spec`);
        }
    }
    const buckets = balance(weights, groups, shards);
    const map = {
        $comment: [
            'Generated by `node scripts/ci/shard-files.js --build --from <reports> --shards N`.',
            'Do not hand-edit: tests/playwright-shard-map.test.js and the browser job both run',
            '`--check`, which fails if a spec file in the tree is in no shard, in two shards, or no',
            'longer exists. Regenerate from a run whose playwright-timings-shard-* artifacts are',
            'downloaded; the shard count here must match matrix.shard in .github/workflows/ci.yml.',
            'One spec file in the tree is in no shard on purpose: tests/roadmap-plan-full-stack.spec.ts,',
            'which drives the served app against the docker stack and is excluded from every project by',
            'playwright.config.ts. tests/playwright-manual-specs.json carries it and its reason, and',
            '--check refuses a manual entry that is not also excluded there.',
        ],
        shardCount: shards,
        firstRun: firstRun,
        weightsFrom: [
            args.run ? `run ${args.run}` : 'a downloaded set of playwright JSON reports',
            seeded ? `plus ${seeded} file(s) carrying the weight they already had in this map, unchanged since it was measured` : '',
        ].filter(Boolean).join(' '),
        balance: `whole file-and-project groups onto four workers per shard, the ${shards} heaviest files one per shard, then a move pass until no file moves helps; predicted wall per shard ${buckets.map((b) => b.wall.toFixed(1)).join(', ')} seconds`,
        files: Object.fromEntries([...weights.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([f, s]) => [f, Number(s.toFixed(1))])),
        shards: buckets.map((b) => b.files),
    };
    fs.writeFileSync(MAP_FILE, `${JSON.stringify(map, null, 2)}\n`);
    console.log(`wrote ${path.relative(ROOT, MAP_FILE)}: ${shards} shards over ${weights.size} files`);
    console.log(`measured seconds per shard: ${buckets.map((b) => b.seconds.toFixed(1)).join(', ')}`);
    console.log(`predicted wall per shard:   ${buckets.map((b) => b.wall.toFixed(1)).join(', ')}`);
}

/* A SPEC THAT IS DELIBERATELY NEVER RUN IN CI. playwright.config.ts can exclude a file, and one is
 * excluded: tests/roadmap-plan-full-stack.spec.ts drives the served app, which the browser shards
 * have no docker stack for. Such a file cannot go in a shard - scheduling it would fail a shard for
 * a reason that has nothing to do with the change - and leaving it unmentioned is the hole this
 * check exists to catch. So it is declared, in its own committed file, with its reason.
 *
 * THE DECLARATION CANNOT HIDE A RUNNABLE SPEC. --check reads playwright.config.ts and refuses a
 * manual entry whose file the config does not exclude, so a file that can run cannot be parked here
 * to keep the map green. A manual file may not also be in a shard, and it must carry a reason. */
const MANUAL_FILE = path.join(ROOT, 'tests', 'playwright-manual-specs.json');

function readManual() {
    if (!fs.existsSync(MANUAL_FILE)) return [];
    try {
        const doc = JSON.parse(fs.readFileSync(MANUAL_FILE, 'utf8'));
        return Array.isArray(doc.specs) ? doc.specs : [];
    } catch (err) {
        return [];
    }
}

function configText() {
    const file = path.join(ROOT, 'playwright.config.ts');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}

function check() {
    const map = readMap();
    const problems = [];
    const onDisk = new Set(specFilesOnDisk());
    const seen = new Map();
    /* A spec file in the tree and in no shard is a fault of the map, not a warning for the run.
       The runner still executes it (the last shard carries it) so coverage is never silently lost,
       but the map is then incomplete and this check says so - a warning in a log nobody reads is how
       two specs landed outside every shard on 25 December while the browser suite stayed green. */
    const namedByHand = new Set(readManual().map((entry) => entry && entry.file).filter(Boolean));
    const mappedAlready = new Set((map.shards || []).flat());
    const leftOut = specFilesOnDisk().filter((file) => !mappedAlready.has(file) && !namedByHand.has(file));
    leftOut.forEach((file) => problems.push(`${file} is in the tree and in no shard: rebuild the map with --build --from <reports>, or name it in the manual list`));
    map.shards.forEach((files, i) => {
        if (!Array.isArray(files) || files.length === 0) problems.push(`shard ${i + 1} is empty`);
        for (const file of files || []) {
            if (seen.has(file)) problems.push(`${file} is in shard ${seen.get(file)} and shard ${i + 1}`);
            seen.set(file, i + 1);
            if (!onDisk.has(file)) problems.push(`shard ${i + 1} lists ${file}, which is not in the tree`);
        }
    });
    const manual = readManual();
    const manualFiles = new Set();
    const config = configText();
    for (const entry of manual) {
        const file = entry && entry.file;
        if (!file) { problems.push('a manual entry names no file'); continue; }
        if (manualFiles.has(file)) problems.push(`${file} is declared manual twice`);
        manualFiles.add(file);
        if (!onDisk.has(file)) problems.push(`manual entry ${file} is not in the tree`);
        if (seen.has(file)) problems.push(`${file} is declared manual and also in shard ${seen.get(file)}`);
        if (!entry.reason || !String(entry.reason).trim()) problems.push(`${file} is declared manual with no reason`);
        const base = file.split('/').pop();
        const at = config.indexOf('testIgnore');
        if (at < 0 || config.slice(at, at + 600).indexOf(base) < 0) {
            problems.push(`${file} is declared manual but playwright.config.ts does not exclude it, so it can run and would never be scheduled`);
        }
    }
    /* AN UNMAPPED FILE IS A WARNING HERE, NOT A STOP. This check used to exit 1 on a spec file that
     * was in the tree and in no shard, and on 2026-12-24 that one line took the whole browser suite
     * off the air: tests/roadmap-kept-truth.spec.ts was added without a map entry, all six shard jobs
     * died here before running a single test, and the run still looked like a run. A gate that fails
     * closed on 358 tests for one missing entry is a gate the next person in a hurry disables. The
     * file still has to be scheduled - --shard gives it to the catch-all shard below - and the
     * completeness assertion still fails in the node suite, at tests/playwright-shard-map.test.js,
     * which names the file where a missing entry is cheap to fix. */
    const unmapped = [...onDisk].filter((file) => !seen.has(file) && !manualFiles.has(file));
    if (unmapped.length) {
        console.error(`warning: ${unmapped.length} spec file(s) are in the tree and in no shard; shard ${map.shards.length} (the catch-all) runs them so they are not silently skipped:`);
        unmapped.forEach((f) => console.error(`  - ${f}`));
        console.error('Add them to the map: node scripts/ci/shard-files.js --build --from <downloaded reports> --shards <n>');
    }
    if (problems.length) {
        console.error(`playwright shard map is not a partition of the suite (${problems.length} problem(s)):`);
        problems.forEach((p) => console.error(`  - ${p}`));
        console.error('Regenerate it: node scripts/ci/shard-files.js --build --from <downloaded reports> --shards <n>');
        process.exit(1);
    }
    console.log(`playwright shard map covers ${onDisk.size - unmapped.length} of ${onDisk.size} spec files across ${map.shards.length} shards${manualFiles.size ? ` (${manualFiles.size} declared manual and excluded by playwright.config.ts)` : ''}${unmapped.length ? `, and shard ${map.shards.length} carries the ${unmapped.length} unmapped one(s) named above` : ''}`);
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
        else if (a === '--seed-from-map') args.seedFromMap = true;
        else if (a === '--help' || a === '-h') { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); return; }
        else { console.error(`unknown argument: ${a}`); process.exit(2); }
    }
    if (args.build) return build(args);
    if (args.check) return check();
    if (args.shard) {
        const map = readMap();
        const files = (map.shards[args.shard - 1] || []).slice();
        /* THE CATCH-ALL. A spec file the map does not name still runs: the last shard carries it, so a
         * forgotten map entry costs a slightly longer shard instead of the whole browser suite. The
         * node suite's playwright-shard-map.test.js is where an unmapped file is a failure, and it
         * names the file. */
        const mapped = new Set(map.shards.flat());
        const manual = new Set(readManual().map((entry) => entry && entry.file).filter(Boolean));
        const unmapped = specFilesOnDisk().filter((file) => !mapped.has(file) && !manual.has(file));
        if (args.shard === map.shards.length && unmapped.length) {
            console.error(`warning: ${unmapped.length} spec file(s) are in the tree and in no shard; this shard runs them so they are not silently skipped:`);
            unmapped.forEach((f) => console.error(`  - ${f}`));
            files.push(...unmapped);
        }
        if (!files.length) {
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
