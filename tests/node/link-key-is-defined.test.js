'use strict';
/**
 * The link check's key is defined once, and every caller binds it.
 *
 * On 23 December the nightly died at "Run Multi-Provider Ingestion Pipeline" with
 * `ReferenceError: linkKey is not defined` at reverse-api-ingestion.js:960 - the ingestion asked the
 * dead-link set a question using a function that no longer existed in its scope, because the reader
 * had been rewritten and took the definition with it. The run never reached the floor gate, so the
 * one job that heals the shipped data had not completed since 15 December.
 *
 * A ReferenceError is the cheapest failure to prevent and the most expensive to diagnose from a log,
 * so this holds both halves: the reader exports the key it files urls under, and a file that calls
 * linkKey binds it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = require('../paths').ROOT;
const { linkKey, parseLinkCheckCsv } = require('../../scripts/lib/link-check');

test('the key is exported and normalises the way the sets are built', () => {
  assert.strictEqual(typeof linkKey, 'function', 'scripts/lib/link-check.js must export linkKey');
  assert.strictEqual(linkKey(' https://Example.com/Learn/X/ '), 'https://example.com/learn/x');
});

test('the dead and project sets are filed under that key', () => {
  const csv = 'enrollment_url,title,provider,http_code,redirects,final_url,seconds,confirmed_by\n'
    + 'https://Example.com/Learn/X/,T,P,404,,,0.1,browser\n'
    + 'https://example.com/learn/y,T,P,200,1,https://example.com/projects/y,0.2,head\n';
  const { dead, projects } = parseLinkCheckCsv(csv);
  assert.ok(dead.has(linkKey('https://example.com/learn/x')), 'a dead url is filed under its key');
  assert.ok(projects.has(linkKey('https://example.com/learn/y')), 'a project url is filed under its key');
});

test('a file that calls linkKey binds it', () => {
  const file = path.join(ROOT, 'scripts', 'ingestion', 'reverse-api-ingestion.js');
  const src = fs.readFileSync(file, 'utf-8');
  const calls = (src.match(/\blinkKey\s*\(/g) || []).length;
  assert.ok(calls > 0, 'the ingestion no longer asks the link check anything; update this test if that is intended');
  const bound = /(?:const|let|var)\s+linkKey\s*=/.test(src) || /linkKey[^}]*\}\s*=\s*require\(/.test(src);
  assert.ok(bound, `${calls} call(s) to linkKey in scripts/ingestion/reverse-api-ingestion.js and no binding for it: this is the ReferenceError that stopped the nightly on 23 December`);
});
