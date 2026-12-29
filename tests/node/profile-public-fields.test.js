'use strict';
/* A published profile carries the fields on the list and nothing else.
 *
 * The payload is an opaque blob the page builds, so before this the server could not say what a
 * public link exposed: it checked for a name and stored the rest. The list is the one the page
 * builds; the server now decides it. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { PUBLIC_FIELDS, outsideTheList, rawProfile } = require('../../backend/lib/profile-public-fields');
const SHARE = require('../../frontend/js/profile-share');

test('the list is the set the share page builds, field for field', () => {
  assert.deepStrictEqual([...PUBLIC_FIELDS].sort(), [
    'achievements', 'at', 'bio', 'certificates', 'country', 'courses', 'department', 'done',
    'faculty', 'id', 'links', 'name', 'photo', 'skills', 'steps', 'track', 'v',
  ]);
});

test('id is on the list, because the share page needs it to recognise its owner', () => {
  assert.ok(PUBLIC_FIELDS.includes('id'),
    'the share page compares the published id with the signed-in account to answer "is this mine?"; removing it hands every student the visitor view of their own page');
});

test('a profile of known fields is clean', () => {
  assert.deepStrictEqual(outsideTheList({ name: 'Sam', bio: 'hi', skills: ['sql'] }), []);
});

test('a field outside the list is named, not ignored', () => {
  assert.deepStrictEqual(outsideTheList({ name: 'Sam', email: 'sam@example.com' }), ['email']);
  assert.deepStrictEqual(outsideTheList({ name: 'Sam', cv: 'a whole document', phone: '1' }), ['cv', 'phone']);
});

test('the check reads the raw payload, not the snapshot the codec returns', () => {
  /* SHARE.decode() hands back snapshot(json), which keeps only the known fields - so a check on its
     result could never fail. The stored and served bytes are the original blob, so the list is read
     off the raw JSON. A hand-made link is exactly how an extra field would arrive. */
  const raw = (obj) => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  const good = raw({ v: 1, name: 'Sam', bio: 'hi' });
  const bad = raw({ v: 1, name: 'Sam', email: 'sam@example.com' });
  assert.deepStrictEqual(outsideTheList(rawProfile(good)), []);
  assert.deepStrictEqual(outsideTheList(rawProfile(bad)), ['email']);
  /* and the codec would have hidden it: that is why the raw read exists */
  assert.deepStrictEqual(outsideTheList(SHARE.decode(bad).profile), []);
});

test('the route asks the list before it stores the payload', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'backend', 'routes', 'profiles.api.routes.js'), 'utf8');
  assert.match(source, /outsideTheList\(PUBLIC_FIELDS\.rawProfile\(text\)\)/);
  assert.match(source, /PROFILE_FIELD_NOT_PUBLIC/);
});
