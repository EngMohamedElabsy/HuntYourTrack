'use strict';
/**
 * Achievements: three states, one honest check, and a store that never lies about a file.
 *
 * The feature exists because a student with no CV has nowhere to say what they finished, and the
 * only thing worse than no record is a record that looks stronger than it is. So the tests here
 * are about the distinction, not about the drawing:
 *
 *   - a claim with nothing behind it, a certificate on file, and an issuer address that was
 *     checked are three different states, and the third is only reached by a URL that matches
 *     the issuer's own certificate page AND names the issuer the student typed;
 *   - the issuers this page knows are the issuers the server knows (backend/lib/completion-
 *     verification.js), so the browser cannot quietly recognise a page the server would not;
 *   - a file too large for this browser is not kept, the record says so, and the state does not
 *     rise to "certificate on file" on the strength of a file that is not there;
 *   - records are per account, and a title is escaped before it reaches the page.
 *
 *   node --test tests/achievements.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = require('../paths').ROOT;
const SOURCE = fs.readFileSync(path.join(ROOT, 'frontend/js/achievements.js'), 'utf8');
const SERVER = require('../../backend/lib/completion-verification');

function memory() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
    _data: data
  };
}

/* The page the module would draw into, reduced to the one thing these tests read back: the HTML
 * it would have written. A renderer that writes an unescaped title is the failure this catches. */
