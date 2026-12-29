/* Five shape buttons became one door, and the door has to hold all five.
 *
 * The toolbar carried one button per plain shape - rectangle, diamond, ellipse, line, arrow - and
 * the owner asked for them behind a single control with an arrow beside it, the way the pen next to
 * them already works. Moving a control is the change that loses things quietly: a shape left out of
 * the list, a key that arms a tool with no row behind it, or a row that says nothing at all on a
 * phone, where there is no hover to read a tooltip.
 *
 * These cases hold the three halves to each other - the row in frontend/js/roadmap-surface.js, the
 * list frontend/js/roadmap-graph.js builds from SHAPE_KINDS, and the keys that arm a shape without
 * opening the list at all. They read the files rather than a browser, because each of these is a
 * claim about markup that either is in the file or is not; the browser spec beside this one
 * (tests/roadmap-shapes-menu.spec.ts) presses the same door at 1440 and at 375.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SURFACE = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'js', 'roadmap-surface.js'), 'utf8');
const GRAPH = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'js', 'roadmap-graph.js'), 'utf8');

const SHAPES = ['rect', 'diamond', 'ellipse', 'line', 'arrow'];

/** the toolbar itself, from its opening tag to the end of its section */
function toolbar() {
  const at = SURFACE.indexOf('<section class="hyt-tools-bar"');
  assert.ok(at > -1, 'roadmap-surface.js still carries the canvas tools row');
  const end = SURFACE.indexOf('</section>', at);
  return SURFACE.slice(at, end);
}

/** an object literal's own keys, from its declaration to the closing brace */
function keysOf(source, name) {
  const at = source.indexOf('var ' + name + ' = {');
  assert.ok(at > -1, name + ' is still declared in roadmap-graph.js');
  const open = source.indexOf('{', at);
  const close = source.indexOf('};', open);
  return [...source.slice(open, close).matchAll(/([A-Za-z_$][\w$]*)\s*:/g)].map((m) => m[1]);
}

test('the toolbar carries one shapes door and none of the five shape buttons', () => {
  const row = toolbar();
  assert.strictEqual((row.match(/id="hyt-tool-shapes"/g) || []).length, 1, 'the row has exactly one shapes door');
  for (const kind of SHAPES) {
    assert.ok(!row.includes(`id="hyt-tool-${kind}"`), `the row no longer carries a button for ${kind}`);
  }
  /* the door is the pen's pattern: a caret in the corner, and the attributes that say what it opens */
  assert.match(row, /id="hyt-tool-shapes"[^>]*aria-expanded="false"/);
  assert.match(row, /id="hyt-tool-shapes"[^>]*aria-controls="hyt-shapes-sheet"/);
  assert.match(row, /id="hyt-shapes-caret"/);
});

test('the list behind the door holds the five shapes, in the order the row had them', () => {
  const kinds = GRAPH.match(/var SHAPE_KINDS = \[([^\]]*)\]/);
  assert.ok(kinds, 'SHAPE_KINDS is still the one list of plain shapes');
  assert.deepStrictEqual([...kinds[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]), SHAPES);

  /* one row per kind, built from that list, wearing the id the button used to wear - so the tool,
     its pressed state and the keys are the same object they were, only the element moved */
  assert.ok(GRAPH.includes('SHAPE_KINDS.map(function (k) {'), 'the list is built from SHAPE_KINDS');
  assert.ok(GRAPH.includes("'<button type=\"button\" id=\"hyt-tool-' + k"), 'each row carries the tool id');
  assert.ok(GRAPH.includes("d.id = 'hyt-shapes-sheet'"), 'the sheet the door names is the one that gets built');
});

test('every shape is still on its key, so the list is a shortcut and not the only way in', () => {
  const map = GRAPH.match(/\{ r: 'rect', d: 'diamond', o: 'ellipse', l: 'line', a: 'arrow' \}/);
  assert.ok(map, 'the five shape keys are still one map');
  assert.deepStrictEqual([...map[0].matchAll(/'([a-z]+)'/g)].map((m) => m[1]), SHAPES);
});

test('each row says its own name and its key, so the list reads without a tooltip', () => {
  assert.deepStrictEqual(keysOf(GRAPH, 'SHAPE_LABELS'), SHAPES);
  assert.deepStrictEqual(keysOf(GRAPH, 'SHAPE_KEYS'), SHAPES);
  assert.ok(GRAPH.includes('hyt-shapes-name'), 'a row prints the shape\'s name');
  assert.ok(GRAPH.includes('hyt-shapes-key'), 'a row prints the key that arms it');
});

test('the armed shape shows on the door instead of a fifth button lighting up', () => {
  assert.ok(GRAPH.includes('function paintShapesDoor()'), 'the door paints its own state');
  assert.ok(/svg\.innerHTML = shapeArmed \? penShapeIcon\(shapeArmed\) : shapesGlyph/.test(GRAPH),
    'the door wears the armed shape\'s glyph, and its own glyph when nothing is armed');
  const setShapeTool = GRAPH.slice(GRAPH.indexOf('function setShapeTool(kind)'), GRAPH.indexOf('function setShapeTool(kind)') + 1200);
  assert.ok(setShapeTool.includes('paintShapesDoor()'), 'arming a shape paints the door');
  assert.ok(setShapeTool.includes('if (shapeArmed) closeShapes()'), 'choosing a shape puts the list away');
});
