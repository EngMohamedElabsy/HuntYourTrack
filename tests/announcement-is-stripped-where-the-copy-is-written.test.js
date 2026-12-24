'use strict';
/**
 * The announcement is stripped where the copy is written, and the check that refuses it names the rows.
 *
 * On 24 December run 59 passed steps 1-35 and stopped at step 36 on:
 *
 *   PLATFORM-BOILERPLATE: 6 description(s) in database/registry/courses-catalog.json open with a
 *   platform announcement instead of course text (providers: Packt).
 *
 * Two faults behind that line. The strip lived in scripts/ingestion/reverse-api-ingestion.js, so the
 * other writer of the same file (scripts/ingestion/run-providers.js) never ran it - and adding the
 * call there would have fixed that run and left the hole for the next writer. It also only removed
 * the block at the front of a description, while the check looks for it anywhere, so a row that
 * carried the announcement after its course text was left alone by the writer and refused by the
 * check for four runs.
 *
 * And the message named the count and the providers and not one id, so the six rows could not be
 * found by anyone reading the run - the workspace they were in is gone by then.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { writeCatalogueCopies } = require('../backend/lib/catalogue-copies');
const { stripPlatformAnnouncements, hasPlatformAnnouncement } = require('../scripts/ingestion/platform-announcements');

const ROOT = path.join(__dirname, '..');

const ANNOUNCEMENT = 'This course now features Coursera Coach! A smarter way to learn with interactive, real-time conversations that help you test your knowledge. ';

function workspace(corrections = { corrections: [], removed: [] }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'announcement-'));
  fs.mkdirSync(path.join(root, 'database', 'registry'), { recursive: true });
  fs.writeFileSync(path.join(root, 'database', 'registry', 'course-corrections.json'), JSON.stringify(corrections), 'utf8');
  return root;
}

test('the writer removes the announcement, and says which rows it changed', () => {
  const root = workspace();
  const copy = path.join(root, 'database', 'registry', 'courses-catalog.json');
  const leading = 'Learn Git from the first commit, through branching, merging and the workflows a team actually uses.';
  const middle = 'Learn Git from the first commit, through branching and merging. Then branch and merge like a team does.';
  const written = writeCatalogueCopies([
    { id: 'course-leading', title: 'Leading', description: `${ANNOUNCEMENT}${leading}` },
    { id: 'course-middle', title: 'Middle', description: `${middle} ${ANNOUNCEMENT}Then branch and merge.` },
    { id: 'course-clean', title: 'Clean', description: 'A description that was always the course\'s own words, and long enough to be a sentence.' },
  ], { copies: [{ path: copy }], root, today: '2026-12-24' });

  assert.deepStrictEqual(written.announcements.sort(), ['course-leading', 'course-middle'],
    'both rows that carried the block are named, at the front and in the middle');
  const rows = new Map(JSON.parse(fs.readFileSync(copy, 'utf8')).map((row) => [row.id, row.description]));
  assert.strictEqual(rows.get('course-leading'), leading, 'the block is gone and the course text is not');
  assert.strictEqual(rows.get('course-middle'), `${middle} Then branch and merge.`, 'the sentence around it survives');
  assert.strictEqual(rows.get('course-clean'), 'A description that was always the course\'s own words, and long enough to be a sentence.', 'a row that never carried one is untouched');
  for (const [id, text] of rows) {
    assert.ok(!hasPlatformAnnouncement(text), `${id} still carries an announcement`);
    assert.ok(!/features Coursera Coach/i.test(text), `${id} still carries the phrase the check refuses`);
  }
});

test('a description that was nothing but the announcement is written empty, not left with the platform talking', () => {
  const root = workspace();
  const copy = path.join(root, 'database', 'registry', 'courses-catalog.json');
  writeCatalogueCopies([{ id: 'course-only-announcement', title: 'x', description: ANNOUNCEMENT.trim() }], {
    copies: [{ path: copy }], root, today: '2026-12-24',
  });
  const row = JSON.parse(fs.readFileSync(copy, 'utf8'))[0];
  assert.strictEqual(row.description, '', 'nothing of the course was there, so nothing is printed');
});

test('every shape the check refuses is a shape the stripper removes, wherever it sits', () => {
  /* The two literals are the check's own, copied here on purpose: the check is the independent
     witness, and this test fails if it starts refusing a shape the writer cannot remove. */
  const checkSource = fs.readFileSync(path.join(ROOT, 'scripts', 'ci', 'verify-data-counts.js'), 'utf8');
  assert.match(checkSource, /\/features Coursera Coach!\/i/, 'the check still refuses "features Coursera Coach!"');
  assert.match(checkSource, /\/This course now features Coursera Coach\/i/, 'the check still refuses "This course now features Coursera Coach"');

  const refused = [/features Coursera Coach!/i, /This course now features Coursera Coach/i];
  const samples = [
    `${ANNOUNCEMENT}The course text follows.`,
    `The course text comes first. ${ANNOUNCEMENT}More course text.`,
    `Updated in May 2025. ${ANNOUNCEMENT}The course text.`,
  ];
  for (const sample of samples) {
    assert.ok(refused.some((rx) => rx.test(sample)), `the sample is one the check refuses: ${sample.slice(0, 40)}`);
    const clean = stripPlatformAnnouncements(sample);
    assert.ok(!refused.some((rx) => rx.test(clean)), `the writer removed it from: ${sample.slice(0, 40)} -> ${clean}`);
  }
  /* And the shape where the feed dropped the first sentence: the check does not refuse it, the writer
     still removes it, because it is the same block. */
  const secondSentence = 'A smarter way to learn with interactive, real-time conversations that help you test your knowledge. The course text.';
  assert.ok(hasPlatformAnnouncement(secondSentence));
  assert.strictEqual(stripPlatformAnnouncements(secondSentence), 'The course text.');
});

test('a sentence that merely mentions the Coach is not an announcement and is left alone', () => {
  const text = 'You will get real-time feedback from the Coursera Coach, which helps you test your knowledge as you go.';
  assert.strictEqual(stripPlatformAnnouncements(text), text);
});

test('the check names every row it fails on, not a count and a sample', () => {
  const source = fs.readFileSync(path.join(ROOT, 'scripts', 'ci', 'verify-data-counts.js'), 'utf8');
  const block = source.slice(source.indexOf('for (const [copy, hits] of boilerplateByCopy)'));
  const loop = block.slice(0, block.indexOf('\n}'));
  assert.match(loop, /for \(const row of hits\)/, 'the message walks the rows it failed on');
  assert.match(loop, /row\.id/, 'and prints each one\'s id');
  assert.match(loop, /row\.description/, 'with the opening that would reach the card');
});
