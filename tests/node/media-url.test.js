'use strict';
/**
 * Reading a data URL, without a database.
 *
 * The account photo arrives as a data URL and is stored as bytes. Everything that can go wrong with
 * that happens before the store is touched: a MIME type the app does not draw, a body that is not
 * base64, a payload that decodes to nothing. None of those may reach account_media.
 *
 * The database half - a saved photo comes back from its own URL, and the account read stops
 * carrying the image - is tests/account-media-db.test.js.
 */
const test = require('node:test');
const assert = require('node:assert');

const { parseDataUrl, isDataUrl, mediaUrl, ALLOWED_MIME } = require('../../backend/lib/media');

test('a png, jpeg or webp data URL decodes to its bytes', () => {
  const bytes = Buffer.from('not really a photo, but bytes');
  for (const mime of ['image/png', 'image/jpeg', 'image/jpg', 'image/webp']) {
    const parsed = parseDataUrl(`data:${mime};base64,${bytes.toString('base64')}`);
    assert.ok(parsed, `${mime} should parse`);
    assert.ok(ALLOWED_MIME.has(parsed.mime), `${parsed.mime} is a type the app draws`);
    assert.deepStrictEqual(parsed.bytes, bytes);
  }
  assert.strictEqual(parseDataUrl('data:image/jpg;base64,' + bytes.toString('base64')).mime, 'image/jpeg');
});

test('anything that is not an image the app draws is refused', () => {
  const b64 = Buffer.from('x').toString('base64');
  for (const value of [
    `data:image/gif;base64,${b64}`,          // not a type this app stores
    `data:image/svg+xml;base64,${b64}`,      // script in a file that gets served back
    `data:text/plain;base64,${b64}`,
    `data:image/png,${b64}`,                 // not base64
    `https://example.com/photo.png`,         // a link, which the caller keeps as it is
    'data:image/png;base64,',                // decodes to nothing
    '', null, undefined,
  ]) {
    assert.strictEqual(parseDataUrl(value), null, `${value} must not parse`);
  }
});

test('a value is recognised as a data URL only when it starts with one', () => {
  assert.strictEqual(isDataUrl('data:image/png;base64,AAAA'), true);
  assert.strictEqual(isDataUrl('https://example.com/a.png'), false);
  assert.strictEqual(isDataUrl('/api/v1/media/abcdefghijklmnopqrstuv'), false);
  assert.strictEqual(isDataUrl(null), false);
});

test('a stored image is addressed by a relative URL', () => {
  assert.strictEqual(mediaUrl('abcdefghijklmnopqrstuv'), '/api/v1/media/abcdefghijklmnopqrstuv');
});
