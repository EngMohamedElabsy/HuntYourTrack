'use strict';
/**
 * The README's data paragraph is counts.json, or it fails.
 *
 * THE FAULT THIS EXISTS FOR. On 22 December the README still told a visitor that the site ships
 * 10,121 courses and 5,365 providers, dated the file 2026-12-15, and gave the catalogue's own total
 * as 10,520 by adding a hand-added count to it. The file said 34,454 courses, 5,476 providers and
 * 2026-12-21. Nothing compared the two, so the repository described a product three times smaller
 * than the data it ships, and it had been wrong for weeks.
 *
 * WHAT IS ASSERTED. The paragraph between the two markers is exactly what
 * scripts/ci/render-readme-counts.js renders from frontend/data/counts.json - byte for byte, the same
 * way tests/failure-catalogue.test.js holds docs/reference/failures.md to the failure catalogue. So
 * a figure cannot be edited into the README by hand, and counts.json cannot move without the README
 * moving with it. The individual figures are asserted as well as the rendering, so a failure says
 * which number disagrees instead of only that a file differs.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { render, splice, floorBelow, OUT, COUNTS, START, END } = require('../../scripts/ci/render-readme-counts');

const readme = fs.readFileSync(OUT, 'utf8');
const counts = JSON.parse(fs.readFileSync(COUNTS, 'utf8'));
const n = (v) => Number(v).toLocaleString('en-US');

const block = (() => {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  return start < 0 || end < start ? '' : readme.slice(start + START.length, end).trim();
})();

test('the README carries a block the generator owns', () => {
  assert.ok(readme.includes(START) && readme.includes(END),
    'README.md has no ' + START + ' ... ' + END + ' block, so nothing ties its figures to counts.json');
  assert.ok(block.length > 0, 'the block is empty');
});

test('the paragraph is what counts.json renders, byte for byte', () => {
  const rendered = render(counts).split(START)[1].split(END)[0].trim();
  assert.strictEqual(block, rendered,
    'the README paragraph is not what frontend/data/counts.json renders. Run: node scripts/ci/render-readme-counts.js');
});

test('every figure the block prints is the figure counts.json holds', () => {
  for (const [field, noun] of [
    ['courses', 'courses in the catalogue'],
    ['providers', 'providers in the directory'],
    ['internships', 'internships & programs'],
    ['jobs', 'live postings'],
    ['trackFamilies', 'track families'],
    ['localisations', 'rows in the separate Arabic-language catalogue'],
  ]) {
    assert.ok(Number.isFinite(Number(counts[field])), 'counts.json carries no ' + field);
    assert.ok(block.includes(n(counts[field]) + ' ' + noun),
      'the block does not print ' + n(counts[field]) + ' ' + noun + ' that counts.json holds');
  }
});

test('the skimmer line is a floor computed from the file, and it is strictly below it', () => {
  /* The headline a reader who skims actually reads. It is rounded down to the thousand below the
     catalogue's own figure, so it stays true as the catalogue moves and nobody has to edit it - and
     it is strictly below the figure, because "more than 34,000" is false at exactly 34,000. */
  const floor = floorBelow(counts.courses, 1000);
  assert.ok(floor > 0, 'counts.json carries no course figure to floor');
  assert.ok(floor < Number(counts.courses), 'the floor is not below the figure it summarises');
  assert.ok(block.includes('More than ' + n(floor) + ' courses'),
    'the block does not open with the floor ' + n(floor) + ' that counts.json implies');
  assert.ok(block.startsWith('More than ' + n(floor) + ' courses'),
    'the skimmer line is not the first thing in the block');
});

test('the block dates itself from the file, not from a day typed into it', () => {
  assert.ok(counts.generated, 'counts.json carries no generated day');
  assert.ok(block.includes('`generated`: ' + counts.generated),
    'the block does not print the day counts.json records: ' + counts.generated);
});

test('no figure in the block is absent from counts.json', () => {
  /* Every number the block prints has to be one of the file's own. This is the assertion that
     would have caught 10,121 and 5,365: both were real figures once, and neither was in the file. */
  const known = new Set(Object.values(counts).filter((v) => typeof v === 'number').map(n));
  /* the floor is a rounded figure, not a field: it is computed from the course count and asserted
     on its own above, so it is allowed here */
  known.add(n(floorBelow(counts.courses, 1000)));
  /* The generated day is an ISO date, not a count: its parts are read before the scan so that
     "2026-12-21" is not read as three figures, and it is asserted on its own above. */
  const body = counts.generated ? block.split(counts.generated).join('') : block;
  const printed = body.match(/\d[\d,]*/g) || [];
  const stray = printed.filter((v) => !known.has(v) && !/^\d{4}$/.test(v));
  assert.deepStrictEqual(stray, [],
    'the block prints numbers counts.json does not hold: ' + stray.join(', '));
});

test('splice rewrites the block and leaves the rest of the document alone', () => {
  const doc = '# Title\n\n' + START + '\nstale 10,121\n' + END + '\n\n## After\n\nprose\n';
  const next = splice(doc);
  assert.ok(next.startsWith('# Title\n\n'), 'splice touched the text before the block');
  assert.ok(next.endsWith('\n\n## After\n\nprose\n'), 'splice touched the text after the block');
  assert.ok(!next.includes('10,121'), 'splice kept the stale figure');
  assert.strictEqual(splice('# no markers here'), null, 'a document without markers is not spliced');
});