function fakeDom() {
  const written = {};
  const nodes = {
    'ach-list': {
      innerHTML: '',
      set innerHTMLValue(v) { this.innerHTML = v; },
      addEventListener() {},
      querySelectorAll() { return []; }
    }
  };
  Object.defineProperty(nodes['ach-list'], 'innerHTML', {
    get() { return written.list || ''; },
    set(v) { written.list = v; }
  });
  const document = {
    readyState: 'complete',
    addEventListener() {},
    getElementById(id) { return nodes[id] || null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement() { return { style: {}, setAttribute() {}, appendChild() {}, click() {}, remove() {} }; },
    body: { appendChild() {} }
  };
  return { document, written };
}

function load(options = {}) {
  const localStorage = options.localStorage || memory();
  const sessionStorage = options.sessionStorage || memory();
  const { document, written } = fakeDom();
  const listeners = {};
  const window = {
    localStorage,
    sessionStorage,
    document,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    dispatchEvent(event) { (listeners[event.type] || []).forEach((fn) => fn(event)); return true; },
    open() { return null; }
  };
  const sandbox = {
    window,
    document,
    URL,
    Blob,
    CustomEvent: class CustomEvent { constructor(type) { this.type = type; } },
    setTimeout,
    clearTimeout,
    console,
    atob: (s) => Buffer.from(s, 'base64').toString('binary')
  };
  sandbox.FileReader = class FileReader {
    readAsDataURL(file) {
      this.result = file && file.__dataUrl ? file.__dataUrl : '';
      setTimeout(() => { if (this.onload) this.onload(); }, 0);
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox, { filename: 'frontend/js/achievements.js' });
  return { api: window.HYT_ACHIEVEMENTS, window, written, localStorage, sessionStorage };
}

function signInAs(window, id) {
  window.localStorage.setItem('hyt_session_user', JSON.stringify({ id, email: id + '@example.test' }));
}

const COURSERA = 'https://www.coursera.org/verify/ABC123XYZ';
const CS50 = 'https://cs50.harvard.edu/certificates/abc123def';
const LARGE_FILE = { name: 'certificate.pdf', type: 'application/pdf', size: 9000000, __dataUrl: 'data:application/pdf;base64,' + 'A'.repeat(2000000) };
const SMALL_FILE = { name: 'certificate.pdf', type: 'application/pdf', size: 522, __dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK' };

test('nothing attached is a claim, a kept file is on file, and a checked issuer address is checked', async () => {
  const { api, window } = load();
  signInAs(window, 'student-1');

  const claimed = await api.add({ title: 'Best graduation project' });
  assert.strictEqual(api.stateOf(claimed.record), 'claimed');

  const attached = await api.add({ title: 'Python for Everybody', issuer: 'Coursera', file: SMALL_FILE });
  assert.strictEqual(api.stateOf(attached.record), 'attached');
  assert.strictEqual(attached.record.file.kept, true);

  const checked = await api.add({ title: 'CS50x', issuer: 'CS50', link: CS50 });
  assert.strictEqual(api.stateOf(checked.record), 'checked');
});

test('an issuer address is only checked when the link is that issuer\'s own page and the issuer agrees', () => {
  const { api } = load();
  assert.strictEqual(api.checkLink(COURSERA, 'Coursera').checked, true);
  assert.strictEqual(api.checkLink(COURSERA, '').checked, true, 'no issuer typed: the link names the issuer');
  assert.strictEqual(api.checkLink(COURSERA, 'University of Michigan (Coursera)').checked, true, 'a course issuer that names the platform still agrees');
  assert.strictEqual(api.checkLink(CS50, 'Harvard').checked, true, 'an alias of the issuer counts');
  const wrong = api.checkLink(CS50, 'Udemy');
  assert.strictEqual(wrong.checked, false);
  assert.strictEqual(wrong.reason, 'mismatch');
  assert.strictEqual(api.checkLink('https://drive.google.com/file/d/abc/view', 'Coursera').reason, 'unknown');
  assert.strictEqual(api.checkLink('not a link', 'Coursera').reason, 'not-a-url');
  assert.strictEqual(api.checkLink('', 'Coursera').reason, 'empty');
});

test('the issuers the browser recognises are the issuers the server recognises', () => {
  /* spread into this realm: a value made inside the vm has that realm's Array prototype,
     and deepStrictEqual reads that as a difference even when the strings are identical */
  const browser = [...load().api.ISSUERS.map((entry) => String(entry.test))];
  const server = [...SERVER.CERTIFICATE_PATTERNS.map((pattern) => String(pattern))];
  assert.deepStrictEqual(browser, server,
    'frontend/js/achievements.js and backend/lib/completion-verification.js no longer agree on which certificate addresses count');
});

test('a file too large to keep is not kept, says so, and does not raise the state', async () => {
  const { api, window } = load();
  signInAs(window, 'student-2');
  const result = await api.add({ title: 'Big certificate', issuer: 'Coursera', file: LARGE_FILE });
  assert.strictEqual(result.record.file.kept, false);
  assert.strictEqual(result.record.file.why, 'too-large');
  assert.ok(result.notes.length && /too large/i.test(result.notes[0]), 'the student is told the file was not kept');
  assert.strictEqual(api.stateOf(result.record), 'claimed');
  assert.ok(!/base64/.test(JSON.stringify(api.list())), 'the bytes are not in the record');
});

test('records belong to one account and do not follow another', async () => {
  const { api, window } = load();
  signInAs(window, 'student-a');
  await api.add({ title: 'A only' });
  signInAs(window, 'student-b');
  assert.strictEqual(api.list().length, 0);
  await api.add({ title: 'B only' });
  signInAs(window, 'student-a');
  assert.deepStrictEqual([...api.list().map((r) => r.title)], ['A only']);
});

test('the roadmap is offered only what has evidence, and never a bare claim', async () => {
  const { api, window } = load();
  signInAs(window, 'student-3');
  await api.add({ title: 'A claim' });
  await api.add({ title: 'On file', file: SMALL_FILE });
  await api.add({ title: 'Checked', issuer: 'Coursera', link: COURSERA });
  const items = [...api.roadmapItems()];
  assert.deepStrictEqual(items.map((i) => i.title).sort(), ['Checked', 'On file']);
  assert.deepStrictEqual(items.map((i) => i.proof).sort(), ['attached', 'checked']);
  items.forEach((item) => {
    assert.ok(item.id.indexOf('ach:') === 0, 'a roadmap id names the achievement it came from');
    assert.strictEqual(item.track, 'achievement');
  });
});

test('a title is escaped before it reaches the page', async () => {
  const { api, window, written } = load();
  signInAs(window, 'student-4');
  await api.add({ title: '<img src=x onerror="alert(1)">' });
  api.render();
  assert.ok(written.list.indexOf('<img') < 0, 'a title is never written as markup');
  assert.ok(written.list.indexOf('&lt;img') >= 0);
});

test('every record is kept across a reload of the same browser', async () => {
  const storage = memory();
  const first = load({ localStorage: storage });
  signInAs(first.window, 'student-5');
  await first.api.add({ title: 'Persisted', issuer: 'Coursera', link: COURSERA });
  const second = load({ localStorage: storage });
  signInAs(second.window, 'student-5');
  assert.strictEqual(second.api.list().length, 1);
  assert.strictEqual(second.api.stateOf(second.api.list()[0]), 'checked');
});

test('a link that is not http or https is not kept, and the record says why', async () => {
  const { api, window } = load();
  signInAs(window, 'student-6');
  const result = await api.add({ title: 'Odd link', link: 'javascript:alert(1)' });
  assert.strictEqual(result.record.link, '');
  assert.ok(result.notes.some((n) => /http and https/.test(n)));
  assert.strictEqual(api.stateOf(result.record), 'claimed');
});
