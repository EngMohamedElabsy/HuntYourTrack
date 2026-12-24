'use strict';
/*
 * The nightly's floor, tested on the failure it exists for: a run that fetched less than the site
 * already has, and a baseline that must never move down on its own. The cases build a small tree
 * of symlinks to the real files and replace the one file under test.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'ci', 'data-floor.js');
const REAL_DATA = path.join(ROOT, 'frontend', 'data');
const REAL_FLOOR = path.join(ROOT, 'database', 'registry', 'data-floor.json');

const FILES = ['courses-catalog.json', 'providers.json', 'opportunities.json', 'courses-arabic.json', 'country-courses.json', 'jobs-live.json'];

/** a data tree made of symlinks into this checkout, plus a floor file the test owns */
function tree() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-floor-'));
    const data = path.join(dir, 'data');
    fs.mkdirSync(path.join(data, 'descriptions'), { recursive: true });
    fs.mkdirSync(path.join(data, 'job-descriptions'), { recursive: true });
    for (const name of FILES) fs.symlinkSync(path.join(REAL_DATA, name), path.join(data, name));
    for (const name of fs.readdirSync(path.join(REAL_DATA, 'descriptions'))) {
        if (name.endsWith('.json')) fs.symlinkSync(path.join(REAL_DATA, 'descriptions', name), path.join(data, 'descriptions', name));
    }
    for (const name of fs.readdirSync(path.join(REAL_DATA, 'job-descriptions'))) {
        if (name.endsWith('.json')) fs.symlinkSync(path.join(REAL_DATA, 'job-descriptions', name), path.join(data, 'job-descriptions', name));
    }
    const floor = path.join(dir, 'data-floor.json');
    fs.copyFileSync(REAL_FLOOR, floor);
    return { dir, data, floor };
}

function run(args, dataDir, floorFile) {
    return spawnSync(process.execPath, [SCRIPT, ...args], {
        cwd: ROOT,
        encoding: 'utf-8',
        env: { ...process.env, DATA_DIR: dataDir, DATA_FLOOR_FILE: floorFile },
    });
}

/** the real catalogue cut down to `keep` rows, written where the symlink was */
function truncateCatalogue(data, keep) {
    const rows = JSON.parse(fs.readFileSync(path.join(REAL_DATA, 'courses-catalog.json'), 'utf-8')).slice(0, keep);
    const target = path.join(data, 'courses-catalog.json');
    fs.unlinkSync(target);
    fs.writeFileSync(target, JSON.stringify(rows));
    return rows.length;
}

test('a full tree clears every floor', () => {
    const t = tree();
    const out = run(['--no-loss'], t.data, t.floor);
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /data volumes hold/);
    assert.match(out.stdout, /ok no-loss courses/);
});

test('a thin night fails and names the count, the floor and the shortfall', () => {
    const t = tree();
    const kept = truncateCatalogue(t.data, 4000);
    const out = run(['--no-loss'], t.data, t.floor);
    assert.equal(out.status, 1);
    assert.match(out.stderr, new RegExp(`courses ${kept} is below the no-loss count`));
    assert.match(out.stderr, /short by/);
    assert.match(out.stderr, /The repository was not committed/);
});

/* THE SHORTFALL IS REPORTED EVEN WHEN IT PASSES. The floor used to be exact, and on 23 December a
   run ten courses light took the night down before the catalogue could be written. The gate is for a
   collapse now, and a run inside the slack continues - but it says how short it is, in the log, every
   time: a number that passes silently is the fault this repository keeps finding in its other guards. */
test('a run a few rows short of the floor continues, and says how short it is', () => {
    const t = tree();
    // The floor is read, not typed in: a test that hard-codes the count it is testing goes red on
    // the next data refresh, which teaches everyone to edit the test instead of reading it.
    const floor = JSON.parse(fs.readFileSync(t.floor, 'utf-8')).counts.courses.floor;
    truncateCatalogue(t.data, floor - 1);
    const out = run(['--no-loss'], t.data, t.floor);
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, new RegExp(`note courses: ${floor - 1} is 1 short of the last shipped count ${floor}`));
    assert.match(out.stdout, /inside the \d+ row\(s\) the no-loss comparison allows/);
});

test('a run beyond the slack still fails: the larger of 25 rows and 2 percent', () => {
    const t = tree();
    const floor = JSON.parse(fs.readFileSync(t.floor, 'utf-8')).counts.courses.floor;
    const allowed = Math.max(floor - 25, Math.ceil(floor * 0.98));
    truncateCatalogue(t.data, allowed - 1);
    const out = run(['--no-loss'], t.data, t.floor);
    assert.equal(out.status, 1);
    assert.match(out.stderr, new RegExp(`courses ${allowed - 1} is below the no-loss count`));
    assert.match(out.stderr, /short by 1/);
    assert.match(out.stderr, /The repository was not committed/);
});

