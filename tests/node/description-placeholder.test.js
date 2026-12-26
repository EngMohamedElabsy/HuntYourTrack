'use strict';
/*
 * Placeholder text, pinned at the vocabulary and the threshold it was measured at.
 *
 * The first two tests are the real cases: the lorem ipsum that shipped on a Glion row
 * (course-glion-institute-of-highe-0db61d, "Sit amet labore laboris..." twice) and the one that
 * shipped on a University of Southeastern Philippines row (course-university-of-southeaste-df3289,
 * "Lorem ipsum dolor sit amet...").
 *
 * The rest are the false-positive mode this has to survive, which is the obvious one: a classics or
 * theology course that quotes Latin is not writing lorem ipsum. A quotation fires on two or three
 * of the vocabulary's words among a sentence of real ones, which is nowhere near the share the rule
 * needs.
 */
const test = require('node:test');
const assert = require('node:assert');

const { judgePlaceholder, placeholderReason, MIN_WORDS, MIN_SHARE, MARKER_MAX_CHARS } = require('../../scripts/ingestion/lib/description-placeholder');

/* Both verbatim from database/registry/blanked-descriptions.json. */
const GLION = 'Sit amet labore laboris consequat occaecat culpa do. Sit amet labore laboris consequat occaecat culpa do.';
const USEP = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Phasellus sagittis semper tortor. Quisque non felis elementum augue ullamcorper laoreet. Nam...';

test('the lorem ipsum that shipped on the Glion row is refused', () => {
    const verdict = judgePlaceholder(GLION);
    assert.strictEqual(verdict.placeholder, true);
    assert.ok(verdict.share >= 0.9, JSON.stringify(verdict));
    assert.match(placeholderReason(verdict), /placeholder text/);
});

test('the lorem ipsum that shipped on the University of Southeastern Philippines row is refused', () => {
    const verdict = judgePlaceholder(USEP);
    assert.strictEqual(verdict.placeholder, true);
    assert.ok(verdict.distinct >= 3);
    assert.ok(verdict.share >= MIN_SHARE);
});

test('the threshold is the measured one', () => {
    assert.strictEqual(MIN_WORDS, 3);
    assert.strictEqual(MIN_SHARE, 0.4);
    assert.strictEqual(MARKER_MAX_CHARS, 80);
});

test('a course that quotes Latin is not writing lorem ipsum', () => {
    const verdict = judgePlaceholder('This course reads Virgil in Latin. Students translate "arma virumque cano, Troiae qui primus ab oris" and study the poem as a whole, with attention to metre, vocabulary and the Augustan context in which it was written.');
    assert.strictEqual(verdict.placeholder, false, JSON.stringify(verdict));
});

test('a sentence that mentions a phrase of the lorem text in passing does not fire', () => {
    const verdict = judgePlaceholder('The course examines the medieval liturgy, including the hymn whose text begins "dolor sit amet", and asks what such phrases did for a congregation that could not read Latin.');
    assert.strictEqual(verdict.placeholder, false, JSON.stringify(verdict));
    assert.ok(verdict.distinct >= 2, 'it does hit the vocabulary, and the share is what keeps it honest');
    assert.ok(verdict.share < MIN_SHARE);
});

test('a description that is nothing but a placeholder announcement is refused', () => {
    for (const text of ['The full programme description is coming soon.', 'Lorem ipsum', 'Placeholder text for this course.']) {
        assert.strictEqual(judgePlaceholder(text).placeholder, true, text);
    }
});

test('a real description that mentions a placeholder in passing does not fire', () => {
    const verdict = judgePlaceholder('This course builds a portfolio of writing for the web, from the first draft to the published page, and asks what a placeholder image does to a reader who is scanning rather than reading, with three case studies from newsrooms that got it wrong.');
    assert.strictEqual(verdict.placeholder, false, JSON.stringify(verdict));
});

test('an honest course description is not placeholder text', () => {
    const verdict = judgePlaceholder('This course covers corporate finance: capital structure, valuation, and the cost of capital, with case studies from European firms and a valuation of the student\'s own choosing.');
    assert.strictEqual(verdict.placeholder, false);
});

test('the same text gives the same verdict twice', () => {
    assert.deepStrictEqual(judgePlaceholder(USEP), judgePlaceholder(USEP));
});

test('no description at all is not placeholder text', () => {
    for (const value of ['', null, undefined]) assert.strictEqual(judgePlaceholder(value).placeholder, false);
});
