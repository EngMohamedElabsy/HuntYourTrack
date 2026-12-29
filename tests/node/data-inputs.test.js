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

const ROOT = require('../paths').ROOT;
const SEED = path.join(ROOT, 'backend', 'seed', 'seed.js');
const inputs = require('../../backend/lib/data-inputs');
const exporter = require('../../scripts/export/frontend-data');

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
    assert.equal(inputs.DATA_FILES.length, 8, 'the eight shipped files the seed reads');
    assert.equal(inputs.REGISTRY_FILES.length, 7, 'the seven registry documents: the catalogue, the jobs document, the provider directory and the opportunities document among them');
    assert.equal(ready.files, 15);
    assert.equal(ready.dataDir, t.dataDir);
});

test('a drifted document names the rows that are on one side only', () => {
    // The registry copy and the shipped file are two halves of one refresh. When only one half
    // lands, the failure has to name the postings, not just the key: "keys: meta, jobs" cost a
    // second session the first time it was read.
    const want = JSON.stringify({ meta: { total: 2 }, jobs: [{ apply_url: 'a' }, { apply_url: 'b' }] });
    const have = JSON.stringify({ meta: { total: 3 }, jobs: [{ apply_url: 'a' }, { apply_url: 'b' }, { apply_url: 'c' }] });
    const text = exporter.explain(want, have);
    assert.match(text, /jobs: database 2, file 3/);
    assert.match(text, /1 only in the file \(c\)/);
});

test('a row that differs only in key order says so instead of naming no fields', () => {
    // CI printed "DRIFT courses-catalog.json: row 8:" and then nothing at all: every field on the
    // row compared equal and the row still serialised differently, because the keys were in a
    // different order. A row index with no fields after it is a message that costs a session.
    const want = JSON.stringify([{ id: 'a', title: 'A', url: 'u' }]);
    const have = JSON.stringify([{ id: 'a', url: 'u', title: 'A' }]);
    const text = exporter.explain(want, have);
    assert.match(text, /row 0: the same fields in a different order/);
    assert.match(text, /database has "title" at position 1, the file has "url"/);
});

test('a document whose keys are only reordered says so instead of an empty key list', () => {
    const want = JSON.stringify({ alpha: 1, beta: 2 });
    const have = JSON.stringify({ beta: 2, alpha: 1 });
    const text = exporter.explain(want, have);
    assert.match(text, /keys: /);
    assert.match(text, /the same keys in a different order/);
});

