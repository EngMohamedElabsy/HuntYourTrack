'use strict';
// The dashboard charts draw only what they are given: no data, no frame, no zero line.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { window: {}, document: {}, console };
ctx.window.document = ctx.document;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../frontend/js/dash-charts.js'), 'utf8'), ctx);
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
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(fs.readFileSync(path.join(__dirname, '../frontend/js/dash-charts.js'), 'utf8')));
});

test('trend needs two real points and points the way the last step went', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'frontend/js/dash-charts.js'), 'utf8');
  const win = {}; new Function('window', 'document', src)(win, {});
  const C = win.HYT_CHARTS;
  assert.match(C.trend([{ label: 'a', value: 3 }]), /Not enough real points/);
  assert.match(C.trend([{ label: 'a', value: 3 }, { label: 'b', value: 9 }]), /Last step up/);
  assert.match(C.trend([{ label: 'a', value: 9 }, { label: 'b', value: 3 }]), /Last step down/);
  assert.match(C.lollipop([{ label: 'x', value: 4 }]), /hyt-lolli/);
});

test('vocabulary recipes refuse to draw without real data', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'frontend/js/dash-charts.js'), 'utf8');
  const win = {}; new Function('window', 'document', src)(win, {});
  const C = win.HYT_CHARTS;
  assert.match(C.bullet({ value: 3 }), /no real target/);
  assert.match(C.dumbbell([{ label: 'a', before: 1 }]), /two real readings/);
  assert.match(C.stackedArea([{ label: 'a', points: [1] }]), /at least two/);
  assert.match(C.spark([{ value: 1 }, { value: 2 }]), /three real points/);
  assert.match(C.heatgrid([{ label: '2026', values: [1] }], ['J']), /two real years/);
  assert.match(C.waterfall([{ label: 'a', value: 5 }]), /two real parts/);
  assert.match(C.waterfall([{ label: 'a', value: 5 }, { label: 'b', value: 5 }]), /Total/);
});
