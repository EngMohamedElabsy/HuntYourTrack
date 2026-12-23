'use strict';
/* The chart vocabulary is one module that every admin panel draws through. These tests hold the
 * rules the module is built on, not its pixel output:
 *   - a shape with nothing behind it returns one sentence, so the caller drops the card instead of
 *     printing an empty frame. That is the "a figure that cannot be backed does not ship" rule;
 *   - a number that reaches a reader has lost nothing on the way: no NaN, no dropped digits;
 *   - a block too small for text carries no text, and a dot never sits outside its own plot.
 * The last two are regressions from the 375px and 1440px frames: treemap tiles with numbers
 * spilling past the edge, and a scatter whose dots fell below the zero gridline.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'frontend/js/dash-vocab.js');

/* The module talks to the page only through window and document, and at load time it touches
   neither beyond being handed them. The stub answers the calls a drawing path could make. */
function load() {
  const document = {
    documentElement: { style: {}, className: '' },
    createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; },
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  const window = { document, addEventListener() {}, setTimeout, clearTimeout };
  const sandbox = { window, document, Math, Date, console, setTimeout, clearTimeout };
  vm.createContext(sandbox);
  /* The colour rule lives in js/dash-viz.js now, and the vocabulary asks it what a series
     takes. The page loads the rule set first, so the test does too. */
  const VIZ = path.join(ROOT, 'frontend/js/dash-viz.js');
  vm.runInContext(fs.readFileSync(VIZ, 'utf8'), sandbox, { filename: VIZ });
  vm.runInContext(fs.readFileSync(SRC, 'utf8'), sandbox, { filename: SRC });
  const V = window.HYT_VOCAB;
  assert.ok(V, 'dash-vocab.js publishes window.HYT_VOCAB');
  return V;
}

const V = load();

/* Every shape the module offers, called the way a panel with no data would call it. */
const SHAPES = {
  donut: () => V.donut([], {}),
  stack: () => V.stack([], {}),
  treemap: () => V.treemap([], {}),
  hbar: () => V.hbar([], {}),
  pairedCols: () => V.pairedCols([], {}),
  stackCols: () => V.stackCols([], {}),
  progress: () => V.progress([], {}),
  line: () => V.line([], {}),
  area: () => V.area([], {}),
  pareto: () => V.pareto([], {}),
  scatter: () => V.scatter([], {}),
  heat: () => V.heat([], [], {}),
  funnel: () => V.funnel([], {}),
  gauge: () => V.gauge({ value: 0, total: 0 }),
  radar: () => V.radar([], [], {}),
};

test('every shape answers a panel with no data in one sentence, not an empty frame', () => {
  for (const [name, draw] of Object.entries(SHAPES)) {
    const out = draw();
    assert.strictEqual(typeof out, 'string', name + ' returns a string');
    assert.ok(out.length > 0, name + ' says something rather than nothing');
    assert.match(out, /hyt-vempty/, name + ' returns the empty sentence');
    assert.doesNotMatch(out, /hyt-vplot|hyt-vframe|hyt-vtreemap|hyt-vgauge/, name + ' draws no frame');
  }
});

test('a sparkline with nothing to draw is nothing, because it sits inside a card that already exists', () => {
  assert.strictEqual(V.spark([]), '');
  assert.strictEqual(V.spark(null), '');
  assert.match(V.spark([1, 4, 2, 9]), /</);
});

test('a card without a body is not a card', () => {
  assert.strictEqual(V.card({ title: 'Nothing', source: 'x' }), '');
  const made = V.card({ title: 'Postings', body: '<p>x</p>', source: 'jobs-live.json "posted_date"' });
  assert.match(made, /hyt-vcard/);
  assert.match(made, /jobs-live\.json &quot;posted_date&quot;/);
  /* The source sentence is the card's subtitle when it has none, and it is the only line the card
     prints about itself: no paragraph under the plot explaining what the plot is. */
  assert.doesNotMatch(made, /Plots/);
  assert.doesNotMatch(made, /hyt-vsrc/);
});

