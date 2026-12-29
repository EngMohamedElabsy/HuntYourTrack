'use strict';
/**
 * The depth guard on a saved plan.
 *
 *   node --test tests/json-depth.test.js
 *
 * A roadmap is three containers deep at most (the plan, a collection, an entry, its fields) and
 * the route refuses anything past eight. Before the guard the size check called JSON.stringify,
 * which recurses, so a payload nested a few thousand levels deep answered 500 "Maximum call stack
 * size exceeded" instead of 400. These hold the guard itself; tests/roadmap.test.js holds the
 * status codes on the route.
 */
const test = require('node:test');
const assert = require('node:assert');

const { MAX_PLAN_DEPTH, depthOf, planTooDeep } = require('../../backend/lib/json-depth');

const nest = (n) => { let o = { leaf: true }; for (let i = 0; i < n; i += 1) o = { a: o }; return o; };

test('the deepest a real plan goes is well inside the limit', () => {
  const plan = {
    ids: ['step:a:1'], track: 'web', layout: 'canvas',
    pos: { 'step:a:1': { x: 36, y: 36 } },
    notes: {}, custom: { own1: { label: 'Mine', url: '', layer: 1 } }, nums: { 'step:a:1': 1 },
    edges: [{ id: 'e1', from: 'step:a:1', to: 'step:a:1', rel: '', chain: true }],
    view: { x: 6, y: 54, k: 1 }, layers: 1, seq: 1, showNums: true,
  };
  const depth = depthOf(plan);
  assert.ok(depth <= MAX_PLAN_DEPTH, `a real plan measures ${depth}, over the limit`);
  // three containers: the plan, a collection, an entry (its fields are values, not containers)
  assert.strictEqual(depth, 3);
});

test('the limit admits the shape and refuses one level past it', () => {
  assert.strictEqual(depthOf(nest(MAX_PLAN_DEPTH - 2)), MAX_PLAN_DEPTH - 1);
  assert.ok(depthOf(nest(MAX_PLAN_DEPTH)) > MAX_PLAN_DEPTH - 1);
  assert.ok(depthOf(nest(MAX_PLAN_DEPTH + 1)) > MAX_PLAN_DEPTH);
});

test('a list counts as a level, and so does a list inside a list', () => {
  assert.strictEqual(depthOf([]), 1);
  assert.strictEqual(depthOf([[]]), 2);
  assert.strictEqual(depthOf({ a: [{ b: 1 }] }), 3);
});

test('the guard survives a payload that would break a recursive walk', () => {
  // 20,000 levels: JSON.stringify throws RangeError at this depth, which is the defect
  const deep = nest(20000);
  assert.strictEqual(depthOf(deep), 20001);
  assert.ok(depthOf(deep) > MAX_PLAN_DEPTH);
});

test('a payload that is not an object has no depth to measure', () => {
  assert.strictEqual(depthOf(null), 0);
  assert.strictEqual(depthOf('text'), 0);
  assert.strictEqual(depthOf(7), 0);
});

test('the refusal names the limit and the shape it describes', () => {
  const sentence = planTooDeep(9);
  assert.ok(sentence.indexOf(String(MAX_PLAN_DEPTH)) >= 0, 'the limit must be in the sentence');
  assert.ok(/pos or edges/.test(sentence), 'the sentence must say what a level is');
  assert.ok(/is not a plan/.test(sentence), 'the sentence must say why it was refused');
});
