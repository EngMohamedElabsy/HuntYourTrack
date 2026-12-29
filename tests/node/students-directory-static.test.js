'use strict';
/**
 * The directory on a build with no server.
 *
 *   node --test tests/students-directory-static.test.js      (and `npm test` runs it)
 *
 * The deployed site is the static `frontend/` folder, where GET /profiles cannot answer. The page
 * used to say so in a sentence that read as "the directory needs a server", which on the demo host
 * meant a directory nobody could see. It answers from frontend/data/students.json now, and this is
 * the file proving that answer is a real one:
 *
 *   1. the shipped file is exactly what scripts/build/students-demo.js produces, so it cannot
 *      drift from the people it describes or from the codec that packs them;
 *   2. every row decodes with the real codec, and the row's own fields are that payload's summary -
 *      a card and the profile it opens cannot disagree about a name or a count;
 *   3. the count the page prints is the number of people the file actually contains, and the
 *      sentence for the demo does not borrow the sentence for students who chose to publish;
 *   4. a file of the wrong shape is a failed read, not an empty directory - the page has one
 *      sentence for each and this checks it keeps them apart;
 *   5. the page loads the codec before the module that uses it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = require('../paths').ROOT;
const SHARE = require('../../frontend/js/profile-share');
const DIR = require('../../frontend/js/students-directory');
const BUILDER = require('../../scripts/build/students-demo');

const FILE = path.join(ROOT, 'frontend', 'data', 'students.json');
const shipped = () => fs.readFileSync(FILE, 'utf8');
const doc = () => JSON.parse(shipped());

test('the shipped file is what the builder produces', () => {
  assert.ok(fs.existsSync(FILE), 'frontend/data/students.json is missing: run node scripts/build/students-demo.js');
  assert.strictEqual(shipped(), BUILDER.text(BUILDER.build()), 'students.json has drifted from scripts/build/students-demo.js');
});

test('every row decodes, and the row is its own payload\'s summary', () => {
  const file = doc();
  assert.strictEqual(file.demo, true, 'the file does not say it is the demo directory');
  assert.ok(file.profiles.length >= 2, 'a demo directory of one person is not a directory');
  assert.strictEqual(file.published, file.profiles.length, 'the count in the file is not the number of people in it');
  assert.strictEqual(file.count, file.profiles.length, 'the file\'s count is not the number of people in it');

  const ids = new Set();
  for (const row of file.profiles) {
    assert.ok(!ids.has(row.id), `two rows share the id ${row.id}`);
    ids.add(row.id);
    const back = SHARE.decode(row.payload);
    assert.strictEqual(back.ok, true, `${row.name} carries a payload the codec cannot read`);
    const derived = SHARE.summary(row.id, row.payload, row.publishedAt);
    for (const key of ['name', 'department', 'faculty', 'country', 'track', 'steps', 'done', 'achievements', 'certificates', 'courses', 'links', 'photo', 'publishedAt']) {
      assert.deepStrictEqual(row[key], derived[key], `${row.name}: the card's ${key} disagrees with the profile it opens`);
    }
    assert.ok(row.name && row.department && row.country, `${row.id} is missing a field a directory row draws`);
    assert.match(row.payload, /^[A-Za-z0-9_-]+$/, `${row.id}'s payload would not survive a URL fragment unchanged`);
  }
});

test('the count the page prints is the number of people in the file', () => {
  const file = doc();
  const dir = DIR.directoryOf(file);
  assert.strictEqual(dir.ok, true);
  assert.strictEqual(dir.demo, true);
  assert.strictEqual(dir.rows.length, file.profiles.length);
  const line = DIR.demoCountLine(dir.rows.length);
  assert.match(line, new RegExp(`^${file.profiles.length} demo profiles`), `the count line reads "${line}"`);
  // The demo sentence must not claim these people published: they are the accounts that ship with
  // the demo, and the sentence above the API's list is the one that says a student chose to.
  assert.match(DIR.demoLede(), /demo accounts/i);
  assert.doesNotMatch(DIR.demoLede(), /chose to publish/i);
  assert.doesNotMatch(line, /has published a profile/i);
});

test('a file of the wrong shape is a failed read, not an empty directory', () => {
  assert.strictEqual(DIR.directoryOf(null).ok, false);
  assert.strictEqual(DIR.directoryOf({}).ok, false, 'a document with no profiles list was read as an empty directory');
  assert.strictEqual(DIR.directoryOf({ profiles: 'six' }).ok, false);
  assert.strictEqual(DIR.directoryOf([]).ok, false);
  // An honest empty file is still a readable file: it says the demo ships nobody, not that the
  // page failed. The two sentences are different and the page keeps them apart.
  const emptyDir = DIR.directoryOf({ demo: true, profiles: [] });
  assert.strictEqual(emptyDir.ok, true);
  assert.strictEqual(emptyDir.rows.length, 0);
  assert.match(DIR.demoCountLine(0), /No demo profile ships/i);
  // And a failed read does not get to keep the sentence that says who is in the list.
  assert.doesNotMatch(DIR.failedLede(), /chose to publish/i);
  assert.match(DIR.failedLede(), /could not be read/i);
});

test('the directory page loads the codec before the module that uses it', () => {
  const html = fs.readFileSync(path.join(ROOT, 'frontend', 'pages', 'students.html'), 'utf8');
  const codecAt = html.indexOf('<script src="../js/profile-share.js"');
  const moduleAt = html.indexOf('<script src="../js/students-directory.js"');
  assert.ok(codecAt > 0, 'students.html does not load the profile codec');
  assert.ok(moduleAt > codecAt, 'students.html loads students-directory.js before profile-share.js');
  assert.match(html, /id="sd-lede"/, 'students.html has no lede for the demo sentence to replace');
  assert.match(html, /id="sd-count"/);
  assert.match(html, /id="sd-list"/);
});

/* The reader asked for controls instead of a paragraph, so the directory carries the two controls a
 * directory of people is narrowed by - a region and a type - and each is built from the rows the
 * page read rather than from a vocabulary shipped beside them. */
