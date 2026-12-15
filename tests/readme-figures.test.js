'use strict';
/*
 * The README's figures are a copy of counts.json and the jobs meta block, and the nightly refuses a
 * build where the copy disagrees. Nothing wrote the copy, so a night that changed the data could never
 * commit. scripts/ci/lib/readme-figures.js holds the locators both the check and the writer use, and
 * these cases hold that pair together.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { FIGURES, readmeFigures, expectedFigures, rewriteReadme, compareReadme } = require('../scripts/ci/lib/readme-figures');

const ROOT = path.join(__dirname, '..');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf-8');

test('every figure the guard checks is found in the README and has a source in the data files', () => {
  const found = readmeFigures(README);
  const expected = expectedFigures(ROOT);
  for (const figure of FIGURES) {
    assert.ok(found[figure.key], `${figure.key} is not found in the README`);
    assert.ok(!expected[figure.key].error, `${figure.key}: ${expected[figure.key].error}`);
    assert.ok(expected[figure.key].text, `${figure.key} has no text to write`);
  }
});

test('the README on disk already says what the data says, and the writer would change nothing', () => {
  assert.deepStrictEqual(compareReadme(ROOT, README), []);
  assert.strictEqual(rewriteReadme(README, expectedFigures(ROOT)).changed, 0);
});

test('the guard catches a hand-edited figure', () => {
  const found = readmeFigures(README)['catalogue courses'];
  const tampered = README.slice(0, found.start) + '10,999' + README.slice(found.end);
  const failures = compareReadme(ROOT, tampered);
  assert.strictEqual(failures.length, 1, `expected one failure, got ${JSON.stringify(failures)}`);
  assert.match(failures[0], /^catalogue courses: the README says 10,999, the file says \d+$/);
});

test('the writer corrects a stale figure and leaves the sentence around it alone', () => {
  const found = readmeFigures(README)['catalogue courses'];
  const stale = README.slice(0, found.start) + '10,999' + README.slice(found.end);
  const { readme, changed, problems } = rewriteReadme(stale, expectedFigures(ROOT));
  assert.deepStrictEqual(problems, []);
  assert.strictEqual(changed, 1);
  const before = README.split('\n').find((line) => /Courses in the catalogue/.test(line));
  const after = readme.split('\n').find((line) => /Courses in the catalogue/.test(line));
  assert.strictEqual(after.replace(found.text, 'X'), before.replace(found.text, 'X'), 'only the figure moves');
  assert.deepStrictEqual(compareReadme(ROOT, readme), [], 'the corrected README passes the guard');
});

test('a figure with no source stops the writer instead of writing a zero', () => {
  const expected = expectedFigures(ROOT);
  expected.providers = { error: 'no source in the data files' };
  const { problems, changed, readme } = rewriteReadme(README, expected);
  assert.strictEqual(changed, 0);
  assert.strictEqual(readme, README, 'nothing is written when a figure cannot be sourced');
  assert.deepStrictEqual(problems, ['providers: no source in the data files']);
});
