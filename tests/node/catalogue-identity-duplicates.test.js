'use strict';
/**
 * One course, one row - held at both ends of the pipeline.
 *
 * On 24 December the catalogue held 1,944 pairs that agree on title, provider and enrollmentUrl and
 * differ only in id: the old harvest wrote `course-<provider>-<hash>` and the Coursera API writes its
 * own `coursera-<id>`, so one course arrived twice and every page that lists a provider's courses
 * showed it twice. The rule that folds them lives in backend/lib/catalogue-identity.js; the seed
 * applies it on the way into the database and the export refuses to publish a copy that contradicts
 * it. These tests hold the helper both of those ask, and the two call sites.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { duplicateIdentities, dedupeCatalogue } = require('../../backend/lib/catalogue-identity');

const ROOT = require('../paths').ROOT;
const row = (id, over = {}) => Object.assign({
    id,
    title: 'Building Resilient Teams',
    provider: 'Coursera',
    enrollmentUrl: 'https://www.coursera.org/learn/building-resilient-teams',
    description: 'A sentence.',
}, over);

test('two ids with one title, provider and link are one group', () => {
    const groups = duplicateIdentities([row('course-coursera-51464f'), row('coursera-CY1uqkpEEe-SdxJ_Axw1wQ')]);
    assert.deepStrictEqual(groups, [['course-coursera-51464f', 'coursera-CY1uqkpEEe-SdxJ_Axw1wQ']]);
});

test('a different link is not a duplicate, and neither is a row missing a part of the identity', () => {
    assert.deepStrictEqual(duplicateIdentities([
        row('a'),
        row('b', { enrollmentUrl: 'https://www.coursera.org/learn/another-course' }),
    ]), []);
    assert.deepStrictEqual(duplicateIdentities([row('c', { provider: '' }), row('d', { provider: '' })]), []);
});

test('a fold never loses the only description in the group', () => {
    /* Which row wins is a decision about sessions: the later start date wins, and a row with a date
       beats one without. Losing a field is not a decision, so an empty field is filled from the row
       being folded - otherwise the one group in the shipped catalogue where the older row carried
       the date would have kept an empty description and thrown the text away. */
    const old = row('course-coursera-51464f', { description: '', startDate: '2025-01-01' });
    const current = row('coursera-CY1uqkpEEe-SdxJ_Axw1wQ', { description: 'The real description of the course.' });
    const out = dedupeCatalogue([old, current]);
    assert.strictEqual(out.rows.length, 1);
    assert.match(String(out.rows[0].description), /real description/, 'the text survives whichever row wins the id');
    assert.strictEqual(out.dropped.length, 1, 'and exactly one id is named as folded');
});

test('with nothing to choose between them the newer id wins, and the shipped file loses no description', () => {
    const out = dedupeCatalogue([
        row('course-coursera-51464f', { description: '' }),
        row('coursera-CY1uqkpEEe-SdxJ_Axw1wQ', { description: 'The real description of the course.' }),
    ]);
    assert.strictEqual(out.rows[0].id, 'coursera-CY1uqkpEEe-SdxJ_Axw1wQ', 'the API id is the later one');
    assert.match(String(out.rows[0].description), /real description/);
});

test('the seed applies the rule on the way in and the export refuses a copy that breaks it', () => {
    const seed = fs.readFileSync(path.join(ROOT, 'backend/seed/seed.js'), 'utf-8');
    assert.match(seed, /dedupeCatalogue\(rows\)/, 'the seed folds the rows it is about to insert');
    const exportFile = fs.readFileSync(path.join(ROOT, 'scripts/export/frontend-data.js'), 'utf-8');
    assert.match(exportFile, /duplicateIdentities\(/, 'the export asks the same helper before writing a catalogue copy');
    assert.match(exportFile, /refusing to write \$\{name\}/, 'and refuses rather than folding in silence');
});
