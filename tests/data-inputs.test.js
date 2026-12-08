'use strict';
/*
 * A file the seed needs is an input, not a default.
 *
 * Each case here removes one file from a tree the seed is pointed at, runs the seed, and asserts
 * it stops, names the path and exits non-zero. A missing input once produced a seed that printed
 * success and wrote different rows: the corrections document came back empty, two removed rows
 * returned to the catalogue, and five corrections were dropped without a word. The floor cases
 * cover the other half of the same failure: a comparison that passes because both sides are empty.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SEED = path.join(ROOT, 'backend', 'seed', 'seed.js');
const inputs = require('../backend/lib/data-inputs');
const exporter = require('../scripts/export/frontend-data');

/** a data and registry tree made of symlinks into this checkout, so copying costs nothing */
function tree() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-inputs-'));
    const dataDir = path.join(dir, 'data');
    const registryDir = path.join(dir, 'registry');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(registryDir, { recursive: true });
    for (const name of inputs.DATA_FILES) {
        fs.symlinkSync(path.join(ROOT, 'frontend', 'data', name), path.join(dataDir, name));
    }
    for (const name of inputs.REGISTRY_FILES) {
        fs.symlinkSync(path.join(ROOT, 'database', 'registry', name), path.join(registryDir, name));
    }
    return { dir, dataDir, registryDir };
}

function run(args, dataDir, registryDir, extraEnv) {
    return spawnSync(process.execPath, args, {
        cwd: ROOT,
        encoding: 'utf-8',
        timeout: 120000,
        env: {
            ...process.env,
            DATA_DIR: dataDir,
            REGISTRY_DIR: registryDir,
            ...(extraEnv || {}),
        },
    });
}

test('the preflight covers every file the seed reads and passes on this checkout', () => {
    const t = tree();
    const out = run(['-e', "process.stdout.write(JSON.stringify(require('./backend/lib/data-inputs').preflight()))"], t.dataDir, t.registryDir);
    assert.equal(out.status, 0, out.stderr);
    const ready = JSON.parse(out.stdout);
    assert.equal(inputs.DATA_FILES.length, 11, 'the eleven shipped files the seed reads');
    assert.equal(inputs.REGISTRY_FILES.length, 3, 'the three registry documents');
    assert.equal(ready.files, 14);
    assert.equal(ready.dataDir, t.dataDir);
});

for (const name of inputs.DATA_FILES) {
    test(`a missing ${name} stops the seed and names the path`, () => {
        const t = tree();
        fs.unlinkSync(path.join(t.dataDir, name));
        const out = run([SEED], t.dataDir, t.registryDir);
        assert.notEqual(out.status, 0, 'the seed must not report success without this file');
        assert.match(out.stderr, /not there/);
        assert.ok(out.stderr.includes(path.join(t.dataDir, name)), `stderr should name ${name}:\n${out.stderr}`);
    });
}

for (const name of inputs.REGISTRY_FILES) {
    test(`a missing registry ${name} stops the seed and names the path`, () => {
        const t = tree();
        fs.unlinkSync(path.join(t.registryDir, name));
        const out = run([SEED], t.dataDir, t.registryDir);
        assert.notEqual(out.status, 0, 'the seed must not report success without this file');
        assert.match(out.stderr, /not there/);
        assert.ok(out.stderr.includes(path.join(t.registryDir, name)), `stderr should name ${name}:\n${out.stderr}`);
    });
}

test('a corrupt file stops the seed and says it is not valid JSON, not that it is empty', () => {
    const t = tree();
    const file = path.join(t.registryDir, 'skill-list.json');
    fs.unlinkSync(file);
    fs.writeFileSync(file, '{ "skills": {');
    const out = run([SEED], t.dataDir, t.registryDir);
    assert.notEqual(out.status, 0);
    assert.match(out.stderr, /not valid JSON/);
    assert.ok(out.stderr.includes(file), `stderr should name ${file}:\n${out.stderr}`);
});

test('a complete tree gets past the preflight and fails on the database instead', () => {
    const t = tree();
    // no database answers on port 1, so the run has to reach the connection and stop there
    const out = run([SEED], t.dataDir, t.registryDir, {
        MYSQL_HOST: '127.0.0.1',
        MYSQL_PORT: '1',
        MONGODB_URI: 'mongodb://127.0.0.1:1/none',
        MONGO_URI: 'mongodb://127.0.0.1:1/none',
        DATABASE_MODE: 'full',
    });
    assert.notEqual(out.status, 0, 'there is no database in this test');
    assert.doesNotMatch(out.stderr, /is not there/, 'the inputs were all present');
    assert.doesNotMatch(out.stderr, /not valid JSON/, 'the inputs all parsed');
});

function shipped(name) {
    return fs.readFileSync(path.join(ROOT, 'frontend', 'data', name), 'utf8');
}

function shippedShards() {
    const dir = path.join(ROOT, 'frontend', 'data', 'descriptions');
    const shards = new Map();
    for (const file of fs.readdirSync(dir)) {
        if (file.endsWith('.json')) shards.set(file, fs.readFileSync(path.join(dir, file), 'utf8'));
    }
    return shards;
}

test('the shipped files clear every floor the export records', () => {
    const built = new Map();
    for (const entry of exporter.FLOORS) built.set(entry.name, shipped(entry.name));
    built.set('descriptions', shippedShards());
    assert.deepEqual(exporter.floorFailures(built), []);
});

test('an empty database fails every floor instead of matching an empty file', () => {
    const built = new Map();
    for (const entry of exporter.FLOORS) built.set(entry.name, '[]');
    built.set('descriptions', new Map());
    const failures = exporter.floorFailures(built);
    assert.equal(failures.length, exporter.FLOORS.length + 2, failures.join('\n'));
    assert.ok(failures.every((line) => /below the floor/.test(line)), failures.join('\n'));
});

test('an output with no floor recorded is a failure, not a skip', () => {
    const built = new Map();
    for (const entry of exporter.FLOORS) built.set(entry.name, '[]');
    built.set('descriptions', new Map());
    const failures = exporter.floorFailures(built, ['courses-catalog.json', 'a-file-nobody-floored.json']);
    assert.ok(
        failures.some((line) => /^a-file-nobody-floored\.json: no floor recorded/.test(line)),
        failures.join('\n')
    );
});

test('the export covers every file it writes with a floor', () => {
    const covered = new Set(exporter.FLOORS.map((entry) => entry.name));
    const names = exporter.EXPORTED_FILES;
    assert.ok(Array.isArray(names) && names.length >= 12, 'the export names the files it writes');
    for (const name of names) assert.ok(covered.has(name), `${name} has no floor`);
});
