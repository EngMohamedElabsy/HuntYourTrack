'use strict';
/*
 * Two controls that named the wrong thing, held shut here.
 *
 * The dock's sheet lists every destination with a control that takes it off the dock. That control
 * drew a bin - lid, handle, body - and was called "Remove Home". Nothing is deleted: the key goes on
 * a `removed` list in localStorage and Restore puts the destination back where the model had it. On
 * a list of Home, Courses and Jobs a bin says the page is gone, so the glyph is a minus and the name
 * says what the press does.
 *
 * The flip cards carry one control per face. On the back, the press turns the card back to the
 * front; the back's control was named "Turn the card over", which describes the direction the card
 * has already taken. Three renderers draw that card - the catalogue's course card, the jobs board's
 * posting card and the for-you card - so all three are asserted, not the one that was noticed.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', '..', p), 'utf8');

test('the dock takes a destination off, and neither the glyph nor the name says it deletes it', () => {
  const dock = read('frontend/js/dock.js');
  const icon = dock.match(/var REMOVE_ICON = '([^']*)';/);
  assert.ok(icon, 'REMOVE_ICON is declared');
  const svg = icon[1];
  /* a bin: the lid across the top, the handle above it, the tapered body under it */
  assert.ok(!/M4 7h16/.test(svg), 'the bin lid is gone');
  assert.ok(!/M9 7V5h6v2/.test(svg), 'the bin handle is gone');
  assert.ok(/M8 12h8/.test(svg), 'the glyph is a dash');
  /* both places the control is drawn: on the dock, and pinned */
  const labels = dock.match(/aria-label="Remove ' \+ label \+ ' from the dock"/g) || [];
  assert.equal(labels.length, 2, 'both remove controls name the dock');
  assert.ok(!/aria-label="Remove ' \+ label \+ '"/.test(dock), 'no control stops at "Remove <name>"');
});

test('the back of a card turns it back, and says so on all three card renderers', () => {
  for (const file of ['frontend/js/catalog-store.js', 'frontend/js/jobs.js', 'frontend/js/for-you.js']) {
    const src = read(file);
    assert.ok(!/title="Turn the card over"/.test(src), `${file}: no back control named "Turn the card over"`);
    assert.ok(!/title="Flip back"/.test(src), `${file}: no back control named "Flip back"`);
    assert.ok(/title="Turn the card back to the front"/.test(src), `${file}: the back control names the direction`);
    assert.ok(/aria-label="Turn the card back to the front"/.test(src), `${file}: and the name a reader hears`);
  }
});

test('the front of a card still says what it opens', () => {
  const catalogue = read('frontend/js/catalog-store.js');
  assert.ok(/aria-label="Turn the card over for the rest of its facts"/.test(catalogue),
    'the front keeps its own name: the back is the rest of the facts');
  const forYou = read('frontend/js/for-you.js');
  assert.ok(/title="Turn the card over for more facts"/.test(forYou), 'the for-you card front keeps its name');
});
