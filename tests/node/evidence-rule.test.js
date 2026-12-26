'use strict';
/**
 * One rule for "does this record carry evidence", and one for "is that link the issuer's own page".
 *
 * The achievements page used to decide the second question in the browser by matching URL shapes,
 * and GET /badges decided the first in SQL. Two rules for one word is how one account reads two
 * numbers on two pages, so both live in backend/lib/evidence.js now and the payloads carry the
 * answer instead of the page inferring it.
 *
 * Nothing about the meaning changed: `present` is the badge's rule (a link or a kept file) and
 * `issuer_checked` is the browser's rule (one of five issuers' certificate URLs), moved as it was.
 */
const test = require('node:test');
const assert = require('node:assert');

const { evidenceOf, issuerOf } = require('../../backend/lib/evidence');

test('a link on its own is evidence, and a file on its own is evidence', () => {
  const link = evidenceOf({ evidenceType: 'link', evidenceUrl: 'https://example.com/cert/1' });
  assert.deepStrictEqual([link.kind, link.present, link.issuer_checked], ['link', true, false]);
  const file = evidenceOf({ evidenceType: 'file', fileName: 'certificate.pdf' });
  assert.deepStrictEqual([file.kind, file.present, file.issuer_checked], ['file', true, false]);
  const both = evidenceOf({ evidenceType: 'link', evidenceUrl: 'https://example.com/c', fileName: 'c.pdf' });
  assert.strictEqual(both.kind, 'both');
});

test('a typed line with nothing behind it is not evidence', () => {
  const none = evidenceOf({ evidenceType: 'none', evidenceUrl: '', fileName: null });
  assert.deepStrictEqual([none.kind, none.present, none.issuer_checked], ['none', false, false]);
  /* evidence_type says 'link' but no URL was stored: the record holds no link */
  assert.strictEqual(evidenceOf({ evidenceType: 'link', evidenceUrl: '   ' }).present, false);
});

test('an issuer certificate page is recognised, and the card is told what to call it', () => {
  const coursera = evidenceOf({ evidenceType: 'link', evidenceUrl: 'https://www.coursera.org/verify/AB12CD34EF' });
  assert.strictEqual(coursera.issuer_checked, true);
  assert.strictEqual(coursera.issuer, 'Coursera');
  assert.strictEqual(coursera.issuer_page, 'a Coursera verification page');

  const credly = issuerOf('https://www.credly.com/badges/8f3a1c2e-1111-2222-3333-444455556666');
  assert.strictEqual(credly.name, 'Credly');
  assert.strictEqual(issuerOf('https://courses.edx.org/certificates/abc123').name, 'edX');
  assert.strictEqual(issuerOf('https://cs50.harvard.edu/certificates/abc123').name, 'CS50');
  assert.strictEqual(issuerOf('https://www.freecodecamp.org/certification/ana/js-algorithms').name, 'freeCodeCamp');
});

test('a look-alike address is not the issuer', () => {
  assert.strictEqual(issuerOf('https://coursera.org.evil.example/verify/AB12CD34EF'), null);
  assert.strictEqual(issuerOf('http://www.coursera.org/verify/AB12CD34EF'), null, 'the issuer serves it over https');
  assert.strictEqual(issuerOf('https://www.coursera.org/about'), null, 'not a certificate page');
});
