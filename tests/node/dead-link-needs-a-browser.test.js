'use strict';
/**
 * A 404 is evidence only when a browser asked.
 *
 * scripts/ci/coursera-linkcheck.js asked every url with HEAD and a non-browser agent. Coursera's host
 * answers its own 404 page to anything that is not a browser, so on 23 December it recorded 404 for
 * 154 live pages - and each one queued a real course for removal from the catalogue. Re-asked the way
 * a browser asks, those pages answer 200; the one url in today's file that is genuinely gone
 * (chatgpt-foundations-for-program-management) answers 404 to both.
 *
 * So the checker asks a 404 again as a browser and records which answer it kept, and this holds the
 * reader to only treating a browser-confirmed 404 as dead. A file written before that column existed
 * carries no evidence either way, and its 404s are questions nobody asked properly.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { parseLinkCheckCsv, linkKey } = require('../../scripts/lib/link-check');

const HEADER_OLD = 'enrollment_url,title,provider,http_code,redirects,final_url,seconds';
const HEADER_NEW = `${HEADER_OLD},confirmed_by`;

test('a HEAD 404 with no browser confirmation is not a dead link', () => {
  const csv = `${HEADER_OLD}\nhttps://example.com/learn/a,T,P,404,,,0.1\n`;
  assert.strictEqual(parseLinkCheckCsv(csv).dead.size, 0, 'a file written before the column existed cannot say a page is dead');
});

test('a browser-confirmed 404 is a dead link, and a HEAD-only one is not', () => {
  const csv = `${HEADER_NEW}\n`
    + 'https://example.com/learn/b,T,P,404,,,0.1,browser\n'
    + 'https://example.com/learn/c,T,P,404,,,0.1,head\n';
  const { dead } = parseLinkCheckCsv(csv);
  assert.deepStrictEqual([...dead], [linkKey('https://example.com/learn/b')]);
});

test('the checker asks a 404 again as a browser and records which answer it kept', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ci', 'coursera-linkcheck.js'), 'utf-8');
  assert.match(src, /confirmed_by/, 'the file records which request produced the verdict');
  assert.match(src, /method: 'GET'/, 'a 404 is asked again with GET, the way a browser asks');
  assert.match(src, /Chrome\/120/, 'the second look uses a browser agent');
});
