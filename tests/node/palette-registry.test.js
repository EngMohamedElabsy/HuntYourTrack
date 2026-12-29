'use strict';
/**
 * One palette, four lists, one set.
 *
 *   node --test tests/palette-registry.test.js
 *
 * A palette has to exist in four places to work: the registry that carries its bars and swatch, the
 * gallery's options, the `html[data-palette="..."]` block that paints the page, and the
 * `[data-pal-card="..."]` line that paints its own card. Nothing checked that the four agreed, and
 * that is how a picker can offer a palette with no styles behind it, or a stylesheet can carry a
 * palette the picker never shows. EMBER was removed for being byte-identical to DRIFT; this test is
 * what keeps the four lists honest from here.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const set = (arr) => arr.slice().sort();

/* Every stylesheet, not just system.css. Sand and Forest are painted from style.css, so a scan of
   system.css alone reported a clean set while two palettes existed in the product with no picker
   entry and no card: the same shape as a shard map that covered the suite except one file. */
function allCss() {
  const dir = path.join(root, 'frontend', 'css');
  /* Comments stripped: style.css explains a specificity fight by naming `html[data-palette="sand"]`
     in prose, and a scan that reads comments counts that sentence as a second palette block. */
  return fs.readdirSync(dir).filter((f) => f.endsWith('.css'))
    .map((f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))
    .join('\n');
}

function lists() {
  const shell = read('frontend/js/shared-shell.js');
  const css = allCss();
  const reg = shell.slice(shell.indexOf('var PALETTES = {'), shell.indexOf('var PALETTE_GROUPS'));
  /* The row used to be sliced by a character count from `gallery: true` - 400 of them, which was
     exactly enough for thirteen palettes and one short of fourteen. Adding NORTHWAVE pushed OAT
     and CHARCOAL past the end and the guard reported them missing from a list they were still
     in. A count is the wrong shape for this: the row ends where the next row begins. */
  const row = shell.slice(shell.indexOf("key: 'palette'"), shell.indexOf("{ key: 'theme'"));
  return {
    registry: set([...reg.matchAll(/'([a-z-]+)':\s*\{ name:/g)].map((m) => m[1])),
    options: set([...row.matchAll(/\['([a-z-]+)', '/g)].map((m) => m[1])),
    painted: set([...new Set([...css.matchAll(/html\[data-palette="([a-z-]+)"\]/g)].map((m) => m[1]))]),
    cards: set([...new Set([...css.matchAll(/\[data-pal-card="([a-z-]+)"\]/g)].map((m) => m[1]))])
  };
}

test('the registry, the gallery, the page blocks and the card blocks are the same set', () => {
  const l = lists();
  // "none" is the Current card: it is an option and a registry entry, and it paints nothing
  const painted = l.registry.filter((k) => k !== 'none');
  assert.deepStrictEqual(l.options, l.registry, 'the gallery offers exactly the palettes the registry defines');
  assert.deepStrictEqual(l.painted, painted, 'every palette the registry defines has a page block, and no page block is orphaned');
  assert.deepStrictEqual(l.cards, painted, 'and every one has a card block, and no card block is orphaned');
});

test('ember is gone from all four lists, and drift is still there', () => {
  const l = lists();
  for (const [name, list] of Object.entries(l)) {
    assert.ok(list.indexOf('ember') < 0, 'ember is still in the ' + name + ' list');
  }
  for (const [name, list] of Object.entries(l)) {
    assert.ok(list.indexOf('drift') > -1, 'drift is missing from the ' + name + ' list');
  }
});

test('a stored palette that no longer exists reads as Current, not as a name nothing answers', () => {
  const shell = read('frontend/js/shared-shell.js');
  assert.match(shell, /if \(out\.palette && out\.palette !== 'none' && !PALETTES\[out\.palette\]\) out\.palette = 'none';/,
    'an unknown stored palette is normalised before it reaches the page or the picker');
});
