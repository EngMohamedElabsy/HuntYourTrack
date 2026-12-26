'use strict';
/* The count-up lands on the real value, refuses anything that is not one quantity, and counts a
 * figure once rather than on every redraw.
 *
 * The animation is driven by requestAnimationFrame, which a test cannot wait for, so this file
 * owns the clock: the fake window queues the frames and the test runs them, which is also how it
 * reads the middle of an animation instead of only its end.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', '../frontend/js/count-up.js'), 'utf8');

/* A page that has not started parsing yet: the module registers its DOMContentLoaded listener and
   stays out of the way, so each test drives the figure it cares about. */
function fakePage(options) {
  options = options || {};
  const frames = [];
  const document = {
    readyState: 'loading',
    addEventListener() {},
    querySelectorAll() { return []; },
    body: null,
  };
  const window = {
    document,
    setTimeout: (fn) => { frames.push(fn); return frames.length; },
    requestAnimationFrame(fn) { frames.push(fn); return frames.length; },
    matchMedia(query) {
      return { matches: Boolean(options.reduced && /prefers-reduced-motion/.test(query)) };
    },
  };
  if (options.motion) window.HYT_MOTION = { reduced: () => Boolean(options.reduced) };
  const ctx = { window, document, console };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  /* Run every queued frame, moving the clock on by `step` each time, until nothing is queued. */
  function pump(step = 100, limit = 40) {
    let at = 0;
    for (let i = 0; i < limit && frames.length; i++) {
      const batch = frames.splice(0, frames.length);
      at += step;
      batch.forEach((fn) => fn(at));
    }
  }
  return { window, document, count: window.HYT_COUNT, pump, frames };
}

function figure(text, attrs) {
  const own = Object.assign({}, attrs || {});
  return {
    nodeType: 1,
    textContent: text,
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(own, name) ? own[name] : null; },
    setAttribute(name, value) { own[name] = value; },
    removeAttribute(name) { delete own[name]; },
    hasAttribute(name) { return Object.prototype.hasOwnProperty.call(own, name); },
    matches() { return true; },
  };
}

test('a figure counts up and lands on the exact string the page rendered', () => {
  const page = fakePage();
  const el = figure('1,234');
  assert.strictEqual(page.count.animate(el), true, 'a real figure animates');
  const seen = [];
  let at = 0;
  for (let i = 0; i < 40 && page.frames.length; i++) {
    const batch = page.frames.splice(0, page.frames.length);
    at += 120;
    batch.forEach((fn) => fn(at));
    seen.push(el.textContent);
  }
  assert.strictEqual(el.textContent, '1,234', 'the last frame is the value itself');
  assert.ok(seen.some((text) => text !== '1,234'), 'the middle of the animation is not the end');
  /* Every middle frame is the same shape as the end: grouped, no lost digit. */
  seen.filter((text) => text !== '1,234').forEach((text) => assert.match(text, /^\d{1,3}(,\d{3})*$/));
});

test('a percentage keeps its mark and lands on its own number', () => {
  const page = fakePage();
  const el = figure('87%');
  page.count.animate(el);
  page.pump();
  assert.strictEqual(el.textContent, '87%');
});

test('reduced motion shows the final number at once and starts no frame', () => {
  const page = fakePage({ motion: true, reduced: true });
  const el = figure('4,510');
  assert.strictEqual(page.count.animate(el), false);
  assert.strictEqual(el.textContent, '4,510');
  assert.strictEqual(page.frames.length, 0, 'no frame is asked for');
});

test('the device preference alone is enough to skip the animation', () => {
  const page = fakePage({ reduced: true });
  const el = figure('12');
  assert.strictEqual(page.count.animate(el), false);
  assert.strictEqual(el.textContent, '12');
});

test('what is not one quantity is not a figure', () => {
  const page = fakePage();
  ['3 of 8', '3/4', '12/2026', 'CS 101', '01061730412', '\u2014', '', 'Plan 80% of 12', 'v2.1.3'].forEach((text) => {
    assert.strictEqual(page.count.parse(text), null, JSON.stringify(text) + ' is not a figure');
    const el = figure(text);
    assert.strictEqual(page.count.animate(el), false, JSON.stringify(text) + ' is left alone');
    assert.strictEqual(el.textContent, text);
  });
});

test('a year, a code and an id in a figure host are still not animated', () => {
  const page = fakePage();
  ['2026', 'CS-101', '0', '00'].forEach((text) => {
    const el = figure(text);
    assert.strictEqual(page.count.animate(el), false);
    assert.strictEqual(el.textContent, text);
  });
});

