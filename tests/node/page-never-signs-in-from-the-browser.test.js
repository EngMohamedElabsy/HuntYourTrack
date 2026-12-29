'use strict';
/*
 * A page the app served must never answer a sign-in from the browser.
 *
 * api-config.js asks its own origin one question on load (GET /api/v1/ping) and, when that failed,
 * the page used to fall through to local-api.js: sign-in, saves and applications answered out of
 * localStorage. The person signed in, the page said it worked, and nothing reached the server or
 * MySQL. On a machine where the probe failed once - the server still migrating, the page opened
 * from disk, a proxy in the way - that is indistinguishable from a working site.
 *
 * The rule now: the demo is only for a page that never had a server to ask. A page served over
 * http whose probe failed says so, with the address it tried, and signs nobody in.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', file), 'utf8');
const API_CONFIG = read('js/api-config.js');
const LOCAL_API = read('js/local-api.js');
const API_REQUIRED = read('js/api-required.js');

/** A page, with a hand-made window, and a probe that answers the way the caller says. */
function page({ href = 'http://127.0.0.1:3000/pages/auth.html', probeStatus = 0 } = {}) {
  const store = new Map();
  const storage = () => ({
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  });
  const element = () => ({
    style: {}, dataset: {}, hidden: false,
    setAttribute() {}, append() {}, appendChild() {}, remove() {}, addEventListener() {},
    classList: { add() {}, remove() {} },
    insertBefore() {},
  });
  const document = {
    readyState: 'loading',
    hidden: false,
    addEventListener() {},
    getElementById: () => null,
    querySelectorAll: () => [],
    createElement: element,
    head: element(),
    documentElement: element(),
    body: element(),
  };
  const window = {
    document,
    location: new URL(href),
    localStorage: storage(),
    sessionStorage: storage(),
    navigator: { userAgent: 'node' },
    console,
    /* The retry timers are real in a browser and proved there; here they would only hold the test
       process open for the length of the backoff, so this window keeps them and never fires them. */
    setTimeout: () => 0,
    clearTimeout: () => {},
    addEventListener() {},
    matchMedia: () => ({ matches: false }),
    URL,
    URLSearchParams,
    TextEncoder,
    crypto: { getRandomValues: (a) => a, subtle: {} },
    XMLHttpRequest: class {
      open(method, url) { this.url = url; }
      send() { this.status = probeStatus; if (typeof this.onload === 'function') this.onload(); }
    },
    fetch: async () => ({ ok: false, status: 0, json: async () => ({}), text: async () => '' }),
  };
  window.window = window;
  return { window, store, context: vm.createContext(window) };
}

const run = (context, source) => vm.runInContext(source, context);

test('a page the app served, whose probe failed, says so and signs nobody in', () => {
  const { window, context } = page({ probeStatus: 0 });
  run(context, API_CONFIG);
  assert.equal(window.HYT_API_CONFIG.apiProbe.attempted, true, 'the page asked its own origin');
  assert.equal(window.HYT_API_CONFIG.useServer, false);

  run(context, LOCAL_API);
  assert.equal(window.HYT_LOCAL_API.active(), false, 'the browser demo must stay off on the app own page');

  run(context, API_REQUIRED);
  assert.equal(window.HYT_API_REQUIRED.off(), true, 'the surfaces are unavailable, not demo-backed');
  const sentence = window.HYT_API_REQUIRED.message('Signing in');
  assert.match(sentence, /cannot reach the API at \/api\/v1\/ping/, 'the sentence names the endpoint it tried');
  assert.match(sentence, /nothing you do here is saved/i);
});

test('the probe answering keeps the real server, and no demo', () => {
  const { window, context } = page({ probeStatus: 200 });
  run(context, API_CONFIG);
  run(context, LOCAL_API);
  run(context, API_REQUIRED);
  assert.equal(window.HYT_API_CONFIG.useServer, true);
  assert.equal(window.HYT_LOCAL_API.active(), false);
  assert.equal(window.HYT_API_REQUIRED.off(), false);
});

test('a page opened from disk is still the demo, because it never had a server to ask', () => {
  const { window, context } = page({ href: 'file:///home/someone/HuntYourTrack/frontend/pages/auth.html', probeStatus: 0 });
  run(context, API_CONFIG);
  assert.equal(window.HYT_API_CONFIG.apiProbe.attempted, false, 'file:// never makes the request');
  run(context, LOCAL_API);
  assert.equal(window.HYT_LOCAL_API.active(), true, 'the demo is for exactly this page');
  run(context, API_REQUIRED);
  assert.equal(window.HYT_API_REQUIRED.demo(), true);
  assert.equal(window.HYT_API_REQUIRED.off(), false, 'the demo answers, so the surfaces are not refused');
});
