'use strict';
// The dashboard charts draw only what they are given: no data, no frame, no zero line.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* The page module wires one document-level click listener at load time, and reads documentElement
 * and requestAnimationFrame inside the drawing paths. None of that is what these tests are about,
 * so the fake DOM answers every call and records nothing. Before this stub, the module threw at
 * its first line of wiring and the file never reached an assertion. */
/* The palette the page would resolve from its stylesheet. The accent repeats --chart-1 on purpose:
   the module de-duplicates hues, so the stub has to give it something to de-duplicate. */
const CSS_VARS = {
  '--role-accent': 'rgb(47, 158, 143)',
  '--chart-1': 'rgb(47, 158, 143)',
  '--chart-2': 'rgb(74, 111, 165)',
  '--chart-3': 'rgb(198, 120, 66)',
  '--chart-4': 'rgb(126, 87, 194)',
  '--chart-5': 'rgb(196, 83, 110)',
};

function fakeDom() {
  const document = {
    documentElement: { style: {}, className: '', setAttribute() {}, getAttribute() { return null; } },
    addEventListener() {},
    removeEventListener() {},
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  const window = {
    document,
    /* Never called back: a test that draws a chart is not waiting for a frame, and a synchronous
       callback here would turn any animation loop into a hang. */
    requestAnimationFrame() { return 1; },
    cancelAnimationFrame() {},
    setTimeout,
    clearTimeout,
  };
  const getComputedStyle = () => ({ getPropertyValue: (name) => CSS_VARS[name] || '' });
  return { window, document, getComputedStyle };
}

const page = fakeDom();
const ctx = { window: page.window, document: page.document, getComputedStyle: page.getComputedStyle, console };
vm.createContext(ctx);
/* The colour rule set the charts ask for their field and their accent (js/dash-viz.js). The page
   loads it before the charts, so the test does too. */
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '../frontend/js/dash-viz.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '../frontend/js/dash-charts.js'), 'utf8'), ctx);
const C = ctx.window.HYT_CHARTS;

test('a ring with no total is a sentence, not a zero ring', () => {
  assert.match(C.ring({ value: 0, total: 0 }), /Nothing to plot/);
});
test('a ring draws the ratio it is given', () => {
  const html = C.ring({ value: 1156, total: 5297 });
  assert.match(html, /22%/);
});
test('a donut drops zero segments and sums to the total it prints', () => {
  const html = C.donut([{ label: 'a', value: 3 }, { label: 'b', value: 0 }, { label: 'c', value: 2 }]);
  assert.match(html, /<b>5<\/b>/);
  assert.ok(!/>b</.test(html));
});
test('columns with every value zero say so instead of drawing flat bars', () => {
  assert.match(C.columns([{ label: 'x', value: 0 }]), /Nothing to plot/);
});
test('bars scale to the largest value and print each value', () => {
  const html = C.bars([{ label: 'a', value: 50 }, { label: 'b', value: 100 }]);
  assert.match(html, /--w:50\.0%/);
  assert.match(html, /--w:100\.0%/);
});
test('no hex colour is set by the chart module', () => {
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(fs.readFileSync(path.join(__dirname, '../../frontend/js/dash-charts.js'), 'utf8')));
});

test('trend needs two real points and points the way the last step went', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'frontend/js/dash-charts.js'), 'utf8');
  const dom = fakeDom(); new Function('window', 'document', 'getComputedStyle', src)(dom.window, dom.document, dom.getComputedStyle);
  const C = dom.window.HYT_CHARTS;
  assert.match(C.trend([{ label: 'a', value: 3 }]), /Not enough real points/);
  assert.match(C.trend([{ label: 'a', value: 3 }, { label: 'b', value: 9 }]), /Last step up/);
  assert.match(C.trend([{ label: 'a', value: 9 }, { label: 'b', value: 3 }]), /Last step down/);
  assert.match(C.lollipop([{ label: 'x', value: 4 }]), /hyt-lolli/);
});

test('vocabulary recipes refuse to draw without real data', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend/js/dash-charts.js'), 'utf8');
  const dom = fakeDom(); new Function('window', 'document', 'getComputedStyle', src)(dom.window, dom.document, dom.getComputedStyle);
  const C = dom.window.HYT_CHARTS;
  assert.match(C.bullet({ value: 3 }), /no real target/);
  assert.match(C.dumbbell([{ label: 'a', before: 1 }]), /two real readings/);
  assert.match(C.stackedArea([{ label: 'a', points: [1] }]), /at least two/);
  assert.match(C.spark([{ value: 1 }, { value: 2 }]), /three real points/);
  assert.match(C.heatgrid([{ label: '2026', values: [1] }], ['J']), /two real years/);
  assert.match(C.waterfall([{ label: 'a', value: 5 }]), /two real parts/);
  assert.match(C.waterfall([{ label: 'a', value: 5 }, { label: 'b', value: 5 }]), /Total/);
});

/* A figure is absent in two different ways and the strip used to print one word for both:
   "we never looked" and "we looked and found none". The people page's strip is drawn only after
   the account list answered, so its zeros are readings - and it printed "None yet" over them,
   which is a known zero called an unknown. These hold the two apart. */
test('a zero is absence unless the figure says its zero is a reading', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend/js/dash-charts.js'), 'utf8');
  const dom = fakeDom(); new Function('window', 'document', 'getComputedStyle', src)(dom.window, dom.document, dom.getComputedStyle);
  const C = dom.window.HYT_CHARTS;

  const absent = C.strip([{ value: 3, label: 'admins' }, { value: 0, label: 'employer seats', basis: 'accounts that can publish' }]);
  assert.match(absent, /None yet/, 'a bare zero beside a live figure is absence');
  assert.match(absent, /is-empty/);

  const reading = C.strip([{ value: 0, label: 'employer seats', basis: 'accounts that can publish', zero: true }]);
  assert.match(reading, /<b>0<\/b>/, 'a zero the caller vouches for prints as a figure');
  assert.doesNotMatch(reading, /None yet/);
  assert.doesNotMatch(reading, /is-empty/);

  assert.strictEqual(C.strip([{ value: null, label: 'x', zero: true }]), '', 'no value is never a figure');
  assert.strictEqual(C.strip([{ value: 0, label: 'x' }]), '', 'a strip of nothing but absence is not drawn');
  assert.match(C.strip([{ value: 0, label: 'x', zero: true }]), /hyt-strip/, 'a strip of real zeros is drawn');
});