test('the jobs document is a registry input, read by the postings and by the board verdicts', () => {
    // frontend/data/jobs-live.json is what the export writes out of the jobs table. If the seed
    // read that file, data:check would compare the database with the file it had just been built
    // from, and a registry copy that fell behind the shipped file would never fail anything. Both
    // readers go through the registry path so a verdict cannot describe a document the rows were
    // not read out of.
    assert.ok(inputs.REGISTRY_FILES.includes('jobs-live.json'), 'the jobs document must be a registry input');
    assert.ok(!inputs.DATA_FILES.includes('jobs-live.json'), 'the shipped jobs file is an output, not an input');
    for (const file of ['backend/seed/seed.js', 'backend/seed/connectors.js']) {
        const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
        assert.match(
            source,
            /(readRegistry|registryPath)\(\s*'jobs-live\.json'\s*\)/,
            `${file} must read the jobs document through the registry path`
        );
        assert.doesNotMatch(source, /readData\(\s*'jobs-live\.json'\s*\)/, `${file} must not read the shipped jobs file`);
        assert.doesNotMatch(source, /dataDir[^\n]*jobs-live\.json/, `${file} must not build the jobs path from the shipped data directory`);
    }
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

test('the description floor is the count the shipped shards actually hold', () => {
    let entries = 0;
    for (const body of shippedShards().values()) entries += Object.keys(JSON.parse(body)).length;
    assert.equal(entries, exporter.DESCRIPTIONS_FLOOR.entries);
});

test('a shard that is a map of course id to description is counted by its keys, not as NaN', () => {
    const built = new Map();
    for (const entry of exporter.FLOORS) built.set(entry.name, shipped(entry.name));
    const thin = new Map();
    for (let i = 0; i < exporter.DESCRIPTIONS_FLOOR.shards; i += 1) {
        thin.set(`shard-${i}.json`, JSON.stringify({ [`course-${i}`]: 'a description' }));
    }
    built.set('descriptions', thin);
    const failures = exporter.floorFailures(built);
    assert.ok(
        failures.some((line) => /descriptions: 256 entry\(ies\) across the shards, below the floor/.test(line)),
        failures.join('\n')
    );
});

test('a shard that will not parse fails the description floor instead of counting zero', () => {
    const built = new Map();
    for (const entry of exporter.FLOORS) built.set(entry.name, shipped(entry.name));
    const broken = new Map();
    for (let i = 0; i < exporter.DESCRIPTIONS_FLOOR.shards; i += 1) broken.set(`shard-${i}.json`, '{"a":"b"}');
    broken.set('shard-0.json', 'not json at all');
    built.set('descriptions', broken);
    const failures = exporter.floorFailures(built);
    assert.ok(
        failures.some((line) => /descriptions: NaN entry\(ies\) across the shards/.test(line)),
        failures.join('\n')
    );
});

test('the export covers every file it writes with a floor', () => {
    const covered = new Set(exporter.FLOORS.map((entry) => entry.name));
    const names = exporter.EXPORTED_FILES;
    assert.ok(Array.isArray(names) && names.length >= 12, 'the export names the files it writes');
    for (const name of names) assert.ok(covered.has(name), `${name} has no floor`);
});

/*
 * The provider directory has one input and one direction.
 *
 * database/registry/providers.json used to be maintained by hand and copied forward by
 * scripts/sync-registry-data.js, so the two copies could disagree: the registry held 5,300 rows
 * while the shipped directory held 5,304, and the copy step moved the older one over the newer.
 * The export then wrote both from one text, which made the round trip a circle: the seed read the
 * shipped copy, the export wrote it back, and data:check compared the database with the file it had
 * just been built from, so a hand edit passed every gate.
 *
 * The direction is one way now. The registry copy is the input the seed reads and nobody generates;
 * frontend/data/providers.json is the export's projection of the database seeded from it. These two
 * cases keep it that way: the export must not write the input, and the seed must read it.
 */
test('the export does not write the provider directory, which is the seed input', () => {
    const mirrors = (exporter.MIRRORS || {})['providers.json'];
    assert.strictEqual(mirrors, undefined, 'providers.json is the seed input; writing it from the export closes the loop again');
    const inputs = require('../../backend/lib/data-inputs');
    assert.ok(inputs.REGISTRY_FILES.includes('providers.json'), 'the seed must read database/registry/providers.json');
    assert.ok(!inputs.DATA_FILES.includes('providers.json'), 'the seed must not read the shipped projection');
    assert.ok(inputs.REGISTRY_FILES.includes('opportunities.json'), 'the seed must read database/registry/opportunities.json');
    assert.ok(!inputs.DATA_FILES.includes('opportunities.json'), 'the seed must not read the shipped projection');
});

test('the registry copy and the shipped directory hold the same providers', () => {
    // The input and the projection are not the same text and are not meant to be: the export writes
    // an unknown country as "" and drops the fields it has nothing for, so the two documents differ
    // in shape. What must hold is that every provider the input names reaches the site, with the same
    // slug, and that the export does not invent one the input does not carry.
    const shipped = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'providers.json'), 'utf8'));
    const copy = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'registry', 'providers.json'), 'utf8'));
    const slugs = (rows) => rows.map((row) => String(row.slug || '')).sort();
    assert.strictEqual(
        slugs(shipped).length,
        slugs(copy).length,
        `database/registry/providers.json holds ${copy.length} row(s) and frontend/data/providers.json holds ${shipped.length}; run npm run data:export`
    );
    const shippedSlugs = new Set(slugs(shipped));
    const missing = slugs(copy).filter((slug) => !shippedSlugs.has(slug));
    assert.deepStrictEqual(missing.slice(0, 5), [], 'a provider in the input did not reach the site');
});

/**
 * The lookups the seed resolves a course's provider with: the harvest alias map first, then the
 * provider's name, then its slugified name. A name that was absorbed into another provider resolves
 * to the row that survived it, so the catalogue keeps saying what the source said.
 */
function providerResolver(providers) {
    const { slugify } = require('../../backend/lib/shapes');
    const identity = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'provider-identity.json'), 'utf8'));
    const aliases = new Map(
        Object.entries((identity && identity.variants) || {}).map(([alias, canonical]) => [String(alias).toLowerCase(), String(canonical)])
    );
    const byName = new Map();
    const slugs = new Set();
    for (const p of providers) {
        const name = String(p.name || '');
        if (!name.trim()) continue;
        const slug = String(p.slug || slugify(name)).trim() || slugify(name);
        slugs.add(slug);
        byName.set(name.toLowerCase(), slug);
    }
    return (name) => {
        const raw = String(name || '');
        const canonical = aliases.has(raw.toLowerCase()) ? aliases.get(raw.toLowerCase()) : raw;
        const found = byName.get(canonical.toLowerCase());
        if (found) return found;
        const slugified = slugify(canonical);
        return slugs.has(slugified) ? slugified : null;
    };
}

/*
 * The three numbers that claim to be a provider's course count are one fact.
 *
 * providers.json publishes course_count, provider-courses.json publishes the provider's listing, and
 * the catalogue is the input both come from. They were maintained separately: rows carried a count
 * their own listing contradicted, 29 catalogue rows named a provider whose listing did not hold them,
 * and run-providers rewrote the listing after a harvest while the seed read it. The listing is
 * authoritative: a count that is not its length, or a catalogue row that names a provider and is
 * missing from that provider's listing, fails here.
 */
