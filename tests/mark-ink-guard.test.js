'use strict';
/**
 * The ink guard refuses an absence of a measurement, not only a measurement it dislikes.
 *
 *   node --test tests/mark-ink-guard.test.js
 *
 * The tool it guards (scripts/ci/mark-ink.js) reads every PNG a provider row draws and records
 * whether its ink is dark, light, or absent. Three kinds, three different answers, and the tests
 * below hold all three because the difference between them is the whole point:
 *
 *   blank      - no ink at all. Fatal: the chip would draw an empty plate.
 *   unmeasured - the file is drawn and this tool cannot read it. Fatal when it is NEW, because an
 *                absence of a measurement is what let a white-ink mark pass for a blank one; not
 *                fatal when it was already recorded, because that would leave the check red on the
 *                tree it ships with and a guard that is always red is a guard nobody reads.
 *   light      - white ink, which the chip inverts (.hyt-logo-box[data-ink="light"] img). NOT fatal:
 *                the renderer handles it. Reported, so the count stays visible.
 *
 * The first test runs the real tool on the real tree, so the arithmetic here cannot drift away from
 * the files it describes.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const TOOL = path.join(ROOT, 'scripts', 'ci', 'mark-ink.js');
const { inkProblems } = require(TOOL);

const record = (byFile) => ({ plate: '#ffffff', dark: '#111111', invisibleBelow: 1.35, counts: {}, byFile });

test('the shipped tree passes, and says what it could not measure', () => {
  const run = spawnSync(process.execPath, [TOOL, '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(run.status, 0, run.stderr);
  assert.match(run.stdout, /drawn file\(s\) match the record/);
  /* The count is not allowed to be silent: a person reading a green run can see what was not
     measured, and "none" is stated rather than left to be inferred from an absent line. */
  assert.match(run.stdout, /note: (every drawn mark is measured|\d+ drawn mark\(s\) are recorded as unmeasured)/);
});

test('a mark with no ink at all is refused, and named', () => {
  const measured = record({ 'empty-mark.png': { kind: 'blank', ink: 0, width: 8, height: 8 } });
  const { fatal } = inkProblems(measured, record({ 'empty-mark.png': { kind: 'blank', ink: 0 } }));
  assert.ok(fatal.some((l) => l.includes('NO-INK')), fatal.join('\n'));
  assert.ok(fatal.some((l) => l.includes('empty-mark.png')), fatal.join('\n'));
});

test('a mark that arrives unmeasured is refused, with the reason and the way out', () => {
  const measured = record({ 'new-mark.jpg': { kind: 'unmeasured', why: 'not a png' } });
  const { fatal } = inkProblems(measured, record({}));
  assert.ok(fatal.some((l) => l.includes('UNMEASURED')), fatal.join('\n'));
  assert.ok(fatal.some((l) => l.includes('new-mark.jpg') && l.includes('not a png')), fatal.join('\n'));
  assert.ok(fatal.some((l) => /cannot decode/.test(l)), 'the message says why the tool cannot read it');
});

test('a mark that was already unmeasured does not fail the run, and is not hidden either', () => {
  const measured = record({ 'old-mark.jpg': { kind: 'unmeasured', why: 'not a png' } });
  const stated = record({ 'old-mark.jpg': { kind: 'unmeasured', why: 'not a png' } });
  const { fatal, notes } = inkProblems(measured, stated);
  assert.deepStrictEqual(fatal, []);
  assert.ok(notes.some((l) => l.includes('old-mark.jpg')), notes.join('\n'));
});

test('a light mark is reported, not refused: the chip inverts it', () => {
  const measured = record({ 'white-mark.png': { kind: 'light', white: 1.02, dark: 20.1, ink: 0.4 } });
  const stated = record({ 'white-mark.png': { kind: 'light', white: 1.02, dark: 20.1, ink: 0.4 } });
  const { fatal, notes } = inkProblems(measured, stated);
  assert.deepStrictEqual(fatal, []);
  assert.ok(notes.some((l) => l.includes('white-mark.png')), notes.join('\n'));
});

test('a record that disagrees with the files is refused, and says both numbers', () => {
  const measured = record({ 'mark.png': { kind: 'dark', white: 9.1, dark: 1.2, ink: 0.3 } });
  const stated = record({ 'mark.png': { kind: 'light', white: 1.1, dark: 18.2, ink: 0.3 } });
  const { fatal } = inkProblems(measured, stated);
  assert.ok(fatal.some((l) => l.includes('STALE')), fatal.join('\n'));
  assert.ok(fatal.some((l) => l.includes('record says light') && l.includes('measures dark')), fatal.join('\n'));
});

test('a row that draws a file which is not in the folder is refused, and named', () => {
  const measured = record({ 'gone.png': { kind: 'missing', why: 'no such file in assets/logos' } });
  const { fatal } = inkProblems(measured, record({ 'gone.png': { kind: 'dark', white: 9, dark: 1, ink: 0.3 } }));
  assert.ok(fatal.some((l) => l.includes('MISSING')), fatal.join('\n'));
  assert.ok(fatal.some((l) => l.includes('gone.png') && l.includes('no such file')), fatal.join('\n'));
});
