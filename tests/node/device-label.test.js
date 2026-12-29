'use strict';
/**
 * Who is calling: a script is a fact, not a parse failure.
 *
 * 1. A script signing in is a fact about the caller, not a failure to parse a browser string.
 *    `describe()` answered "Unknown device" for a `node` user agent, which reads as "the panel could
 *    not work it out" when the panel worked it out perfectly. Non-browser clients now say "API
 *    client"; "Unknown device" stays for an agent that looks like a browser and cannot be read.
 *    Measured: the throwaway's session list read "API client" for its node sign-in.
 *
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = require('../paths').ROOT;
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { describe } = require('../../backend/lib/devices');

test('a browser agent still reads as browser on platform', () => {
  const chrome = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
  assert.equal(describe(chrome).label, 'Chrome on Linux');
});

test('a script signing in says API client, not Unknown device', () => {
  assert.equal(describe('node').label, 'API client');
  assert.equal(describe('undici').label, 'API client');
  assert.equal(describe('python-requests/2.31.0').label, 'API client');
});

test('an agent that looks like a browser and cannot be read is still Unknown device', () => {
  assert.equal(describe('Mozilla/5.0 (X11; BeOS) SomethingWeird/1.0').label, 'Unknown device');
  assert.equal(describe('').label, 'Unknown device');
});


