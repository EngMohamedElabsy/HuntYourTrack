'use strict';
/**
 * A course that moves to the Arabic list has left the English catalogue with a reason, and the guard
 * has to be told.
 *
 *   node --test tests/a-move-is-declared-not-a-loss.test.js
 *
 * The nightly of 26 December stopped on the declaration check with "2 row(s) left the catalogue and
 * nothing declared them" naming coursera-q6Sa3YbsEe-DEBK9SfSQ3Q and coursera-4or7mvyNEeyt8Q7irWwuzw.
 * Both are Arabic-primary Coursera courses: the Arabic merge put them in the Arabic list and
 * withoutMovedToArabic took them out of the English one. The rule was working; the declaration was
 * missing, so a legitimate move read exactly like an accident.
 *
 * The record is the run's own - regenerated every run, never appended to - and the guard reads it in
 * both directions: a declared move that is still in the English catalogue is a move that came undone,
 * and one the Arabic list does not hold is a declaration with nothing behind it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { withoutMovedToArabic, writeMovedToArabic, readMovedToArabic } = require('../../backend/lib/arabic-catalogue.js');

const ROOT = path.join(__dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'ci', 'data-floor.js');
const REAL_DATA = path.join(ROOT, 'frontend', 'data');
const REAL_FLOOR = path.join(ROOT, 'database', 'registry', 'data-floor.json');
const FILES = ['courses-catalog.json', 'providers.json', 'opportunities.json', 'courses-arabic.json', 'country-courses.json', 'jobs-live.json'];

/** a data tree of symlinks into this checkout, a registry root the test owns, and the "before" file */
function tree() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-move-'));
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
    const registry = path.join(dir, 'registry');
    fs.mkdirSync(path.join(registry, 'database', 'registry'), { recursive: true });
    fs.mkdirSync(path.join(registry, 'database', 'nosql'), { recursive: true });
    const floor = path.join(dir, 'data-floor.json');
    fs.copyFileSync(REAL_FLOOR, floor);
    const head = path.join(dir, 'before-catalogue.json');
    fs.copyFileSync(path.join(REAL_DATA, 'courses-catalog.json'), head);
    /* the fold declaration the nightly passes with --dedupe-file: empty here, because this test is
       about a move and not about a fold */
    const fold = path.join(dir, 'folded.json');
    fs.writeFileSync(fold, JSON.stringify({ rows: [] }));
    return { dir, data, registry, floor, head, fold };
}

const run = (args, t) => spawnSync(process.execPath, [SCRIPT, ...args, '--dedupe-file', t.fold], {
    cwd: ROOT,
    encoding: 'utf-8',
    env: {
        ...process.env,
        DATA_DIR: t.data,
        DATA_FLOOR_FILE: t.floor,
        DATA_HEAD_FILE: t.head,
        DATA_REGISTRY_ROOT: t.registry,
    },
});

/** the real catalogue cut down to `keep` rows, where the symlink was */
function truncateCatalogue(data, keep) {
    const rows = JSON.parse(fs.readFileSync(path.join(REAL_DATA, 'courses-catalog.json'), 'utf-8')).slice(0, keep);
    const target = path.join(data, 'courses-catalog.json');
    fs.unlinkSync(target);
    fs.writeFileSync(target, JSON.stringify(rows));
    return rows;
}

/** the Arabic list the guard checks a declaration against */
function arabicList(t, ids) {
    /* The guard reads the copy the export writes, frontend/data/courses-arabic.json. It read
       database/nosql/courses-arabic.json until 27 December, a path nothing had written since
       8 December, which is how a good run came to be refused for a declaration it could not verify. */
    const dir = path.join(t.registry, 'frontend', 'data');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'courses-arabic.json'),
        JSON.stringify(ids.map((id) => ({ id, title: 'a course' }))));
}

test('the mover returns the rows it took out, and the record is the run\'s own', () => {
    const { rows, moved } = withoutMovedToArabic([{ id: 'a' }, { id: 'b' }, { id: 'c' }], new Set(['b']));
    assert.deepStrictEqual(rows.map((r) => r.id), ['a', 'c']);
    assert.deepStrictEqual(moved, ['b']);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-moved-'));
    writeMovedToArabic({ root: dir, moved: ['b', 'a', 'a'], day: '2026-12-26' });
    assert.deepStrictEqual(readMovedToArabic({ root: dir }).rows.map((r) => r.id), ['a', 'b'], 'one entry per id, sorted');
    /* regenerated, not appended: the next run declares its own moves and the old ones go */
    writeMovedToArabic({ root: dir, moved: ['z'], day: '2026-12-27' });
    const after = readMovedToArabic({ root: dir });
    assert.deepStrictEqual(after.rows.map((r) => r.id), ['z'], 'a run declares what that run moved');
    assert.strictEqual(after.generated, '2026-12-27');
});

test('a moved row is declared, and an undeclared one still fails the guard', () => {
    const t = tree();
    const kept = truncateCatalogue(t.data, 30000);
    const gone = JSON.parse(fs.readFileSync(path.join(REAL_DATA, 'courses-catalog.json'), 'utf-8')).slice(30000).map((r) => r.id);
    assert.ok(gone.length >= 2, 'the test needs rows outside the kept slice');

    /* nothing declared: the guard says what left and that nothing did */
    const blind = run(['--no-loss'], t);
    assert.strictEqual(blind.status, 1, `a fall with no declaration must fail: ${blind.stdout}`);
    assert.match(blind.stderr, new RegExp(`${gone.length} row\\(s\\) left the catalogue and nothing declared them`));

    /* the mover declares them, and the Arabic list holds them: the guard is satisfied */
    arabicList(t, gone);
    writeMovedToArabic({ root: t.registry, moved: gone, day: '2026-12-26' });
    const told = run(['--no-loss'], t);
    assert.strictEqual(told.status, 0, `a declared move is not a loss: ${told.stdout}${told.stderr}`);
    assert.match(told.stdout, new RegExp(`${gone.length} declared move\\(s\\) to the Arabic catalogue`));
    assert.strictEqual(kept.length, 30000);
});

test('a declaration that lies fails, in both directions', () => {
    const t = tree();
    const all = JSON.parse(fs.readFileSync(path.join(REAL_DATA, 'courses-catalog.json'), 'utf-8'));
    const moved = [all[0].id, all[1].id];
    /* declared moved and still in the English catalogue: the move came undone */
    arabicList(t, moved);
    writeMovedToArabic({ root: t.registry, moved, day: '2026-12-26' });
    const back = run(['--no-loss'], t);
    assert.strictEqual(back.status, 1, `stdout: ${back.stdout}\nstderr: ${back.stderr}`);
    assert.match(back.stderr, /declared moved to the Arabic catalogue and are in the English one/);

    /* declared moved and the Arabic list does not hold them: a declaration with nothing behind it */
    const t2 = tree();
    truncateCatalogue(t2.data, 30000);
    const gone = all.slice(30000).map((r) => r.id);
    arabicList(t2, []);
    writeMovedToArabic({ root: t2.registry, moved: gone, day: '2026-12-26' });
    const nowhere = run(['--no-loss'], t2);
    assert.strictEqual(nowhere.status, 1);
    assert.match(nowhere.stderr, /declared moved to the Arabic catalogue and it does not hold them/);
});
