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

const ROOT = path.join(__dirname, '..');
const SHARE = require('../frontend/js/profile-share');
const DIR = require('../frontend/js/students-directory');
const BUILDER = require('../scripts/build/students-demo');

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
