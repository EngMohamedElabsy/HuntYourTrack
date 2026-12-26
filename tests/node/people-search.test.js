'use strict';
/*
 * A student can find another student by name, and never an administrator.
 *
 * The demo question is "I sign in as one student, search for a friend, and find him". The rule the
 * product owner set is that an admin is absent from people search - not hidden on screen, absent
 * from the response. So these assertions are made against the JSON the server returns, not against
 * what a page renders: a row that is filtered in the browser is a row the API still handed out.
 *
 * Both directions are checked: an admin whose name matches the query is not in the list, and an
 * admin signed in searching their own name gets nothing. The viewer is excluded too - a student
 * who types their own name is not a search result, and that condition is not a bug to fix later.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const os = require('node:os');

test('people search finds students by name and never returns an admin', async () => {
  const stateFile = path.join(os.tmpdir(), `hyt-people-${process.pid}-${Date.now()}.json`);
  process.env.DATABASE_MODE = 'lite';
  process.env.LITE_STATE_FILE = stateFile;
  process.env.SEED_DEMO_ADMIN = 'true';
  process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';

  const { createApp } = require('../../backend/app');
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';

  const call = async (method, route, token, body) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(base + route, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json, text };
  };

  try {
    // a second student first, so there is somebody to find: registering rewrites the lite state
    // file from its own copy, so a session made before it does not survive it
    const second = await call('POST', '/auth/register', null, {
      name: 'Youssef Kamal', email: 'youssef.kamal@example.test', password: 'StudentLocal2026!',
      faculty: 'computers-ai', department: 'Computer Science', country: 'Egypt',
    });
    assert.ok(second.status === 200 || second.status === 201, 'a second student registers: ' + second.text);

    const student = await call('POST', '/auth/login', null, { email: 'student@huntyourtrack.local', password: 'HuntYourTrack2026!' });
    assert.equal(student.status, 200, 'the demo student signs in: ' + student.text);
    // the admin signs in after the student's searches: every write in the lite stack rewrites its
    // state file from its own copy, and a session made before such a write does not survive it

    const mine = await call('GET', '/people?q=youssef', student.json.token);
    assert.equal(mine.status, 200);
    const names = (mine.json.people || []).map((p) => p.name);
    assert.ok(names.includes('Youssef Kamal'), 'the friend is found: ' + mine.text);
    for (const person of mine.json.people) {
      assert.ok(!Object.prototype.hasOwnProperty.call(person, 'email'), 'no email address in a people result');
    }

    // the administrator's name matches the query, and the administrator is still absent
    const adminHunt = await call('GET', '/people?q=omar', student.json.token);
    assert.equal(adminHunt.status, 200);
    assert.equal((adminHunt.json.people || []).length, 0, 'an admin is absent from people search: ' + adminHunt.text);

    // and an admin signed in searching their own name gets nothing either
    const admin = await call('POST', '/auth/login', null, { email: 'youssef.kamal@example.com', password: 'AdminLocal2026!' });
    assert.equal(admin.status, 200, 'the demo admin signs in: ' + admin.text);
    const adminSelf = await call('GET', '/people?q=omar', admin.json.token);
    assert.equal((adminSelf.json.people || []).length, 0, 'an admin searching their own name gets nothing: ' + adminSelf.text);

    // the viewer is never a result
    const self = await call('GET', '/people?q=mohamed', student.json.token);
    assert.ok(!(self.json.people || []).some((p) => p.name === 'Mariam Adel'), 'the viewer is not a result: ' + self.text);

    // one letter is not a search
    const short = await call('GET', '/people?q=m', student.json.token);
    assert.deepEqual(short.json.people, [], 'a one-character query returns nothing');

    // the hit can be messaged with the id it carries, without an email address
    const target = (mine.json.people || []).find((p) => p.name === 'Youssef Kamal');
    const thread = await call('POST', '/threads', student.json.token, { participantId: target.id, message: 'Hi Youssef' });
    assert.ok(thread.status === 200 || thread.status === 201, 'a thread opens from the id alone: ' + thread.text);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

/* The owner's rule is that every account except the administrator is a result: an employer who
 * posts an opportunity and a provider who holds a seat for a catalogue are people too, and a search
 * that finds a classmate by name has no reason to hide them. Each row says which kind of account it
 * is, and a provider row also says which provider - "Laila Mansour" alone does not say whose
 * catalogue she speaks for. The administrator is still absent, in the response and not on a screen.
 */
