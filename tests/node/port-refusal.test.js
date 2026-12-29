'use strict';
/**
 * What a start says when the port it was given is a privileged one.
 *
 *   node --test tests/port-refusal.test.js
 *
 * The cases are the four shapes the decision can be asked: a port below 1024 refused with EACCES
 * (the one that used to print a stack trace and nothing else), the same refusal above 1024 (which
 * is a different fault and keeps the behaviour it had), a port below 1024 that is merely busy
 * (EADDRINUSE, where the start already moves to the next number), and the boundaries.
 *
 * Nothing here opens a socket or needs root: the decision is a function of the port and the error
 * code, which is why it lives in backend/lib/port-refusal.js.
 */
const test = require('node:test');
const assert = require('node:assert');

const { privilegedPortRefusal, PRIVILEGED_PORT_LIMIT } = require('../../backend/lib/port-refusal');

test('a refused port below 1024 is named, with the number and the port to use instead', () => {
  const line = privilegedPortRefusal(300, 'EACCES');
  assert.ok(line, 'a refusal below 1024 must produce a sentence');
  assert.match(line, /port 300 is below 1024/);
  assert.match(line, /needs root/);
  assert.match(line, /PORT=3000/);
});

test('port 80 and port 1 are refused the same way, each naming its own number', () => {
  assert.match(privilegedPortRefusal(80, 'EACCES'), /port 80 is below 1024/);
  assert.match(privilegedPortRefusal(1, 'EACCES'), /port 1 is below 1024/);
});

test('1023 is privileged and 1024 is not', () => {
  assert.ok(privilegedPortRefusal(PRIVILEGED_PORT_LIMIT - 1, 'EACCES'));
  assert.strictEqual(privilegedPortRefusal(PRIVILEGED_PORT_LIMIT, 'EACCES'), null);
});

test('a port the application actually uses is never read as privileged', () => {
  assert.strictEqual(privilegedPortRefusal(3000, 'EACCES'), null);
  assert.strictEqual(privilegedPortRefusal(3001, 'EACCES'), null);
});

test('a busy port keeps the fallback: only EACCES is this module business', () => {
  assert.strictEqual(privilegedPortRefusal(300, 'EADDRINUSE'), null);
  assert.strictEqual(privilegedPortRefusal(3000, 'EADDRINUSE'), null);
});

test('a port that is not a port produces no sentence', () => {
  assert.strictEqual(privilegedPortRefusal('abc', 'EACCES'), null);
  assert.strictEqual(privilegedPortRefusal(undefined, 'EACCES'), null);
  assert.strictEqual(privilegedPortRefusal(0, 'EACCES'), null);
});

test('the sentence is one line', () => {
  const line = privilegedPortRefusal(300, 'EACCES');
  assert.strictEqual(line.includes('\n'), false);
});
