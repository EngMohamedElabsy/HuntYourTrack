'use strict';
/**
 * One course, one card.
 *
 * The catalogue held 34,589 rows and 2,233 groups shared a normalised title and provider. Only one
 * of the two shapes in that number is decidable from the file:
 *
 *   1,928 extra rows sit in groups where every row shares ONE enrollmentUrl and they differ only on
 *   id, startDate, endDate, verifiedAt, enrolledCount and thumbnail - one course re-listed with a new
 *   session. Those fold.
 *   757 extra rows sit in groups whose links differ. Nothing in the file says whether that is a
 *   second session under a new link or two courses with one name, so the key does not touch them.
 *
 * The key is title + provider + link, and the field was chosen by looking at how often the
 * alternatives are empty: on this file level is empty on 88% of rows and source_url on 85%, which is
 * the same trap `region` set on the internship file.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { dedupeCatalogue, courseIdentity, normalise } = require('../../backend/lib/catalogue-identity');

const row = (id, title, provider, enrollmentUrl, startDate = '') => ({ id, title, provider, enrollmentUrl, startDate });

test('the same course, provider and link is one card', () => {
  const { rows, dropped } = dedupeCatalogue([
    row('a', 'R Programming Capstone', 'Coursera', 'https://x/course/r', '2026-01-10'),
    row('b', 'R Programming Capstone', 'Coursera', 'https://x/course/r', '2026-03-01'),
  ]);
  assert.strictEqual(rows.length, 1);
  assert.deepStrictEqual(dropped, ['a'], 'the newest session survives: the one a student can still enrol in');
  assert.strictEqual(rows[0].id, 'b');
});

test('the same title and provider under a different link is left alone', () => {
  const { rows, dropped } = dedupeCatalogue([
    row('a', 'Data Science', 'Coursera', 'https://x/course/a'),
    row('b', 'Data Science', 'Coursera', 'https://x/course/b'),
  ]);
  assert.strictEqual(rows.length, 2, 'the file cannot say whether these are two sessions or two courses');
  assert.deepStrictEqual(dropped, []);
});

test('a row with no title, provider or link is never folded: an empty key is not an identity', () => {
  const { rows } = dedupeCatalogue([
    { id: 'a', title: '', provider: '', enrollmentUrl: '' },
    { id: 'b', title: '', provider: '', enrollmentUrl: '' },
  ]);
  assert.strictEqual(rows.length, 2);
});

test('the rule applied to the committed catalogue leaves no course twice and is idempotent', () => {
  const rows = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'data', 'courses-catalog.json'), 'utf-8'));
  const once = dedupeCatalogue(rows);
  assert.deepStrictEqual(dedupeCatalogue(once.rows).rows.length, once.rows.length, 'a second pass changes nothing');
  assert.strictEqual(once.rows.length + once.dropped.length, rows.length, 'every row is either kept or named as a duplicate');
  const seen = new Map();
  for (const r of once.rows) {
    const key = courseIdentity(r);
    if (!normalise(r.title) || !normalise(r.provider || r.providerName) || !normalise(r.enrollmentUrl)) continue;
    assert.ok(!seen.has(key), `two rows still share one identity after the pass: ${r.id} and ${seen.get(key)}`);
    seen.set(key, r.id);
  }
});

test('the catalogue writer writes what the rule returns', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'backend', 'lib', 'catalogue-copies.js'), 'utf-8');
  assert.match(src, /dedupeCatalogue\(cleaned\)/, 'the writer folds duplicates before it writes');
  assert.match(src, /const rows = typeof copy\.project === 'function' \? copy\.project\(deduped\) : deduped/, 'and the copies are written from the deduped rows, or a projection of them');
});

/* The floor reads the declaration, and it must be a record rather than a permission slip: every id
 * that left the catalogue has to be declared, and every declared id has to be gone. One direction
 * alone would let a run say "these ids" while other rows vanished. */
test('the declaration is produced by the pass, with the survivor named for each folded id', () => {
  const { declarationOf } = require('../../backend/lib/catalogue-identity');
  const result = dedupeCatalogue([
    row('a', 'T', 'P', 'u', '2026-01-01'),
    row('b', 'T', 'P', 'u', '2026-03-01'),
    row('c', 'T', 'P', 'u', '2026-02-01'),
  ]);
  const doc = declarationOf(result, '2026-12-24');
  assert.strictEqual(doc.folded, '2026-12-24');
  assert.deepStrictEqual(doc.rows.map((r) => r.id).sort(), ['a', 'c']);
  assert.ok(doc.rows.every((r) => r.kept === 'b'), 'each folded id names the row that survived its group');
});

test('the floor check requires the declaration to match what disappeared, in both directions', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ci', 'data-floor.js'), 'utf-8');
  assert.match(src, /nothing declared them/, 'an undeclared loss is a failure');
  assert.match(src, /declared folded and are still in the catalogue/, 'a declared id that did not vanish is a failure too');
  assert.match(src, /checkDeclaration\(\{ root, file: path\.resolve\(dedupeFile\), currentIds \}\)/, 'and the check is handed the ids that are actually there');
});

test('a fold keeps the only row that names a country', () => {
  /* Uruguay has one course and the catalogue held it twice: the harvest's row named the country and
     had no description, the Coursera row carried the text and named the region of the world. Keeping
     the Coursera row lost the country, and country-courses.json fell to 132 keys against a floor of
     133 - one country gone from the site to remove one duplicate. */
  const { rows, dropped } = dedupeCatalogue([
    { id: 'course-universidad-ort-uruguay-ce24bb', title: 'A Programar', provider: 'Universidad ORT Uruguay', enrollmentUrl: 'https://x/course/p', region: 'Uruguay', description: '' },
    { id: 'coursera-SpWNUyTfEeWxbhIkPfddLQ', title: 'A Programar', provider: 'Universidad ORT Uruguay', enrollmentUrl: 'https://x/course/p', startDate: '2026-01-10', region: 'Latin America & Caribbean', description: 'the course text' },
  ]);
  assert.strictEqual(rows.length, 1, 'one course, one row');
  assert.deepStrictEqual(dropped, ['course-universidad-ort-uruguay-ce24bb'], 'the newer session still survives');
  assert.strictEqual(rows[0].description, 'the course text', 'and it keeps the text the dropped row never had');
  assert.strictEqual(rows[0].region, 'Uruguay', 'a country a visitor can choose is not lost to the duplicate it removed');
});

test('a country another row still names stays where the survivor put it', () => {
  /* The rows disagree on a place in 1,075 groups, nearly all of them a region of the world against a
     country that hundreds of other rows still name. Moving those would be a change to the data
     dressed up as a fix, so the fold only rescues a country it is about to delete. */
  const { rows } = dedupeCatalogue([
    { id: 'old', title: 'A Programar', provider: 'Universidad ORT Uruguay', enrollmentUrl: 'https://x/course/p', region: 'Uruguay' },
    { id: 'new', title: 'A Programar', provider: 'Universidad ORT Uruguay', enrollmentUrl: 'https://x/course/p', startDate: '2026-01-10', region: 'Latin America & Caribbean' },
    { id: 'other', title: 'Another course', provider: 'Universidad ORT Uruguay', enrollmentUrl: 'https://x/course/q', region: 'Uruguay' },
  ]);
  assert.strictEqual(rows.length, 2);
  const survivor = rows.find((r) => r.id === 'new');
  assert.strictEqual(survivor.region, 'Latin America & Caribbean', 'the country is still named by a row that survived, so the survivor is left alone');
});
