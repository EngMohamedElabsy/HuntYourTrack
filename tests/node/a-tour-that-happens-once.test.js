'use strict';
/*
 * A three-step tour, once, and a way out of it.
 *
 * The owner's item: a short tour on the workspace the first time a student lands there. Three rules
 * decide it, and each is a way a first-run overlay usually fails:
 *   - it happens once. The flag is written when the tour ends OR when it is skipped, so a person who
 *     dismissed it never meets it again;
 *   - a person can leave at any step: Skip is on every card, and Escape ends it;
 *   - it does not cover the page. It is a card beside the thing it points at, not a scrim: the page
 *     behind stays readable and pressable.
 *
 *   node --test tests/a-tour-that-happens-once.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'frontend/js/site-tour.js'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'frontend/pages/student.html'), 'utf8');

function element(tag) {
  const node = {
    tagName: tag,
    className: '',
    hidden: false,
    children: [],
    listeners: {},
    attrs: {},
    style: {},
    parentNode: null,
    innerHTML: '',
    textContent: '',
    setAttribute(k, v) { node.attrs[k] = String(v); },
    getAttribute(k) { return node.attrs[k] == null ? null : node.attrs[k]; },
    addEventListener(k, fn) { node.listeners[k] = fn; },
    appendChild(child) { child.parentNode = node; node.children.push(child); return child; },
    removeChild(child) { const i = node.children.indexOf(child); if (i >= 0) node.children.splice(i, 1); child.parentNode = null; },
    querySelector(sel) {
      const want = sel.replace(/^\[|\]$/g, '').replace(/^data-/, 'data-');
      const find = (n) => {
        for (const c of n.children) {
          if (Object.prototype.hasOwnProperty.call(c.attrs, want)) return c;
          const deep = find(c);
          if (deep) return deep;
        }
        return null;
      };
      return find(node);
    },
    getBoundingClientRect() { return { top: 100, left: 100, bottom: 140, right: 300, width: 200, height: 40 }; }
  };
  return node;
}

function load(storage, hasTarget = true) {
  const body = element('body');
  const parts = {};
  const document = {
    body,
    readyState: 'complete',
    createElement: (tag) => {
      const el = element(tag);
      /* the card's own children, so the test can press its buttons */
      const count = element('p'); count.setAttribute('data-tour-count', '');
      const title = element('p'); title.setAttribute('data-tour-title', '');
      const bodyEl = element('p'); bodyEl.setAttribute('data-tour-body', '');
      const skip = element('button'); skip.setAttribute('data-tour-skip', '');
      const next = element('button'); next.setAttribute('data-tour-next', '');
      const foot = element('div'); foot.appendChild(skip); foot.appendChild(next);
      el.children.push(count, title, bodyEl, foot);
      el.attrs['data-role'] = 'card';
      parts.count = count; parts.title = title; parts.body = bodyEl; parts.skip = skip; parts.next = next;
      return el;
    },
    querySelector: (sel) => (hasTarget ? element('div') : null),
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  const sandbox = {
    console,
    document,
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); }
    },
    window: null
  };
  sandbox.window = sandbox;
  sandbox.window.addEventListener = () => {};
  sandbox.window.removeEventListener = () => {};
  sandbox.window.innerWidth = 1100;
  sandbox.window.innerHeight = 900;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox);
  return { api: sandbox.HYT_TOUR, body, parts, storage };
}

test('a first visit shows the first step, and the flag is not written yet', () => {
  const storage = {};
  const { api, body, parts } = load(storage);
  assert.equal(api.start([{ sel: '.a', title: 'One', body: 'first' }, { sel: '.b', title: 'Two', body: 'second' }]), true);
  assert.equal(body.children.length, 1, 'the card is on the page');
  assert.equal(parts.title.textContent, 'One');
  assert.equal(parts.count.textContent, '1 of 2');
  assert.equal(storage.hyt_tour_v1, undefined, 'nothing written until it ends');
});

test('Skip ends it at any step and it never comes back', () => {
  const storage = {};
  const { api, body, parts } = load(storage);
  api.start([{ sel: '.a', title: 'One', body: 'first' }, { sel: '.b', title: 'Two', body: 'second' }, { sel: '.c', title: 'Three', body: 'third' }]);
  parts.skip.listeners.click();
  assert.equal(body.children.length, 0, 'the card is gone');
  assert.equal(storage.hyt_tour_v1, 'done', 'and the flag is written');
  assert.equal(api.seen(), true);
  assert.equal(api.start([{ sel: '.a', title: 'One', body: 'first' }]), false, 'a second visit shows nothing');
});

test('stepping to the last step and pressing Done also writes the flag', () => {
  const storage = {};
  const { api, parts } = load(storage);
  api.start([{ sel: '.a', title: 'One', body: 'first' }, { sel: '.b', title: 'Two', body: 'second' }]);
  parts.next.listeners.click();
  assert.equal(parts.title.textContent, 'Two');
  assert.equal(parts.next.textContent, 'Done');
  parts.next.listeners.click();
  assert.equal(storage.hyt_tour_v1, 'done');
});

test('a step whose target is not on the page is skipped, not shown pointing at nothing', () => {
  const storage = {};
  const { api, parts } = load(storage, false);
  api.start([{ sel: '.a', title: 'One', body: 'first' }, { sel: '.b', title: 'Two', body: 'second' }]);
  /* nothing to point at anywhere: the tour ends instead of drawing a card over a hole */
  assert.equal(storage.hyt_tour_v1, 'done');
  assert.equal(parts.title.textContent, '');
});

test('the workspace page loads it and starts it once the page is up', () => {
  /* Asked of the page as a substring rather than handed to assert.match: a whole page given to an
     assertion is what hangs a node 20 job when the assertion fails, which is the rule
     tests/page-assert-hang.test.js holds and this file broke for two lines. */
  assert.ok(PAGE.includes('<script src="../js/site-tour.js"></script>'), 'the page loads the tour');
  assert.ok(PAGE.includes('window.HYT_TOUR.start(['), 'and starts it');
  assert.equal((PAGE.match(/HYT_TOUR\.start\(/g) || []).length, 1, 'one call, not one per section');
});