test('people search returns employers and providers too, each with its role', async () => {
  const stateFile = path.join(os.tmpdir(), `hyt-people-roles-${process.pid}-${Date.now()}.json`);
  process.env.DATABASE_MODE = 'lite';
  process.env.LITE_STATE_FILE = stateFile;
  process.env.SEED_DEMO_ADMIN = 'true';
  process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';

  const { createApp } = require('../../backend/app');
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';

  const call = async (method, route, token, body) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(base + route, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json, text };
  };

  try {
    const student = await call('POST', '/auth/login', null, { email: 'student@huntyourtrack.local', password: 'HuntYourTrack2026!' });
    assert.equal(student.status, 200, 'the demo student signs in: ' + student.text);

    const employer = await call('GET', '/people?q=nadia', student.json.token);
    assert.equal(employer.status, 200, employer.text);
    const employerRow = (employer.json.people || []).find((p) => p.name === 'Nadia Fahmy');
    assert.ok(employerRow, 'an employer account is a result: ' + employer.text);
    assert.equal(employerRow.role, 'employer', 'the row says which kind of account it is: ' + employer.text);
    assert.equal(employerRow.department, 'Talent Acquisition');

    const provider = await call('GET', '/people?q=laila', student.json.token);
    assert.equal(provider.status, 200, provider.text);
    const providerRow = (provider.json.people || []).find((p) => p.name === 'Laila Mansour');
    assert.ok(providerRow, 'a provider account is a result: ' + provider.text);
    assert.equal(providerRow.role, 'provider');
    assert.equal(providerRow.provider, 'Coursera', 'a provider row names the provider it speaks for: ' + provider.text);

    for (const person of (employer.json.people || []).concat(provider.json.people || [])) {
      assert.ok(!Object.prototype.hasOwnProperty.call(person, 'email'), 'no email address in a people result');
    }

    /* The administrator is still not a person to find, whatever their role is called on the row. */
    const adminHunt = await call('GET', '/people?q=omar', student.json.token);
    assert.equal((adminHunt.json.people || []).length, 0, 'an admin is absent from people search: ' + adminHunt.text);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

/* The owner's question about a name search: does the row show the account's photo, and does it
 * follow the account when the photo changes? The answer this locks in is that search keeps no copy
 * at all - the row carries whatever the account holds at the moment of the query, so a photo set,
 * changed or removed is the photo the next search draws. An account that never set one carries an
 * empty string, which the page draws as initials rather than an empty slot.
 */
test('a people row carries the account photo, read live rather than copied', async () => {
  const stateFile = path.join(os.tmpdir(), `hyt-people-avatar-${process.pid}-${Date.now()}.json`);
  process.env.DATABASE_MODE = 'lite';
  process.env.LITE_STATE_FILE = stateFile;
  process.env.SEED_DEMO_ADMIN = 'true';
  process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';

  const { createApp } = require('../../backend/app');
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';

  const call = async (method, route, token, body) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(base + route, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json, text };
  };

  const red = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const blue = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const found = async () => {
    /* Every write in the lite stack rewrites its state file from its own copy, so the session is
       made fresh after the write it has to see. */
    const student = await call('POST', '/auth/login', null, { email: 'student@huntyourtrack.local', password: 'HuntYourTrack2026!' });
    assert.equal(student.status, 200, student.text);
    const res = await call('GET', '/people?q=rami', student.json.token);
    assert.equal(res.status, 200, res.text);
    return (res.json.people || []).find((p) => p.name === 'Rami Sobhy');
  };
  const setPhoto = async (dataUrl) => {
    const y = await call('POST', '/auth/login', null, { email: 'rami.sobhy@example.test', password: 'StudentLocal2026!' });
    assert.equal(y.status, 200, y.text);
    const saved = await call('PATCH', '/auth/profile', y.json.token, { avatarUrl: dataUrl });
    assert.equal(saved.status, 200, saved.text);
  };

  try {
    const second = await call('POST', '/auth/register', null, {
      name: 'Rami Sobhy', email: 'rami.sobhy@example.test', password: 'StudentLocal2026!',
      faculty: 'computers-ai', department: 'Computer Science', country: 'Egypt',
    });
    assert.ok(second.status === 200 || second.status === 201, 'a second student registers: ' + second.text);

    /* Never set a photo: the row says so, and the page can draw initials from it. */
    const without = await found();
    assert.ok(without, 'the account is found before it has a photo');
    assert.equal(without.avatar, '', 'an account with no photo carries an empty avatar, not a placeholder copy');

    await setPhoto(red);
    const withRed = await found();
    assert.equal(withRed.avatar, red, 'the row carries the photo the account holds: ' + withRed.avatar);

    /* The point of the check: change the account's photo and the next search shows the new one.
       A stored copy in search would still say red here. */
    await setPhoto(blue);
    const withBlue = await found();
    assert.equal(withBlue.avatar, blue, 'the row follows the account, so it is not a stale copy');
    assert.notEqual(withBlue.avatar, red, 'the previous photo is not what search still reports');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
