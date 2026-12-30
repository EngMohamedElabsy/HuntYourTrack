'use strict';
/**
 * The roadmap reads the catalogue the store already holds instead of fetching it again.
 *
 * fetchCatalog has always had that fast path and it has never once been taken: it asked the
 * store for `getCatalogue`, a method the store has never had (the accessor is `getAllCourses`,
 * and `catalogueLoaded` says whether it is filled). So every roadmap load fetched
 * courses-catalog.json over a copy the page already had in memory.
 *
 * The proof is the network log, not a reading of the code: the module is mounted the way a page
 * mounts it, with a catalogue store that holds one course, and the harness counts every fetch.
 * With the fast path working the catalogue file is not requested at all.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('vm');

const ROOT = require('../paths').ROOT;

function el() {
  const node = {
    style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => null, removeAttribute() {}, appendChild() {},
    insertBefore() {}, remove() {}, addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ width: 800, height: 600, left: 0, top: 0 }),
    getContext: () => ({
      clearRect() {}, save() {}, restore() {}, setTransform() {}, beginPath() {}, moveTo() {},
      lineTo() {}, stroke() {}, fill() {}, arc() {}, closePath() {}, fillRect() {}, drawImage() {},
      measureText: () => ({ width: 10 }), setLineDash() {}, translate() {}, scale() {},
    }),
    focus() {}, blur() {}, click() {}, closest: () => null, contains: () => false,
    children: [], childNodes: [], firstChild: null, innerHTML: '', textContent: '', value: '',
    dataset: {}, offsetWidth: 0, offsetHeight: 0,
  };
  node.parentNode = { insertBefore() {}, appendChild() {}, removeChild() {} };
  return node;
}

/* The page as the roadmap finds it: no elements, so nothing draws, and a catalogue store that
   already holds a course. Every request the module makes is recorded. */
function mount(courses) {
  const asked = { urls: [], store: 0, loaded: 0 };
  const document = {
    readyState: 'complete',
    documentElement: el(), body: el(), head: el(),
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    createElement: () => el(), createElementNS: () => el(),
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
    elementFromPoint: () => null, execCommand: () => false,
  };
  const window = {
    document,
    location: { pathname: '/pages/roadmap.html', hash: '', search: '', href: 'http://example.test/pages/roadmap.html', origin: 'http://example.test' },
    addEventListener() {}, removeEventListener() {},
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => '', width: '0px', height: '0px' }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 },
    fetch: (url) => {
      asked.urls.push(String(url));
      return Promise.resolve({ ok: true, headers: { get: () => 'application/json' }, json: () => Promise.resolve([]), text: () => Promise.resolve('') });
    },
    HYT_FETCH_JSON: (url) => { asked.urls.push(String(url)); return Promise.resolve([]); },
    HYT_CATALOG: {
      getAllCourses: () => { asked.store++; return courses; },
      catalogueLoaded: () => { asked.loaded++; return true; },
      syncCatalog: () => Promise.resolve(courses),
      getCourseById: () => null,
      getFavorites: () => ({ courses: [], opportunities: [] }),
    },
    HYT_SESSION: { id: 'student-1', email: 'student@example.test', role: 'student' },
    console, Promise, Date, JSON, Math, Number, String, Object, Array, RegExp, Error, Map, Set,
    URLSearchParams, encodeURIComponent, decodeURIComponent, isFinite, parseFloat, parseInt,
    ResizeObserver: function () { this.observe = () => {}; this.disconnect = () => {}; },
    CustomEvent: function (name, opts) { this.type = name; this.detail = opts && opts.detail; },
    Event: function (name) { this.type = name; },
    AbortController: function () { this.signal = {}; this.abort = () => {}; },
    performance: { now: () => Date.now() },
    crypto: { randomUUID: () => 'uuid-test' },
    navigator: { userAgent: 'node', clipboard: { writeText: () => Promise.resolve() } },
    Blob: function () {}, FileReader: function () {}, File: function () {},
  };
  window.window = window;
  window.self = window;
  window.globalThis = window;
  const ctx = vm.createContext(window);
  for (const name of ['labels.js', 'roadmap-layers.js', 'roadmap-graph.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js', name), 'utf8'), ctx, { filename: name });
  }
  return asked;
}

test('the catalogue the store already holds is read, not fetched again', async () => {
  const courses = [{ id: 'course-1', title: 'One course', track: 'data-ai', skills: ['python'] }];
  const asked = mount(courses);
  /* boot reads the catalogue and the ladders on the same promise; both have settled by now */
  await new Promise((r) => setTimeout(r, 50));

  assert.ok(asked.loaded > 0, 'the fast path asked the store whether the catalogue is loaded');
  assert.ok(asked.store > 0, 'and read the courses it holds');
  assert.ok(asked.urls.indexOf('../data/courses-catalog.json') < 0,
    'the catalogue file was not requested: ' + JSON.stringify(asked.urls));
});
