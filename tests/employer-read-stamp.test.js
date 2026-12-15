'use strict';
/**
 * The employer's read stamp says when the figures were read, not just at what time.
 *
 *   node --test tests/employer-read-stamp.test.js
 *
 * "Updated 09:46 AM" is a claim about today. The four KPI figures and the postings strip beside
 * them are read from the server when the page opens, so a tab left open overnight, or the same
 * account on a second device, printed a clock time with no day attached to it - and the day is the
 * one thing that says how old the number is. stampTime() split the stamp at its comma and returned
 * the last part, so the day was cut off before it reached the sentence.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const page = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'pages', 'employer.html'), 'utf8');

test('the read stamp is the whole stamp, day and time', () => {
  assert.match(
    page,
    /function readStamp\(\) \{\s*return String\(postingsStamp\(\) \|\| ''\);/,
    'the line prints postingsStamp() whole instead of one part of it'
  );
  assert.ok(!/stampTime/.test(page), 'nothing splits the day off the stamp any more');
  assert.ok(!/stamp\.split\(','\)/.test(page), 'the day is no longer cut off at the comma');
});

test('both lines that stamp a figure print the whole stamp', () => {
  assert.match(page, /el\.textContent = 'Updated ' \+ readStamp\(\);/, 'the line under the KPI figures prints it');
  assert.match(
    page,
    /el\.textContent = readStamp\(\) \? 'Updated ' \+ readStamp\(\) : '';/,
    'the postings strip that counts the same rows prints it too'
  );
});

test('the stamp is the moment of the read, not a clock read at paint time', () => {
  const at = page.indexOf('function postingsStamp()');
  assert.ok(at !== -1, 'postingsStamp() is still the one source of the stamp');
  const body = page.slice(at, at + 700);
  assert.match(body, /postingsRead\.at/, 'the stamp comes from the read that filled the figures');
});
