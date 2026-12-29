'use strict';
/**
 * The palette cards are pictures, not words.
 *
 *   node --test tests/palette-picker.test.js
 *
 * Each card shows the palette's name over a strip of its own colours at the share each one paints,
 * so a person can see what they are choosing. Three things keep that honest: the widths come from
 * the bars array rather than four equal chips, every card is the same height whether it draws three
 * segments or four and whether it carries a swatch or not, and the selection is readable without
 * seeing the colour.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('the card draws its colours at the share the bars array states', () => {
  const shell = read('frontend/js/shared-shell.js');
  const fn = shell.slice(shell.indexOf('function paletteCard'), shell.indexOf('function specimenCard'));
  assert.ok(fn.length > 0, 'paletteCard is where this test looks for it');
  // the width of a segment is the percentage, and the colour is a token, never a hex
  assert.match(fn, /flex:' \+ b\[1\] \+ ' 0 0/, 'a segment is as wide as its share');
  assert.match(fn, /background:' \+ b\[0\]/, 'and paints the token the table names');
  assert.ok(!/#[0-9a-f]{6}/i.test(fn), 'no hex in the markup: the palette is defined in the stylesheet');
});

test('the name sits above the strip, and the strip is a picture', () => {
  const shell = read('frontend/js/shared-shell.js');
  const fn = shell.slice(shell.indexOf('function paletteCard'), shell.indexOf('function specimenCard'));
  // the markup is assembled in the return, so the order that matters is the concatenation order
  const ret = fn.slice(fn.indexOf('return (groupLabel'));
  assert.ok(ret.indexOf('hyt-pal-head') > -1 && ret.indexOf('+ strip') > ret.indexOf('hyt-pal-head'),
    'the name comes before the strip in the card');
  assert.match(fn, /class="hyt-pal-bar" aria-hidden="true"/, 'the strip is decorative for a screen reader');
  assert.match(fn, /hyt-pal-chip" aria-hidden="true"/, 'and so is the corner chip');
});

test('the selected card says so without relying on colour', () => {
  const shell = read('frontend/js/shared-shell.js');
  const fn = shell.slice(shell.indexOf('function paletteCard'), shell.indexOf('function specimenCard'));
  assert.match(fn, /hyt-pal-tick/, 'a tick marks the current palette, not only a coloured ring');
  assert.match(fn, /aria-checked="' \+ on \+ '"/, 'the radio state stays the machine-readable one');
  // and it is announced once: aria-checked says "selected", so a hidden word saying it again
  // would make the card read "SAGE, selected, selected"
  assert.ok(!/hyt-sr-only/.test(fn), 'the selection is not also spelled out in the name');
});

test('every card is one height, so a four-segment palette cannot shift the grid', () => {
  const css = read('frontend/css/system.css');
  assert.match(css, /\.hyt-pal-bar \{[^}]*height: 26px/, 'the strip has a fixed height');
  assert.match(css, /\.hyt-pal-note \{[^}]*height: 1rem/, 'and so does the line under it');
  assert.match(css, /\.hyt-pal-row \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/, 'two columns on a phone');
  assert.match(css, /@media \(min-width: 900px\) \{ \.hyt-pal-row \{ grid-template-columns: repeat\(4,/, 'four on a desktop');
});

/* The two defects that actually bit, guarded by arithmetic rather than by a browser. The registry
   once carried four numbers that were never a share of anything - they described a screenshot the
   palettes were drawn from - and CHARCOAL once carried the same hex twice, so its strip drew two
   colours while its page painted three. Both are cheap to check and neither needs Playwright.

   What these two tests can and cannot catch, because it matters when one of them passes on a bad
   file: the sum test passes on the old registry, and it should - those numbers did add to 100, they
   were a share of the wrong thing. Arithmetic can catch a typo. Only the measurement date in the
   label can catch a wrong subject. */
test('the figures on a card are a share of one page, and they add up', () => {
  const shell = read('frontend/js/shared-shell.js');
  const reg = shell.slice(shell.indexOf('var PALETTES = {'), shell.indexOf('var PALETTE_GROUPS'));
  const palettes = reg.split('\n').filter((l) => /name:/.test(l) && /var\(--pal-/.test(l));
  assert.ok(palettes.length >= 13, 'every palette is read, not a sample of them');
  palettes.forEach((line) => {
    const id = (line.match(/'([a-z-]+)':\s*\{ name:/) || [])[1];
    const bars = [...line.matchAll(/\['var\(--pal-(\d)\)',\s*([\d.]+)/g)];
    assert.ok(bars.length >= 3, id + ' carries at least three colours, which is the requirement');
    const sum = bars.reduce((t, b) => t + Number(b[2]), 0);
    assert.ok(Math.abs(sum - 100) <= 0.2, id + ' sums to ' + sum.toFixed(1) + ', not 100');
  });
});

test('no card draws the same colour twice', () => {
  const css = read('frontend/css/system.css');
  const blocks = [...css.matchAll(/\[data-pal-card="([a-z-]+)"\]\s*\{([^}]*)\}/g)];
  assert.ok(blocks.length >= 13, 'every card block is read');
  blocks.forEach(([, id, body]) => {
    const hexes = [...body.matchAll(/--pal-\d:\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1].toUpperCase());
    assert.ok(hexes.length >= 4, id + ' carries a ground, a card, an accent and an ink');
    assert.strictEqual(new Set(hexes).size, hexes.length, id + ' draws ' + hexes.join(' ') + ' - a repeated hex is a two-colour card');
  });
});
