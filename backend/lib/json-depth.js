'use strict';
/**
 * How deep a saved plan may nest, and why that number.
 *
 * A roadmap payload is three containers deep at most: the plan, one of its collections (pos,
 * notes, custom, nums, edges), an entry in that collection, and that entry's own fields -
 * roadmap.pos["step:x"].x is the deepest the page reads or writes. The canvas cannot draw a
 * fourth level: a box is placed by a flat coordinate and a connection joins two boxes, so there
 * is nothing below an entry's fields for a page to render.
 *
 * Eight is twice the shape the product actually uses. It leaves room for a field being added
 * inside an entry without touching this number, and it refuses a payload that is not a plan at
 * all.
 *
 * The guard exists because the route measured a payload's size with JSON.stringify, which
 * recurses: a request nested a few thousand levels deep threw RangeError inside that measurement
 * and came back as a 500 - a crash where the request was simply bad. Measured before this guard,
 * against the lite app: depth 3,000 answered 200, depth 5,000 answered 500 "Maximum call stack
 * size exceeded".
 */
const MAX_PLAN_DEPTH = 8;

/* Iterative on purpose. A depth check that recursed would run out of stack on exactly the
   payloads it exists to refuse. */
function depthOf(value) {
  if (value === null || typeof value !== 'object') return 0;
  let deepest = 0;
  const stack = [[value, 1]];
  while (stack.length) {
    const entry = stack.pop();
    const node = entry[0];
    const depth = entry[1];
    if (node === null || typeof node !== 'object') continue;
    if (depth > deepest) deepest = depth;
    const children = Array.isArray(node) ? node : Object.values(node);
    for (let i = 0; i < children.length; i += 1) stack.push([children[i], depth + 1]);
  }
  return deepest;
}

/* The sentence a client gets. It names the limit, the shape that limit describes, and why the
   payload is refused, so somebody reading a 400 knows what to send instead. */
function planTooDeep(depth) {
  return `roadmap is nested ${depth} levels deep, and a plan is at most ${MAX_PLAN_DEPTH}: the plan, a collection such as pos or edges, an entry in it, and that entry's fields. `
    + 'Nothing below an entry\'s fields is drawn, so a deeper payload is not a plan.';
}

module.exports = { MAX_PLAN_DEPTH, depthOf, planTooDeep };