test('a provider publishes the length of its own listing, and the listing is the catalogue', () => {
    const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    const providers = read('frontend/data/providers.json');
    const listings = read('frontend/data/provider-courses.json');
    const catalogue = read('database/registry/courses-catalog.json');
    const resolve = providerResolver(providers);
    const derived = new Map();
    /* The listing ships with the catalogue, not with the next seed's database: a row the removal
       list names is still in the catalogue until a rebuild takes it out, and its provider still
       holds it in provider-courses.json. Applying the pending removals here compared the shipped
       listing against a database that does not exist yet, so the test read a correct listing as
       stale. */
    for (const c of catalogue) {
        const slug = resolve(c.provider);
        if (!slug) continue;
        if (!derived.has(slug)) derived.set(slug, []);
        derived.get(slug).push(String(c.id).trim());
    }

    const countOffenders = [];
    for (const p of providers) {
        const stored = Number(p.course_count === undefined || p.course_count === null ? 0 : p.course_count);
        const listed = (listings[p.slug] || []).length;
        if (stored !== listed) countOffenders.push(`${p.slug}: course_count ${stored}, listing ${listed}`);
    }
    assert.deepStrictEqual(
        countOffenders.slice(0, 8),
        [],
        `${countOffenders.length} provider(s) publish a course_count their own listing contradicts`
    );

    const missing = [...derived.keys()].filter((slug) => !listings[slug]);
    assert.deepStrictEqual(missing.slice(0, 8), [], `${missing.length} provider(s) the catalogue names have no listing`);
    const stale = Object.keys(listings).filter((slug) => !derived.has(slug));
    assert.deepStrictEqual(stale.slice(0, 8), [], `${stale.length} listing(s) name a provider the catalogue never does`);

    const orderOffenders = [];
    for (const [slug, ids] of derived) {
        const have = listings[slug] || [];
        if (have.length !== ids.length || have.some((id, i) => id !== ids[i])) orderOffenders.push(slug);
    }
    assert.deepStrictEqual(
        orderOffenders.slice(0, 8),
        [],
        `${orderOffenders.length} listing(s) are not the catalogue's rows naming that provider, in catalogue order`
    );
});

/*
 * A catalogue row has to name a provider that exists.
 *
 * The merge that absorbed 27 provider rows into 26 left 141 catalogue rows naming a provider that no
 * longer had a row: their label would stay, their provider and their listing would not, and they would
 * drop off the provider page with nothing failing. The alias map carries those names; this fails if a
 * name in the catalogue resolves to nothing at all.
 */
test('every provider name in the catalogue resolves to a provider row', () => {
    const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    const providers = read('frontend/data/providers.json');
    const catalogue = read('database/registry/courses-catalog.json');
    const corrections = read('database/registry/course-corrections.json');
    const removed = new Set((corrections.removed || []).map((r) => String(r && r.id !== undefined ? r.id : r)));
    const resolve = providerResolver(providers);
    const unresolved = new Map();
    let rows = 0;
    for (const c of catalogue) {
        if (removed.has(String(c.id))) continue;
        rows += 1;
        if (resolve(c.provider)) continue;
        const name = String(c.provider || '');
        unresolved.set(name, (unresolved.get(name) || 0) + 1);
    }
    assert.deepStrictEqual(
        [...unresolved.entries()].slice(0, 8),
        [],
        `${unresolved.size} provider name(s) in the catalogue match no provider row (of ${rows} rows)`
    );
});

/* The jobs floor sits a fifth below the ingest's cap: the cap bounds the file above, the floor below,
   and the gap is the room a run has to lose postings legitimately. Pinned at the cap it would fail a
   bad week of boards going quiet; left at 512 it passed a collapse from 2,500 to 600. */
test('the jobs floor leaves a fifth of the cap as room, and a collapse still fails', () => {
    const { MAX_FILE_ROWS } = require('../../scripts/ingestion/ats-jobs-ingestion');
    const entry = exporter.FLOORS.find((e) => e.name === 'jobs-live.json');
    assert.equal(entry.floor, 2000);
    assert.ok(entry.floor < MAX_FILE_ROWS, 'the floor must not be the cap, or a legitimate drop fails CI');
    assert.equal(entry.floor, MAX_FILE_ROWS * 0.8, 'a fifth below the cap');
    const failuresFor = (rows) => exporter
        .floorFailures(new Map([['jobs-live.json', JSON.stringify({ jobs: Array.from({ length: rows }, (_, i) => ({ i })) })]]), ['jobs-live.json'])
        .filter((line) => line.startsWith('jobs-live.json'));
    assert.deepEqual(failuresFor(MAX_FILE_ROWS), [], 'a full file passes');
    assert.deepEqual(failuresFor(2100), [], 'a bad week, 400 fewer than the cap, passes');
    assert.deepEqual(failuresFor(2000), [], 'the floor itself passes');
    assert.equal(failuresFor(1999).length, 1, 'one row under fails');
    assert.equal(failuresFor(600).length, 1, 'a collapse from 2,500 to 600 fails');
});
