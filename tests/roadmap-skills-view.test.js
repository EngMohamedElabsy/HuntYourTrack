'use strict';
/* The skills block's drawing, with the gate on both sides of it.
 *
 * The block is behind the same switch the course page uses (frontend/js/course-skills.js
 * skillsGroupOpen), so the page a reader opens today draws nothing. That leaves the drawing itself
 * unproved by any browser test unless a test flips the switch - and flipping the product's switch
 * for a test is how a harness ends up proving something the product does not do.
 *
 * So the switch is driven here instead: this file mounts the real roadmap-skills-view.js in a
 * context where it can answer both ways, and asserts what it draws. Closed, it draws nothing at
 * all; open, it draws one row per skill with the course and the project behind it, and the empty
 * state says how a skill gets there. The page tests keep asserting the closed state on the real
 * page, which is what a reader gets.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'frontend/js/roadmap-skills-view.js'), 'utf8');

function fakeElement(tag) {
  const node = {
    tagName: String(tag).toUpperCase(),
    className: '',
    textContent: '',
    children: [],
    attributes: {},
    appendChild(child) { this.children.push(child); return child; },
    setAttribute(name, value) { this.attributes[name] = String(value); },
  };
  return node;
}

function textOf(node) {
  if (!node) return '';
  const own = node.textContent ? String(node.textContent) : '';
  return own + (node.children || []).map(textOf).join(' ');
}

/* `open` is what the course page's own switch answers in this context. */
function mount(open) {
  const window = { document: { createElement: fakeElement } };
  window.HYT_COURSE_SKILLS = { skillsGroupOpen: () => open };
  const context = vm.createContext({ window, document: window.document });
  vm.runInContext(SOURCE, context);
  return window.HYT_ROADMAP_SKILLS_VIEW;
}

const ROWS = [
  { skill: 'Python', courseTitle: 'CS50 Web Programming with Python and JavaScript', projectName: 'Backend in three months' },
  { skill: 'SQL', courseTitle: 'CS50 Web Programming with Python and JavaScript', projectName: 'Backend in three months' },
];

test('while the course page switch is closed, the block draws nothing at all', () => {
  const view = mount(false);
  assert.strictEqual(view.open(), false, 'the view reports the switch it was given');
  assert.strictEqual(view.block(ROWS, { owner: true }), null,
    'a closed switch must draw no block, not an empty one: an empty card would read as "you have no skills"');
});

test('open, it draws one row per skill, with the course and the project behind each', () => {
  const view = mount(true);
  const node = view.block(ROWS, { owner: true });
  assert.ok(node, 'an open switch draws the block');
  const text = textOf(node);
  for (const row of ROWS) {
    assert.ok(text.includes(row.skill), 'the skill is printed as the catalogue spells it: ' + row.skill);
    assert.ok(text.includes(row.courseTitle), 'the course behind the skill is printed: ' + row.courseTitle);
  }
  assert.ok(text.includes('from your roadmap'), 'the block says where the skill came from');
  assert.ok(text.includes('Backend in three months'), 'and which project it came from');
  assert.ok(!/verified/i.test(text), 'a roadmap skill is never called verified: that word belongs to the other source');
});

test('open and empty, it says how a skill gets there rather than showing nothing', () => {
  const view = mount(true);
  const owner = textOf(view.block([], { owner: true }));
  assert.match(owner, /Mark a step done on your roadmap/, 'the owner is told what puts a skill here');
  const visitor = textOf(view.block([], { owner: false }));
  assert.match(visitor, /No roadmap skills yet/, 'a visitor is told what they are looking at');
  assert.doesNotMatch(visitor, /Mark a step done/, 'a visitor is not given the owner instructions');
});
