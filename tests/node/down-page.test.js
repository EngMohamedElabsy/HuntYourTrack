'use strict';
/**
 * A page is not an API call, and a failure says the same thing to both.
 *
 * The fault this holds: a signed-in reader who reloaded a page while MySQL was down got the JSON
 * envelope as raw text on the screen, while the same page without a session answered with a page -
 * so the person who was signed in was the one who got the wall of text. A page request now answers
 * with a page carrying the catalogue's code, sentence and fix; an API path still answers with JSON.
 */
const test = require('node:test');
const assert = require('node:assert');

const failures = require('../../backend/lib/failures');
const { downPage } = require('../../backend/lib/down-page');
const { handleError } = require('../../backend/middleware/error.middleware');

function fakeRes({ path = '/pages/student.html', accept = 'text/html' } = {}) {
  const out = { statusCode: 200, headers: {}, body: '', kind: null };
  out.req = { url: path, path, accepts: (type) => (type === 'html' ? accept.includes('html') : accept.includes(type)) };
  out.setHeader = (k, v) => { out.headers[k.toLowerCase()] = v; return out; };
  out.status = (c) => { out.statusCode = c; return out; };
  out.json = (b) => { out.body = b; out.kind = 'json'; return out; };
  out.writeHead = (code, headers) => {
    out.statusCode = code;
    for (const [k, v] of Object.entries(headers || {})) out.headers[k.toLowerCase()] = v;
    return out;
  };
  out.end = (b) => {
    out.body = b == null ? out.body : b;
    if (!out.kind) out.kind = /json/.test(String(out.headers['content-type'] || '')) ? 'json' : 'html';
    if (out.kind === 'json' && typeof out.body === 'string') { try { out.body = JSON.parse(out.body); } catch (e) { /* leave as text */ } }
    return out;
  };
  return out;
}

const dbDown = () => Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED', errno: -111 });

test('the page a reader gets names the failure the same way the JSON does', () => {
  const entry = Object.assign({ code: 'DB_UNREACHABLE' }, failures.CODES.DB_UNREACHABLE);
  const html = downPage(entry, '/pages/student.html', { showFix: true });
  assert.ok(/^<!doctype html>/i.test(html));
  assert.ok(html.includes(entry.code), 'the page carries the code');
  assert.ok(html.includes(entry.message), 'the page carries the catalogue sentence');
  assert.ok(html.includes(entry.fix.slice(0, 40).replace(/'/g, '&#39;')), 'the page carries the fix');
  assert.ok(/Try again/.test(html), 'the page offers the way out');
  assert.ok(!/at Object|node_modules|SELECT |\/home\//.test(html), 'no stack, no query, no filesystem path');
});

test('a reader is not handed the operator\'s fix on the published site', () => {
  const entry = Object.assign({ code: 'DB_UNREACHABLE' }, failures.CODES.DB_UNREACHABLE);
  const published = downPage(entry, '/pages/student.html', { showFix: false });
  assert.ok(published.includes(entry.code), 'the code stays: it is what a reader quotes to support');
  assert.ok(published.includes('503'), 'the status stays');
  assert.ok(!published.includes('DB_HOST'), 'no connection settings on a student\'s phone');
  assert.ok(!published.includes('MONGO_URI'), 'no environment names on a student\'s phone');
  assert.ok(/nothing was lost/i.test(published), 'what it means for them stays');
  assert.ok(/Try again in a few minutes/i.test(published), 'and the way out stays');
});

test('a page request answers with a page, not raw JSON', () => {
  const res = fakeRes({ path: '/pages/student.html' });
  handleError(res, dbDown());
  assert.strictEqual(res.kind, 'html', 'a page request must not get the API envelope as text');
  assert.strictEqual(res.statusCode, 503);
  assert.match(String(res.headers['content-type']), /text\/html/);
  assert.strictEqual(res.headers['retry-after'], '30');
});

test('an API path still answers with the JSON envelope', () => {
  const res = fakeRes({ path: '/api/v1/courses', accept: 'application/json' });
  handleError(res, dbDown());
  assert.strictEqual(res.kind, 'json');
  assert.strictEqual(res.statusCode, 503);
  assert.strictEqual(res.body.code, 'DB_UNREACHABLE');
  assert.ok(res.body.fix, 'the body carries the fix');
});

test('a request that accepts anything is a page when the path is a page', () => {
  const res = fakeRes({ path: '/pages/admin.html', accept: 'text/html,application/json' });
  handleError(res, dbDown());
  assert.strictEqual(res.kind, 'html');
});
