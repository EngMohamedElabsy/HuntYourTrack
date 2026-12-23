/* The Playwright suite is split across shards by a committed map, and this is what keeps it honest.
 *
 * The browser job no longer says `--shard=3/14`: it runs the spec files tests/playwright-shard-map.json
 * gives shard 3, because `--shard` divides the suite by counting tests and the tests do not cost the
 * same. On 2026-12-16 the count-based split produced shards between 125 and 216 seconds for identical
 * work, and the gate is as slow as its slowest shard.
 *
 * A map has one failure mode that a run cannot show: a spec file that is in no shard simply never
 * runs, the shards that do run are green, and the coverage is gone without a red anywhere. So this
 * test reads the same file the workflow reads and fails on:
 *   - a spec file in the tree that the map does not list;
 *   - a file listed in two shards, or listed twice in one;
 *   - a file listed in the map that is not in the tree (a rename that left the map pointing at
 *     nothing);
 *   - an empty shard, which reports as a shard that ran and passed nothing;
 *   - a shard count that disagrees with matrix.shard in the workflow, which would silently drop the
 *     shards above the matrix or leave shards with no files;
 *   - the workflow not reading the map at all, which would leave this file a claim about a run that
 *     ignores it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const MAP = path.join(ROOT, 'tests', 'playwright-shard-map.json');
const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'ci.yml');

function specFilesOnDisk(dir = path.join(ROOT, 'tests'), found = []) {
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

const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));

/* Spec files that exist in the tree and are deliberately never run by CI - playwright.config.ts
 * excludes them. They are declared in their own file with a reason, because the alternative is a
 * hole: a file in no shard and no declaration is the silent loss this whole test exists to stop. */
const MANUAL = path.join(ROOT, 'tests', 'playwright-manual-specs.json');
const manual = fs.existsSync(MANUAL) ? (JSON.parse(fs.readFileSync(MANUAL, 'utf8')).specs || []) : [];
const manualFiles = new Set(manual.map((entry) => entry.file));

test('every Playwright spec file runs in exactly one shard', () => {
    const onDisk = specFilesOnDisk();
    assert.ok(onDisk.length > 50, `only ${onDisk.length} spec files found; the scan is looking in the wrong place`);

    const seen = new Map();
    map.shards.forEach((files, index) => {
        for (const file of files) {
            assert.ok(!seen.has(file), `${file} is in shard ${seen.get(file)} and again in shard ${index + 1}`);
            seen.set(file, index + 1);
        }
    });

    const neverRun = onDisk.filter((file) => !seen.has(file) && !manualFiles.has(file));
    assert.deepStrictEqual(neverRun, [], `these spec files are in the tree and in no shard, so no run would execute them:\n  ${neverRun.join('\n  ')}`);

    const gone = [...seen.keys()].filter((file) => !onDisk.includes(file));
    assert.deepStrictEqual(gone, [], `the map lists files that no longer exist:\n  ${gone.join('\n  ')}`);

    assert.strictEqual(seen.size, onDisk.length - manualFiles.size,
        'the map and the tree disagree about how many spec files there are to schedule');
});

test('no shard is empty, and the count is the one the workflow runs', () => {
    map.shards.forEach((files, index) => {
        assert.ok(Array.isArray(files) && files.length > 0, `shard ${index + 1} has no files: it would report green having run nothing`);
    });
    assert.strictEqual(map.shardCount, map.shards.length, 'shardCount disagrees with the number of shard lists');

    const workflow = fs.readFileSync(WORKFLOW, 'utf8');
    const matrix = workflow.match(/shard:\s*\[([0-9,\s]+)\]/);
    assert.ok(matrix, 'the workflow has no matrix.shard list to compare against');
    const count = matrix[1].split(',').filter((n) => n.trim()).length;
    assert.strictEqual(count, map.shards.length,
        `the workflow runs ${count} shards and the map has ${map.shards.length}: a shard above the matrix would never run, and one below it would run an empty list`);
    assert.match(workflow, /scripts\/ci\/shard-files\.js --shard/, 'the browser job does not read the shard map, so the map is a claim about a run that ignores it');
    assert.match(workflow, /scripts\/ci\/shard-files\.js --check/, 'the browser job does not check the map covers the suite');
});

test('the map is built from measured durations, not from a guess', () => {
    const weights = map.files || {};
    const named = Object.keys(weights);
    const scheduled = specFilesOnDisk().filter((file) => !manualFiles.has(file));
    assert.ok(named.length >= scheduled.length, 'the map carries no per-file weights');
    assert.ok(weights[named[0]] > 0, 'the recorded weights are all zero, so the split was not balancing anything');
    assert.match(String(map.weightsFrom || ''), /run \d+|reports/,
        'the map does not say which run its durations came from, so the next person cannot check or rebuild it');
});

test('a spec that never runs is declared, excluded by the config, and given a reason', () => {
    const onDisk = specFilesOnDisk();
    const config = fs.readFileSync(path.join(ROOT, 'playwright.config.ts'), 'utf8');
    const ignored = config.slice(config.indexOf('testIgnore'), config.indexOf('testIgnore') + 600);
    const inShard = new Map();
    map.shards.forEach((files, index) => files.forEach((file) => inShard.set(file, index + 1)));

    for (const entry of manual) {
        assert.ok(entry && entry.file, 'a manual entry names no file');
        assert.ok(onDisk.includes(entry.file), `${entry.file} is declared manual and is not in the tree`);
        assert.ok(String(entry.reason || '').trim(), `${entry.file} is declared manual with no reason`);
        assert.ok(!inShard.has(entry.file), `${entry.file} is declared manual and also sits in shard ${inShard.get(entry.file)}`);
        /* THE DECLARATION CANNOT HIDE A RUNNABLE SPEC: if the config does not exclude it, it can run,
           and parking it here would keep the map green while it never runs - the exact hole. */
        assert.ok(ignored.includes(path.basename(entry.file)),
            `${entry.file} is declared manual but playwright.config.ts does not exclude it, so it can run and would never be scheduled`);
    }
});