test('a card that names its own subtitle keeps it, and nothing under the plot repeats it', () => {
  const made = V.card({
    title: 'Live postings by country',
    sub: 'The ten countries with the most postings in the board today',
    body: '<p>x</p>',
    source: 'the country each posting names, counted from the export of 15 Dec 2026'
  });
  assert.match(made, /The ten countries with the most postings/);
  assert.doesNotMatch(made, /counted from the export of 15 Dec 2026/, 'the paragraph under the plot is gone');
  assert.doesNotMatch(made, /Plots/);
});

test('a number keeps every digit it was given', () => {
  assert.strictEqual(String(V.num(10069)).replace(/\D/g, ''), '10069');
  assert.strictEqual(String(V.num(5346)).replace(/\D/g, ''), '5346');
  assert.strictEqual(String(V.num(0)), '0');
  for (const v of [V.num(1234), V.tick(2500), V.tick(1000), V.pct(1, 3).toString(), V.share(1, 3)]) {
    assert.doesNotMatch(String(v), /NaN|undefined|null/, 'a printed figure is never a placeholder');
  }
});

test('the axis top is round and the ticks climb to it from zero', () => {
  for (const max of [2500, 5346, 4574, 200, 31, 812]) {
    const ax = V.axisTicks(max);
    assert.ok(ax.top >= max, 'the top covers the data (' + max + ')');
    assert.strictEqual(ax.values[0], 0, 'the axis starts at zero');
    assert.strictEqual(ax.values[ax.values.length - 1], ax.top, 'the last tick is the top');
    for (let i = 1; i < ax.values.length; i++) {
      assert.ok(ax.values[i] > ax.values[i - 1], 'ticks only climb');
    }
  }
  assert.strictEqual(V.niceMax(0), 1, 'a zero maximum still gives a usable axis');
});

/* The old rule was six categorical hues in rotation, and it is what the board looked like: the
   same hue meant "other faculties" in one card and "with a country recorded" in the next. The
   rule is now the quiet ramp (js/dash-viz.js), and the accent is handed out once per card. */
test('a series with no colour of its own takes the quiet ramp, and the ramp wraps', () => {
  assert.strictEqual(V.hue(0), 'var(--viz-quiet-5)');
  assert.strictEqual(V.hue(4), 'var(--viz-quiet-1)');
  assert.strictEqual(V.hue(5), 'var(--viz-quiet-5)');
  assert.match(V.hue(-1), /^var\(--viz-quiet-[1-5]\)$/, 'a negative index still lands on the ramp');
});

test('one subject per card carries the accent, and the rest of the card is the field', () => {
  const segs = [{ label: 'a', value: 5 }, { label: 'b', value: 3 }, { label: 'c', value: 1 }];
  const marked = V.subject(segs);
  assert.strictEqual(marked[0].color, 'var(--viz-accent)', 'the largest part is the subject');
  assert.strictEqual(marked[1].color, 'var(--viz-quiet-4)', 'the next part takes the heaviest field step');
  assert.strictEqual(marked[2].color, 'var(--viz-quiet-3)');
  assert.strictEqual(marked.filter((s) => s.color === 'var(--viz-accent)').length, 1, 'exactly one accent');
  assert.strictEqual(segs[0].color, undefined, 'the caller\'s segments are not mutated');
  const compared = V.subject(segs, { ramp: false });
  assert.deepStrictEqual(compared.map((s) => s.color), ['var(--viz-accent)', 'var(--viz-quiet-3)', 'var(--viz-quiet-3)']);
  const none = V.subject(segs, { at: 'none' });
  assert.ok(none.every((s) => s.color !== 'var(--viz-accent)'), 'a card with no subject carries no accent');
});

test('a figure without a line saying what it counts is not printed', () => {
  assert.strictEqual(V.figure({ value: '86%' }), '');
  assert.strictEqual(V.figure(null), '');
  assert.match(V.figure({ value: '86%', label: 'universities' }), /hyt-vfigure/);
});