test('the directory narrows by name, by region and by type', () => {
  const rows = doc().profiles;

  const byName = rows.filter((p) => DIR.matchesFilters(p, { q: 'mariam' }));
  assert.strictEqual(byName.length, 1, 'a name in the directory did not narrow the list to that person');
  assert.strictEqual(DIR.matchesFilters(byName[0], { q: 'mariam', region: DIR.regionOf(byName[0]) }), true,
    'a row was dropped by its own region');
  assert.strictEqual(DIR.matchesFilters(byName[0], { region: 'Atlantis' }), false,
    'a region nobody is in did not narrow the list');

  const types = DIR.optionsFor(rows, DIR.typeOf);
  assert.ok(types.length >= 2, 'the demo directory holds one field of study, so the type control cannot narrow anything');
  const total = types.reduce((t, o) => t + o.count, 0);
  assert.strictEqual(total, rows.length, 'the type counts do not add up to the rows on the page');
  for (const option of types) {
    assert.strictEqual(rows.filter((p) => DIR.matchesFilters(p, { type: option.value })).length, option.count,
      `the count beside ${option.value} is not the rows that filter leaves`);
  }

  // One value is not a choice. The demo rows are all in one country, so the region control is not
  // drawn there - and the same rule draws it the moment a second country is in the list.
  assert.strictEqual(DIR.optionsFor(rows, DIR.regionOf).length, 1,
    'the demo directory now holds more than one country: the region control is drawn and this test should say so');
  const withTwo = rows.concat([{ name: 'Sam Reyes', country: 'Spain', faculty: 'design' }]);
  assert.strictEqual(DIR.optionsFor(withTwo, DIR.regionOf).length, 2, 'a second country did not produce a second option');

  // The count line says which controls narrowed it, so a short list never reads as a short directory.
  const line = DIR.filterCountLine(1, rows.length, { q: '', region: '', type: types[0].value },
    DIR.demoCountLine, 'No demo profile matches');
  assert.match(line, /^1 of \d+ match /, `the filtered count line reads "${line}"`);
  assert.match(line, new RegExp(types[0].value.split('-')[0]), 'the count line does not name the type that narrowed it');
  assert.match(DIR.filterCountLine(0, rows.length, { q: 'zzz' }, DIR.demoCountLine, 'No demo profile matches'),
    /^No demo profile matches/);

  // No control touched: the sentence is the unfiltered one, not a filtered line with nothing in it.
  assert.strictEqual(DIR.filterCountLine(rows.length, rows.length, { q: '', region: '', type: '' }, DIR.demoCountLine, ''),
    DIR.demoCountLine(rows.length));

  // The lede is one line now, not a paragraph: one sentence, and a short one.
  const lede = DIR.demoLede();
  assert.ok(lede.length <= 90, `the lede is ${lede.length} characters: a paragraph, not a line`);
  assert.strictEqual(lede.replace(/[^.]/g, '').length, 1, `the lede carries more than one sentence: "${lede}"`);
  assert.ok(DIR.serverFailedLede(502).length <= 120, 'the fallback lede is still a paragraph');

  const html = fs.readFileSync(path.join(ROOT, 'frontend', 'pages', 'students.html'), 'utf8');
  assert.ok(/id="sd-region"/.test(html), 'students.html has no region control');
  assert.ok(/id="sd-type"/.test(html), 'students.html has no type control');
  assert.ok(/id="sd-region-wrap" hidden/.test(html), 'the region control starts hidden: it is drawn only when it can narrow');
  assert.ok(/id="sd-type-wrap" hidden/.test(html), 'the type control starts hidden: it is drawn only when it can narrow');
});