test('a figure counts once, and a redraw of the same figure does not count again', () => {
  const page = fakePage();
  const el = figure('310');
  assert.strictEqual(page.count.animate(el), true);
  page.pump();
  assert.strictEqual(el.textContent, '310');

  /* The same card is drawn again with a new value: the number is correct at once, with no tween. */
  el.textContent = '42';
  assert.strictEqual(page.count.animate(el), false, 'a settled figure does not animate again');
  assert.strictEqual(el.textContent, '42');
  assert.strictEqual(page.frames.length, 0);
});

test('a figure that asks to replay counts again when its value changed', () => {
  const page = fakePage();
  const el = figure('310', { 'data-count-replay': '' });
  page.count.animate(el);
  page.pump();
  el.textContent = '42';
  assert.strictEqual(page.count.animate(el), true);
  page.pump();
  assert.strictEqual(el.textContent, '42');
});

test('a frame writes text and nothing else', () => {
  const page = fakePage();
  const el = figure('9,876');
  page.count.animate(el);
  page.pump();
  assert.strictEqual(el.innerHTML, undefined, 'no innerHTML write');
  assert.strictEqual(el.className, undefined, 'no class churn');
});

test('a value the page writes mid-count is counted to, not overwritten by the old ending', () => {
  const page = fakePage();
  const el = figure('310');
  page.count.animate(el);
  /* Two frames in, the number is somewhere between zero and 310. */
  let at = 0;
  for (let i = 0; i < 2 && page.frames.length; i++) {
    const batch = page.frames.splice(0, page.frames.length);
    at += 150;
    batch.forEach((fn) => fn(at));
  }
  const partway = el.textContent;
  assert.notStrictEqual(partway, '310', 'the count is still running');

  /* A read lands and the figure really is 500 now. */
  el.textContent = '500';
  assert.strictEqual(page.count.animate(el), true, 'the count carries on to the new value');
  page.pump(150);
  assert.strictEqual(el.textContent, '500', 'it lands on the new value, never the stale one');
});

/* A board that redraws itself replaces its nodes. The figure in that slot has already counted, so
 * the second build must not count it again: the admin console builds its eight cards twice and the
 * figures used to run twice with it. */
function board(id, texts) {
  const kids = texts.map((text) => figure(text));
  const parent = { nodeType: 1, id, children: kids, parentNode: null };
  kids.forEach((k) => { k.parentNode = parent; });
  return { parent, kids };
}

test('a board redrawn with the same figures does not count them again', () => {
  const page = fakePage();
  const first = board('admin-kpis', ['10,063', '5,347']);
  assert.strictEqual(page.count.animate(first.kids[0]), true, 'the first build counts');
  page.pump();
  assert.strictEqual(first.kids[0].textContent, '10,063');

  const second = board('admin-kpis', ['10,063', '5,347']);
  assert.strictEqual(page.count.animate(second.kids[0]), false, 'the second build does not');
  assert.strictEqual(second.kids[0].textContent, '10,063');
  assert.strictEqual(page.frames.length, 0, 'and asks for no frame');
});

test('a figure is settled only once it holds a number, and never while it counts', () => {
  const page = fakePage();
  const el = figure('1,234');
  assert.strictEqual(el.hasAttribute('data-count-settled'), false, 'nothing yet');
  page.count.animate(el);
  assert.strictEqual(el.hasAttribute('data-count-settled'), false, 'counting, so not settled');
  assert.strictEqual(page.count.pending(), 1);
  page.pump();
  assert.strictEqual(el.hasAttribute('data-count-settled'), true, 'settled at the end');
  assert.strictEqual(page.count.pending(), 0);
});

test('a placeholder is not settled, and a zero is', () => {
  const page = fakePage();
  const placeholder = figure('\u2026');
  assert.strictEqual(page.count.animate(placeholder), false);
  assert.strictEqual(placeholder.hasAttribute('data-count-settled'), false, 'a placeholder has not counted');

  const zero = figure('0');
  assert.strictEqual(page.count.animate(zero), false, 'a zero has nothing to count up to');
  assert.strictEqual(zero.hasAttribute('data-count-settled'), true, 'but it is the final figure');
  assert.strictEqual(zero.textContent, '0');
});

test('reduced motion settles at once', () => {
  const page = fakePage({ motion: true, reduced: true });
  const el = figure('4,510');
  page.count.animate(el);
  assert.strictEqual(el.hasAttribute('data-count-settled'), true);
  assert.strictEqual(page.count.pending(), 0);
});

test('the chart module hands its count-up to this one', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '../frontend/js/dash-charts.js'), 'utf8');
  assert.match(src, /HYT_COUNT\.scan/, 'dash-charts asks the shared module to count');
  assert.doesNotMatch(src, /data-counting/, 'the old private animation loop is gone');
});
