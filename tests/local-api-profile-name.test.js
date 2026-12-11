/* PATCH /auth/profile with a blank name, in the demo the deployed link actually runs.
 *
 * There are three implementations of this endpoint - backend/routes/auth.api.routes.js,
 * backend/lite/routes.js and the in-browser demo frontend/js/local-api.js - and the demo disagreed
 * with both servers on one request. A name of "" or of spaces was skipped inside a forEach, so the
 * demo answered 200 success, wrote nothing, and left the account with its old name: a settings form
 * that says it saved a name it did not save. The two servers answer 400 "A name is required: it
 * cannot be blank or only spaces."
 *
 * This file drives the demo's own transport with a fake window and localStorage, so it tests the
 * shipped code rather than a copy of the rule. It does not touch a browser, a server or a database.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'js', 'local-api.js'), 'utf8');
const SENTENCE = 'A name is required: it cannot be blank or only spaces.';

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size; },
    _map: map
  };
}

/* The demo is an IIFE over window; everything it touches is here. */
function loadDemo() {
  const localStorage = makeStorage();
  const sessionStorage = makeStorage();
  const win = {
    localStorage,
    sessionStorage,
    location: { protocol: 'file:', hostname: '', href: 'file:///frontend/pages/auth.html' },
    navigator: { userAgent: 'node' },
    HYT_API_CONFIG: { useServer: false, baseUrl: '' },
    btoa: (v) => Buffer.from(String(v), 'binary').toString('base64'),
    atob: (v) => Buffer.from(String(v), 'base64').toString('binary'),
    crypto: {
      randomUUID: () => require('node:crypto').randomUUID(),
      getRandomValues: (arr) => { for (let i = 0; i < arr.length; i += 1) arr[i] = Math.floor(Math.random() * 256); return arr; }
    },
    setTimeout,
    clearTimeout
  };
  win.window = win;
  const context = vm.createContext({
    window: win,
    localStorage,
    sessionStorage,
    JSON, Promise, Date, Math, String, Number, Boolean, Object, Array, RegExp, Error,
    setTimeout, clearTimeout, console, encodeURIComponent, decodeURIComponent
  });
  vm.runInContext(SOURCE, context, { filename: 'local-api.js' });
  return { api: win.HYT_LOCAL_API, storage: localStorage };
}

const readBody = async (res) => JSON.parse(await res.text());

async function signUp(api, storage) {
  const res = await api.send('POST', '/auth/register', JSON.stringify({
    email: 'qa.name@example.test', password: 'Passw0rd!23', name: 'QA Student', role: 'student'
  }));
  const body = await readBody(res);
  assert.strictEqual(res.status, 201, `register answered ${res.status}: ${JSON.stringify(body)}`);
  assert.ok(body.token, 'the demo issued a session');
  /* the page writes the session token where the transport reads it (api.js setToken) */
  storage.setItem('hyt_token', body.token);
  return body.token;
}

test('a blank name is refused with the sentence both servers use, and nothing is written', async () => {
  const { api, storage } = loadDemo();
  const token = await signUp(api, storage);

  for (const blank of ['', '   ', '\t']) {
    const res = await api.send('PATCH', '/auth/profile', JSON.stringify({ name: blank }));
    const body = await readBody(res);
    assert.strictEqual(res.status, 400, `name ${JSON.stringify(blank)} must be refused, got ${res.status}`);
    assert.strictEqual(body.error, SENTENCE);
  }

  const me = await readBody(await api.send('GET', '/auth/me'));
  assert.strictEqual(me.user.name, 'QA Student', 'the account kept the name it had');
  assert.ok(token, 'the session from sign-up is still the one answering');
});

test('the API\'s other spelling of the field is refused when blank and saved when real', async () => {
  /* The API router accepts `fullName` as another name for the same column. The demo used to drop the
     key without a word, so a caller that sent only fullName got 200 and no rename. */
  const { api, storage } = loadDemo();
  await signUp(api, storage);

  for (const blank of ['', '   ']) {
    const res = await api.send('PATCH', '/auth/profile', JSON.stringify({ fullName: blank }));
    const body = await readBody(res);
    assert.strictEqual(res.status, 400, `fullName ${JSON.stringify(blank)} must be refused, got ${res.status}`);
    assert.strictEqual(body.error, SENTENCE);
  }

  const renamed = await readBody(await api.send('PATCH', '/auth/profile', JSON.stringify({ fullName: 'Renamed Here' })));
  assert.strictEqual(renamed.user.name, 'Renamed Here', 'fullName renames the account, as it does on the server');
});

test('a real name still saves, and an empty optional field still clears', async () => {
  const { api, storage } = loadDemo();
  await signUp(api, storage);

  const named = await api.send('PATCH', '/auth/profile', JSON.stringify({ name: '  Mohamed Elabsy  ', faculty: 'Engineering' }));
  const body = await readBody(named);
  assert.strictEqual(named.status, 200);
  assert.strictEqual(String(body.user.name).trim(), 'Mohamed Elabsy', `name stored as ${JSON.stringify(body.user.name)}`);

  const cleared = await readBody(await api.send('PATCH', '/auth/profile', JSON.stringify({ faculty: '' })));
  assert.strictEqual(cleared.user.faculty, null, 'an emptied optional field clears rather than being refused');
});

test('a name alongside another field does not half-apply the save', async () => {
  const { api, storage } = loadDemo();
  await signUp(api, storage);

  const res = await api.send('PATCH', '/auth/profile', JSON.stringify({ name: '   ', bio: 'should not be stored' }));
  assert.strictEqual(res.status, 400);
  const me = await readBody(await api.send('GET', '/auth/me'));
  assert.strictEqual(me.user.bio, null, 'the refused save wrote nothing');
  assert.strictEqual(me.user.name, 'QA Student');
});