test('a treemap block too small for text carries none', () => {
  const out = V.treemap([
    { label: 'General', value: 3853 },
    { label: 'Programming', value: 1837 },
    { label: 'Tiny block', value: 12 },
  ], { unit: 'rows' });
  assert.match(out, /General/);
  const labels = out.match(/<b>/g) || [];
  assert.ok(labels.length < 3, 'the smallest block prints no label');
  assert.doesNotMatch(out, /<b>Tiny block<\/b>/, 'the tiny block is a colour, not a clipped word');
});

test('a scatter dot never sits outside its own plot', () => {
  const points = [];
  for (let i = 0; i < 20; i++) points.push({ x: i * 37, y: i * 11, label: 'c' + i });
  points.push({ x: 0, y: 0, label: 'origin' });
  const out = V.scatter(points, { xLabel: 'providers', yLabel: 'postings' });
  const ys = [...out.matchAll(/--y:([\d.]+)%/g)].map((m) => Number(m[1]));
  const xs = [...out.matchAll(/--x:([\d.]+)%/g)].map((m) => Number(m[1]));
  assert.ok(ys.length > 0 && xs.length > 0, 'the dots are positioned');
  for (const y of ys) assert.ok(y >= 0 && y <= 100, 'y ' + y + ' is inside the plot');
  for (const x of xs) assert.ok(x >= 0 && x <= 100, 'x ' + x + ' is inside the plot');
});

test('a gauge prints the share it was handed and refuses a ratio it cannot form', () => {
  const out = V.gauge({ value: 1156, total: 5346, unit: 'providers', label: 'of the registry has a course' });
  assert.match(out, /22%/);
  assert.match(out, /of the registry has a course/);
  assert.match(out, /1,156 of 5,346 providers/);
  assert.match(V.gauge({ value: 5, total: 0 }), /hyt-vempty/);
});

test('the admin page loads the vocabulary and the student and employer pages do not', () => {
  const admin = fs.readFileSync(path.join(ROOT, 'frontend/pages/admin.html'), 'utf8');
  assert.match(admin, /js\/dash-vocab\.js/, 'admin.html loads dash-vocab.js');
  assert.match(admin, /css\/dash-vocab\.css/, 'admin.html loads dash-vocab.css');
  for (const page of ['student.html', 'employer.html']) {
    const html = fs.readFileSync(path.join(ROOT, 'frontend/pages', page), 'utf8');
    assert.doesNotMatch(html, /dash-vocab/, page + ' keeps its own board in this patch');
  }
});

test('the admin page paints with tokens, not with hex literals', () => {
  /* The palette gallery and every theme swap depend on this page naming a token instead of a
   * colour. style:guard only reads stylesheets and <style> blocks, so the colours this page's
   * scripts write straight onto elements were never checked by anything: the role bars and the
   * status lines carried ten literal hex values between them. The one exception is the
   * theme-color meta tag, which the browser reads before any stylesheet exists and which cannot
   * take a var(). */
  const admin = fs.readFileSync(path.join(ROOT, 'frontend/pages/admin.html'), 'utf8');
  const hex = admin.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  /* No literal at all, which is the state 4dcfaf08 (#3136) left: the runtime sets the theme-color
   * meta from the palette (frontend/js/boot-loader.js, "the browser's own chrome is tinted by the
   * theme-color meta"), so the page stopped claiming a colour it did not own. The one exception this
   * test used to allow is gone because the page no longer needs it - a stronger state, not a
   * weakened assertion: a hex literal creeping back onto this page still fails here. */
  assert.deepStrictEqual(hex, [], 'the admin page names no literal colour at all');
  /* Not assert.doesNotMatch on the page string: tests/page-assert-hang.test.js refuses a whole page
     handed to an assertion, because a failing one prints the page and hangs a node 20 job. */
  assert.ok(!admin.includes('<meta name="theme-color"'), 'the runtime owns the theme-color meta, so the page must not claim one');
  assert.match(admin, /var\(--hyt-role-admin\)/, 'the role bars read the role tokens');
  assert.match(admin, /var\(--success-600\)/, 'the status lines read the semantic tokens');
});
