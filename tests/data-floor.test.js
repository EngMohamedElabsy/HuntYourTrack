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
    /* WHAT WAS THERE BEFORE, which this test owns. Reading git HEAD here asked the guard what left
       between a commit and a build that has not been committed, and inside a run those are different
       trees: the first time the suite ran on a run's tree (25 December) this file's fold tests failed
       on four rows a link check had legitimately dropped that night. */
    const head = path.join(dir, 'before-catalogue.json');
    fs.copyFileSync(path.join(REAL_DATA, 'courses-catalog.json'), head);
    return { dir, data, floor, head };
}

function run(args, dataDir, floorFile) {
    return spawnSync(process.execPath, [SCRIPT, ...args], {
        cwd: ROOT,
        encoding: 'utf-8',
        env: { ...process.env, DATA_DIR: dataDir, DATA_FLOOR_FILE: floorFile, DATA_HEAD_FILE: path.join(path.dirname(dataDir), 'before-catalogue.json') },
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
    delete doc.counts.jobRows;
    fs.writeFileSync(t.floor, JSON.stringify(doc));
    const out = run(['--no-loss'], t.data, t.floor);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /jobRows: no floor recorded/);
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
    for (const name of ['courses', 'providers', 'jobRows', 'internships', 'arabicEditions', 'descriptionEntries', 'jobDescriptions', 'countryKeys']) {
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

/* THE FOLD IS A DECLARED FALL, AND EVERY GATE HAS TO BE TOLD.
   One-course-one-row folds 1,944 rows that are the same course twice. The export check at
   daily-catalog-sync.yml was taught to read the declaration of what was folded, and the floor sync
   at the end of the same workflow was not: the run passed the export gate and then had its own
   floor refused as an unexplained loss, one gate knowing and one guessing. These two cases are the
   rule made executable - the same folded tree fails a gate that was not given the declaration and
   passes one that was, and a floor sync refuses a fall that no declaration explains. */
function foldTheCatalogue(data) {
    const rows = JSON.parse(fs.readFileSync(path.join(REAL_DATA, 'courses-catalog.json'), 'utf-8'));
    const floor = JSON.parse(fs.readFileSync(path.join(data, '..', 'data-floor.json'), 'utf-8')).counts.courses.floor;
    // a fall bigger than the no-loss slack, so it cannot pass as noise, and smaller than the file
    const slack = Math.max(25, Math.ceil(floor * 0.02));
    const drop = Math.min(rows.length - 1, slack + 1200);
    const folded = rows.slice(rows.length - drop);
    const kept = rows.slice(0, rows.length - drop);
    const target = path.join(data, 'courses-catalog.json');
    fs.unlinkSync(target);
    fs.writeFileSync(target, JSON.stringify(kept));
    const declared = path.join(data, '..', 'catalogue-duplicates-folded.json');
    fs.writeFileSync(declared, JSON.stringify({ rows: folded.map((row) => ({ id: row.id })) }));
    return { folded: folded.length, kept: kept.length, declared };
}

test('a folded tree fails a gate that was not given the declaration, and passes one that was', () => {
    const t = tree();
    const fold = foldTheCatalogue(t.data);

    // the gate that was not told: the same rows are a loss it cannot explain
    const blind = run(['--no-loss'], t.data, t.floor);
    assert.equal(blind.status, 1, 'a folded tree without the declaration must fail');
    assert.match(blind.stderr, new RegExp(`courses ${fold.kept} is below the no-loss count`));

    // the gate that was told: the declaration names every row that left, so the fall is explained
    const told = run(['--no-loss', '--dedupe-file', fold.declared], t.data, t.floor);
    assert.equal(told.status, 0, told.stderr);
    assert.match(told.stdout, new RegExp(`ok dedupe: ${fold.folded} folded id\\(s\\) declared`));
    assert.match(told.stdout, /so the fall is explained/);
});

test('the floor sync lowers for a declared fold, and refuses a fall nothing explains', () => {
    const t = tree();
    const fold = foldTheCatalogue(t.data);
    const mergedFile = path.join(t.dir, 'merged.json');
    fs.writeFileSync(mergedFile, JSON.stringify({ removed: 0 }));

    const blind = run(['--sync', '--merged-file', mergedFile], t.data, t.floor);
    assert.equal(blind.status, 1, 'a fold the sync was not told about is a loss');
    assert.match(blind.stderr, /FLOOR-SYNC courses: the floor says \d+, the files hold \d+/);
    assert.match(blind.stderr, /is more than that/);

    const told = run(['--sync', '--merged-file', mergedFile, '--dedupe-file', fold.declared], t.data, t.floor);
    assert.equal(told.status, 0, told.stderr);
    assert.match(told.stdout, /floor synced: courses \d+ -> \d+/);
    const after = JSON.parse(fs.readFileSync(t.floor, 'utf-8')).counts.courses.floor;
    assert.equal(after, fold.kept, 'the floor follows the rows that are left');
    assert.match(JSON.parse(fs.readFileSync(t.floor, 'utf-8')).counts.courses.why, /declared dedupe fold/);
});

test('a declaration that does not match what disappeared cannot explain a fall', () => {
    const t = tree();
    const fold = foldTheCatalogue(t.data);
    const mergedFile = path.join(t.dir, 'merged.json');
    fs.writeFileSync(mergedFile, JSON.stringify({ removed: 0 }));
    // a declaration naming rows that are still in the catalogue is a permission slip, not a record
    const rows = JSON.parse(fs.readFileSync(path.join(t.data, 'courses-catalog.json'), 'utf-8'));
    const lying = path.join(t.dir, 'lying.json');
    fs.writeFileSync(lying, JSON.stringify({ rows: rows.slice(0, 5).map((row) => ({ id: row.id })) }));
    const out = run(['--sync', '--merged-file', mergedFile, '--dedupe-file', lying], t.data, t.floor);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /declared folded and are still in the catalogue|nothing declared them/);
});


/* THE OTHER DIRECTION. sync() is the nightly's floor step and it is the one place the record may move:
   down by the rows a run explained, and UP to what a green run actually produced. The test above holds
   the fall; nothing held the rise, so deleting the branch that raises would have left every test green
   and the floor stuck at whatever a thin night left it. A floor that never rises is a guard that
   forgets, and the next thin night passes against a number nobody earned. */
/* A REFUSAL NAMES ITSELF IN A FILE, BECAUSE THE LOG IS NOT ALWAYS READABLE.
   On 27 December a night stopped on this guard and its reason existed only in the job's console
   output, which GitHub serves to a signed-in browser or an admin token - so the day went on guessing
   at which of the guard's two questions had fired. The workflow uploads its failure artifact whatever
   else happens, so the refusal writes the lines it printed beside the floor, and a run that passes
   removes the file: what the artifact carries means this run, not one once. */
test('a refusal writes the lines it printed, and a passing run leaves no file behind', () => {
    const t = tree();
    const refusal = path.join(path.dirname(t.floor), 'data-floor-failure.json');
    const kept = truncateCatalogue(t.data, 4000);

    const out = run(['--no-loss'], t.data, t.floor);
    assert.equal(out.status, 1);
    assert.ok(fs.existsSync(refusal), 'the refusal was not written beside the floor');
    const doc = JSON.parse(fs.readFileSync(refusal, 'utf-8'));
    assert.equal(doc.mode, 'no-loss');
    assert.match(doc.command, /data-floor\.js --no-loss/);

    /* VERBATIM, NOT SUMMARISED. Every line the console got, in the order it got it, tags and all: a
       reader holding the console's key must be able to read this file without a second one. */
    const printed = String(out.stderr).split('\n');
    for (const line of doc.lines) assert.ok(printed.includes(line), `the file says "${line}" and the console did not`);
    assert.ok(doc.lines.some((line) => line.startsWith(`NO-LOSS courses ${kept} is below the no-loss count`)), 'the shortfall is not named in the file');
    assert.ok(doc.lines.includes('The repository was not committed.'), 'the closing line is missing');

    /* and the next run that passes clears it, so the artifact cannot carry last night's refusal */
    const catalogue = path.join(t.data, 'courses-catalog.json');
    fs.unlinkSync(catalogue);
    fs.symlinkSync(path.join(REAL_DATA, 'courses-catalog.json'), catalogue);
    const ok = run(['--no-loss'], t.data, t.floor);
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(fs.existsSync(refusal), false, 'a passing run left the refusal behind');
});

/* AND THE SAME FOR THE FLOOR SYNC, which is step 43 and the place the next unknown sits: the run has
   never got that far, and a night that stops there with no reason in the artifact costs the same
   afternoon again. Same file, same verbatim lines, `mode` says which question was asked. */
test('a floor sync that refuses also writes its reason, and a sync that passes clears it', () => {
    const t = tree();
    const refusal = path.join(path.dirname(t.floor), 'data-floor-failure.json');
    const mergedFile = path.join(t.dir, 'merged.json');
    fs.writeFileSync(mergedFile, JSON.stringify({ removed: 0 }));
    const kept = truncateCatalogue(t.data, 4000);

    const out = run(['--sync', '--merged-file', mergedFile], t.data, t.floor);
    assert.equal(out.status, 1);
    assert.ok(fs.existsSync(refusal), 'the floor sync refused and wrote no reason');
    const doc = JSON.parse(fs.readFileSync(refusal, 'utf-8'));
    assert.equal(doc.mode, 'floor-sync');
    assert.match(doc.command, /--sync/);
    const printed = String(out.stderr).split('\n');
    for (const line of doc.lines) assert.ok(printed.includes(line), `the file says "${line}" and the console did not`);
    assert.ok(doc.lines.some((line) => line.startsWith('FLOOR-SYNC courses:')), `the fall is not named in the file: ${doc.lines.join(' | ')}`);

    /* a sync that explains the fall passes and clears the file */
    const full = JSON.parse(fs.readFileSync(t.floor, 'utf-8'));
    full.counts.courses.floor = kept;
    fs.writeFileSync(t.floor, JSON.stringify(full, null, 2));
    const ok = run(['--sync', '--merged-file', mergedFile], t.data, t.floor);
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(fs.existsSync(refusal), false, 'a passing sync left the refusal behind');
});

test('the floor rises to a run that produced more than it', () => {
    const t = tree();
    const floor = JSON.parse(fs.readFileSync(t.floor, 'utf-8'));
    const actual = JSON.parse(fs.readFileSync(path.join(t.data, 'courses-catalog.json'), 'utf-8')).length;
    floor.counts.courses.floor = 1000;
    fs.writeFileSync(t.floor, JSON.stringify(floor, null, 2));
    const mergedFile = path.join(t.dir, 'merged.json');
    fs.writeFileSync(mergedFile, JSON.stringify({ removed: 0 }));

    const out = run(['--sync', '--merged-file', mergedFile], t.data, t.floor);
    assert.strictEqual(out.status, 0, out.stderr);
    assert.match(out.stdout, new RegExp(`floor synced: courses 1000 -> ${actual}`), 'the rise is printed, not silent');
    const after = JSON.parse(fs.readFileSync(t.floor, 'utf-8'));
    assert.strictEqual(after.counts.courses.floor, actual, 'the record now holds what the run produced');
    /* and the count it did not move is left exactly as it was */
    const untouched = Object.entries(floor.counts).filter(([name]) => name !== 'courses').map(([name, v]) => [name, v.floor]);
    for (const [name, was] of untouched) assert.strictEqual(after.counts[name].floor, was, `${name} was not moved by a rise in courses`);
});