test('a floor file that is missing fails the run instead of skipping the check', () => {
    const t = tree();
    fs.unlinkSync(t.floor);
    const out = run(['--no-loss'], t.data, t.floor);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /cannot read the floor/);
    assert.match(out.stderr, /data-floor\.json/);
});

test('a count with no floor recorded is a failure, not a skip', () => {
    const t = tree();
    const doc = JSON.parse(fs.readFileSync(t.floor, 'utf-8'));
    delete doc.counts.jobs;
    fs.writeFileSync(t.floor, JSON.stringify(doc));
    const out = run(['--no-loss'], t.data, t.floor);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /jobs: no floor recorded/);
});

test('raising the floor never lowers it', () => {
    const t = tree();
    const before = JSON.parse(fs.readFileSync(t.floor, 'utf-8'));
    const kept = truncateCatalogue(t.data, before.counts.courses.floor - 400);
    const out = run(['--raise'], t.data, t.floor);
    assert.equal(out.status, 0, out.stderr);
    const after = JSON.parse(fs.readFileSync(t.floor, 'utf-8'));
    assert.equal(after.counts.courses.floor, before.counts.courses.floor, `a short run must not lower the floor (${kept} rows)`);
    // The subject here is the courses count, which the run is short of. A raise moves every count
    // that is above its floor, so other counts may legitimately move up; none may move down.
    assert.doesNotMatch(out.stdout, /courses \d+ ->/, 'a short run must not raise the floor either');
    for (const name of Object.keys(before.counts)) {
        assert.ok(after.counts[name].floor >= before.counts[name].floor, `${name} floor went down`);
    }
});

test('raising the floor moves it up on a fuller run, and keeps the tolerances', () => {
    const t = tree();
    const doc = JSON.parse(fs.readFileSync(t.floor, 'utf-8'));
    doc.counts.courses.floor = 9000;
    fs.writeFileSync(t.floor, JSON.stringify(doc));
    const out = run(['--raise'], t.data, t.floor);
    assert.equal(out.status, 0, out.stderr);
    const after = JSON.parse(fs.readFileSync(t.floor, 'utf-8'));
    const real = JSON.parse(fs.readFileSync(path.join(REAL_DATA, 'courses-catalog.json'), 'utf-8')).length;
    assert.equal(after.counts.courses.floor, real);
    assert.equal(after.counts.courses.tolerance, doc.counts.courses.tolerance);
    assert.ok(after.counts.courses.why, 'the reason survives a raise');
    assert.match(out.stdout, /floor raised: courses 9000 ->/);
});

test('the shipped floor file covers every count the run measures', () => {
    const doc = JSON.parse(fs.readFileSync(REAL_FLOOR, 'utf-8'));
    for (const name of ['courses', 'providers', 'jobs', 'internships', 'arabicEditions', 'descriptionEntries', 'jobDescriptions', 'countryKeys']) {
        assert.ok(doc.counts[name], `${name} has a floor`);
        assert.ok(Number.isFinite(Number(doc.counts[name].floor)), `${name} has a number`);
        assert.ok(Number.isFinite(Number(doc.counts[name].tolerance)), `${name} has a tolerance`);
        assert.ok(String(doc.counts[name].why || '').length > 20, `${name} says why in a line`);
    }
});

/* The floor is a record of what shipped, not a number that may sit below it. The nightly raises it
   in the commit that moves the data, so on a committed tree every floor equals the count the files
   hold. This is what a stale floor fails: 5,304 stayed in the file while the site shipped 5,297 and
   then 5,346, and with a 5% tolerance the guard printed ok the whole time. */
test('every floor equals the count the shipped files hold', (t) => {
    /* A tree without frontend/data cannot be checked, and it must not read as checked: the six
       files and the two shard folders below are what the script measures. A fresh clone before an
       export, or a CI job that checks out the large files sparsely, skips here with the reason
       printed, rather than passing on an empty tree. */
    const needed = [...FILES, 'descriptions', 'job-descriptions'];
    const missing = needed.filter((name) => !fs.existsSync(path.join(REAL_DATA, name)));
    if (missing.length) {
        t.skip(`frontend/data is not in this checkout (${missing.join(', ')}), so the shipped floor cannot be checked here`);
        return;
    }
    const out = run(['--no-loss'], REAL_DATA, REAL_FLOOR);
    assert.equal(out.status, 0, out.stderr);
    const lines = [...out.stdout.matchAll(/ok no-loss (\w+): (\d+) >= (\d+)/g)];
    assert.equal(lines.length, 8, `expected a line per count, got:\n${out.stdout}`);
    for (const [, name, actual, floor] of lines) {
        assert.equal(Number(floor), Number(actual), `${name}: the floor says ${floor}, the files hold ${actual}; run node scripts/ci/data-floor.js --raise in the commit that moves the count`);
    }
});
