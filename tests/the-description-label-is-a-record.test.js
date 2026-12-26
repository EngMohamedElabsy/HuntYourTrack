'use strict';
/*
 * The description label is a record, and the marker is not proof of anything on its own.
 *
 * On 26 December seven rows on main carried descriptionSource "excerpt" with text that does not end
 * in the truncation marker - coursera-5F7kgKkpEeywagovoAKHOQ ends "with Cloud Pub/Sub ." - and the
 * enrichment script called all seven drift. Their label was true: each is an excerpt cut inside an
 * <A HREF="..."> tag, and the marker went with the tag when the tag was stripped off the end. A rule
 * that recomputes the label from the text cannot see that, and it called correct rows wrong.
 *
 * The seed had already decided the question in its own words ("the row's own record beats a label
 * inferred from the shape of the text"), and the projection had not learned it. One rule now, in
 * backend/lib/course-enrichment.js, asked by the seed, by the projection and by the replay that
 * reports drift - and these tests hold it: a row with a label keeps it, a row without one gets the
 * marker's answer, and a correction outranks both.
 */
const test = require('node:test');
const assert = require('node:assert');

const { descriptionSourceForRow, descriptionSourceFor } = require('../backend/lib/course-enrichment');
const { projectShipped } = require('../scripts/enrichment/apply-course-enrichment');

const entryWithPage = { id: 'x', fields: { description: { value: 'The text the page published.', url: 'https://example.org/x' } } };

test('a row carrying a label keeps it, whatever the text looks like', () => {
  /* the shape of the seven: a complete-looking sentence with no marker, labelled excerpt */
  const excerpt = 'This is a self-paced lab that takes place in the Google Cloud console. Watch the short video Simplify Event Driven Processing with Cloud Pub/Sub .';
  const source = descriptionSourceForRow({ own: 'excerpt', excerpt });
  assert.strictEqual(source, 'excerpt', 'the row records where its text came from; the text cannot unsay it');
  assert.strictEqual(descriptionSourceFor(null, excerpt), null, 'and the marker rule on its own would say null, which is the fault');
});

test('a row with no label gets one from the rule', () => {
  assert.strictEqual(descriptionSourceForRow({ excerpt: 'A description that was cut here\u2026' }), 'excerpt');
  assert.strictEqual(descriptionSourceForRow({ entry: entryWithPage, excerpt: 'Anything at all' }), 'page');
  assert.strictEqual(descriptionSourceForRow({ excerpt: 'A complete sentence.' }), null);
});

test('a correction outranks the row and the text, because it is a decision', () => {
  assert.strictEqual(descriptionSourceForRow({ correction: { descriptionSource: 'page' }, own: 'excerpt', excerpt: 'A sentence.' }), 'page');
  assert.strictEqual(descriptionSourceForRow({ correction: { descriptionSource: '' }, own: 'excerpt', excerpt: 'A sentence.' }), 'excerpt', 'an empty correction decides nothing');
});

test('the projection keeps the label the row carries rather than overwriting it', () => {
  const row = {
    id: 'coursera-a-row-whose-text-no-longer-proves-its-label',
    title: 'A course',
    provider: 'Coursera',
    enrollmentUrl: 'https://www.coursera.org/learn/a-course',
    description: 'A description cut inside a link whose marker went with the tag .',
    descriptionSource: 'excerpt',
  };
  const projected = projectShipped(row, null, {});
  assert.strictEqual(projected.descriptionSource, 'excerpt', 'the shipped copy keeps the label');
  assert.ok(projected.description.length <= 300, 'and the description is still the card excerpt');
});

test('and the projection still labels a row that carries none', () => {
  const row = { id: 'coursera-unlabelled', title: 'A course', provider: 'Coursera', enrollmentUrl: 'https://x/y', description: 'A complete sentence.' };
  assert.strictEqual(projectShipped(row, null, {}).descriptionSource, undefined, 'no marker, no fact, no label');
  const cut = Object.assign({}, row, { description: 'A description that was cut here\u2026' });
  assert.strictEqual(projectShipped(cut, null, {}).descriptionSource, 'excerpt', 'a cut row is labelled excerpt');
});
