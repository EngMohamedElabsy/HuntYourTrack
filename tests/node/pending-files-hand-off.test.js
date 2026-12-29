'use strict';
/*
 * Sign-up takes each file on its own, and one file failing never takes the other with it.
 *
 * The wizard runs before there is an account, so a CV dropped on it and a photo chosen on it wait in
 * this browser (js/pending-files.js, entries 'cv' and 'photo'). Sign-up is the moment they can be
 * sent, and the two sends are separate: each takes its own entry, sends it, and puts back only its
 * own entry if its own send fails.
 *
 * What this file holds, in the order a sign-up does it:
 *   1. a CV that lands while the photo fails leaves the photo waiting and the account with no avatar;
 *   2. a photo that lands while the CV fails leaves the CV waiting;
 *   3. a student who chose no photo never reaches the profile call at all, so the account keeps no
 *      avatar rather than a broken image.
 *
 * The functions are run from auth.js itself, against a store and an API this file controls, so the
 * assertions are about the shipped code rather than about a copy of it.
 *
 *   node --test tests/pending-files-hand-off.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const AUTH = fs.readFileSync(path.join(ROOT, 'frontend/js/auth.js'), 'utf8');

/* The two functions, taken out of the file as they are written. */
function functionSource(name) {
  const at = AUTH.indexOf('async function ' + name + '(');
  assert.ok(at > 0, name + '() is in auth.js');
  const next = AUTH.indexOf('\nasync function ', at + 10);
  const rest = AUTH.indexOf('\nfunction ', at + 10);
  const ends = [next, rest].filter((n) => n > 0);
  return AUTH.slice(at, ends.length ? Math.min(...ends) : AUTH.length);
}

/* A store that behaves like js/pending-files.js: take() removes only the entry it read, save() puts
   one back under its own name. */
function storeOf(entries) {
  const held = Object.assign({}, entries);
  return {
    held,
    save(name, blob) { held[name] = { blob }; return Promise.resolve(true); },
    take(name) {
      const row = held[name] || null;
      delete held[name];
      return Promise.resolve(row);
    }
  };
}

function load({ entries, cvOk, photoOk, photoApi = true }) {
  const store = storeOf(entries);
  const calls = { profile: [], fetch: [] };
  const sandbox = {
    console,
    Promise,
    Error,
    String,
    Object,
    window: {
      sessionStorage: { getItem: () => 'token-123' },
      localStorage: { getItem: () => '' },
      HYT_PENDING_FILES: store,
      HYT_API_BASE: '/api/v1',
      HYT_PHOTO: photoApi ? { prepare: () => Promise.resolve({ account: 'data:image/jpeg;base64,AA', thumb: 'data:image/jpeg;base64,AA' }) } : undefined,
      HYT_API: {
        updateProfile(payload) {
          calls.profile.push(payload);
          return photoOk ? Promise.resolve({ avatarUrl: payload.avatarUrl }) : Promise.reject(new Error('the photo did not save'));
        }
      }
    },
    fetch: (url, opts) => {
      calls.fetch.push(url);
      return Promise.resolve(cvOk ? { ok: true, json: () => Promise.resolve({ cv: { id: 1 } }) } : { ok: false, status: 500 });
    },
    FormData: class { append() {} },
    URLSearchParams,
    setTimeout
  };
  sandbox.window.fetch = sandbox.fetch;
  vm.createContext(sandbox);
  vm.runInContext(functionSource('pushPendingCv') + '\n' + functionSource('pushPendingPhoto')
    + '\nthis.pushPendingCv = pushPendingCv; this.pushPendingPhoto = pushPendingPhoto;', sandbox);
  return { sandbox, store, calls };
}

const photo = { blob: { name: 'me.jpg', type: 'image/jpeg', size: 10 } };
const cv = { blob: { name: 'cv.pdf', type: 'application/pdf', size: 10 }, name: 'cv.pdf' };

test('a CV that lands while the photo fails leaves the photo waiting and no avatar on the account', async () => {
  const { sandbox, store, calls } = load({ entries: { cv, photo }, cvOk: true, photoOk: false });
  const landed = await sandbox.pushPendingCv();
  const avatar = await sandbox.pushPendingPhoto();
  assert.ok(landed, 'the CV landed');
  assert.equal(avatar, null, 'the photo did not');
  assert.equal(calls.profile.length, 1, 'the profile call was attempted once');
  assert.equal(store.held.cv, undefined, 'the CV is not waiting any more: it landed');
  assert.ok(store.held.photo, 'the photo is still waiting, under its own name');
});

test('a photo that lands while the CV fails leaves the CV waiting', async () => {
  const { sandbox, store, calls } = load({ entries: { cv, photo }, cvOk: false, photoOk: true });
  const landed = await sandbox.pushPendingCv();
  const avatar = await sandbox.pushPendingPhoto();
  assert.equal(landed, null, 'the CV did not land');
  assert.ok(avatar, 'the photo did');
  assert.ok(store.held.cv, 'the CV is still waiting');
  assert.equal(store.held.photo, undefined, 'the photo is not waiting any more: it landed');
  assert.equal(calls.profile[0].avatarUrl.indexOf('data:image/jpeg'), 0, 'the account takes the shrunk copy, not the file');
});

test('a student who chose no photo never reaches the profile call', async () => {
  const { sandbox, store, calls } = load({ entries: { cv }, cvOk: true, photoOk: true });
  const avatar = await sandbox.pushPendingPhoto();
  assert.equal(avatar, null);
  assert.equal(calls.profile.length, 0, 'no profile call at all, so the account keeps no avatar');
  assert.equal(store.held.photo, undefined);
});

test('the two sends read only their own entry', () => {
  const photoFn = functionSource('pushPendingPhoto');
  const cvFn = functionSource('pushPendingCv');
  assert.match(photoFn, /store\.take\('photo'\)/);
  assert.match(photoFn, /store\.save\('photo', pending\.blob\)/);
  assert.match(cvFn, /store\.take\('cv'\)/);
  assert.match(cvFn, /store\.save\('cv', pending\.blob\)/);
  assert.equal(/take\('cv'\)/.test(photoFn), false, 'the photo send never touches the CV entry');
  assert.equal(/take\('photo'\)/.test(cvFn), false, 'and the CV send never touches the photo entry');
});

test('both sends run at sign-up, one after the other', () => {
  const at = AUTH.indexOf('await pushPendingCv();');
  const photoAt = AUTH.indexOf('await pushPendingPhoto();', at);
  assert.ok(at > 0 && photoAt > at, 'the photo send follows the CV send in the sign-up path');
});
