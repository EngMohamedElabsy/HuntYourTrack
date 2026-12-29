'use strict';
/**
 * A refusal is written where the artifact finds it, by every gate that refuses.
 *
 *   node --test tests/a-refusal-is-written-where-the-artifact-finds-it.test.js
 *
 * Two nights in a row the nightly stopped and its reason existed only in a job log - GitHub serves
 * those to a signed-in browser or an admin token - so an afternoon went on guessing which question
 * had fired. The failure artifact was uploaded both times and carried nothing the gate had said.
 *
 * backend/lib/refusal.js is the one name for that file. The tests here hold three things together
 * that would otherwise drift apart silently: the writer's own behaviour, that BOTH gates (the floor
 * guard and the export's floor) go through it rather than naming a path of their own, and that the
 * workflow's artifact list actually collects the file it writes. A refusal written to a file nobody
 * uploads is the same silence in a new place.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { FILE_NAME, refusalPath, writeRefusal, clearRefusal } = require('../../backend/lib/refusal');

const ROOT = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-refusal-'));

test('the refusal file carries the lines the gate printed, verbatim', () => {
    const dir = tempDir();
    const lines = ['', 'FLOOR courses-catalog.json: the database holds 32000 row(s), below the floor of 32645', '', 'nothing was written.'];
    const file = writeRefusal({ dir, mode: 'export-floor', command: 'scripts/export/frontend-data.js', lines });
    assert.equal(file, refusalPath(dir));
    assert.equal(path.basename(file), FILE_NAME);
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(doc.mode, 'export-floor');
    assert.equal(doc.command, 'scripts/export/frontend-data.js');
    /* the same strings, in the same order: a reader holding the console's key reads this unchanged */
    assert.deepEqual(doc.lines, lines);
    assert.ok(doc.generated && !Number.isNaN(Date.parse(doc.generated)), 'the file says when it was written');
    assert.match(doc.about, /refuses|refused/);
});

test('a gate that passes clears it, and clearing twice is not an error', () => {
    const dir = tempDir();
    const file = writeRefusal({ dir, mode: 'no-loss', lines: ['NO-LOSS courses 1 is below'] });
    assert.ok(fs.existsSync(file));
    clearRefusal(dir);
    assert.equal(fs.existsSync(file), false, 'a passing gate left the refusal behind');
    clearRefusal(dir); // nothing to remove, and that must not throw
});

test('both gates write through the one module rather than naming a path of their own', () => {
    const gates = ['scripts/ci/data-floor.js', 'scripts/export/frontend-data.js'];
    for (const gate of gates) {
        const source = read(gate);
        assert.match(source, /require\('\.\.\/\.\.\/backend\/lib\/refusal'\)/, `${gate} does not use backend/lib/refusal.js`);
        /* a second copy of the file name is how two gates come to write two files */
        assert.doesNotMatch(source, /'data-floor-failure\.json'/, `${gate} names the refusal file itself instead of taking it from the module`);
    }
});

test('the failure artifact collects the file the gates write', () => {
    const workflow = read('.github/workflows/daily-catalog-sync.yml');
    const step = workflow.slice(workflow.indexOf('Keep the run report on failure'));
    assert.ok(step.length > 0, 'the workflow has no failure-artifact step');
    const block = step.slice(0, step.indexOf('if-no-files-found'));
    assert.match(
        block,
        new RegExp(`database/registry/${FILE_NAME.replace('.', '\\.')}`),
        `the artifact does not collect database/registry/${FILE_NAME}, so a refusal would be written and never uploaded`
    );
});
