'use strict';
/**
 * The people search, in Arabic, against real MySQL.
 *
 * The folding rule itself is tested without a database (tests/arabic-name-search.test.js). What
 * this file proves is the part only a real schema can answer: that `accounts.full_name_ar_norm`
 * is generated from the name the database holds, that the two searches read it through the
 * `app_users` view, and that a query in one script cannot answer a name in the other.
 *
 * Three things a judge will do, and what each must return:
 *   - type a student's Arabic name, in either spelling, and find that student;
 *   - type an Arabic name for somebody who has none, and get an empty list and 200, not an error
 *     and not a Latin row standing in for a match;
 *   - type the Latin name, which keeps working;
 *   - type a name with the standalone hamza dropped (هنا for هناء) or with the space inside it
 *     closed up (عبدالله for عبد الله), and find the same person, which is what
 *     database/sql/core/070_accounts_full_name_ar_fold.sql made true.
 *
 * `npm test` has to stay runnable with nothing running, so this file lives behind
 * tests/run-api-if-databases.js, which skips it when the ports are closed.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { uniqueUsername } = require('../../backend/lib/accounts');
const { ADMIN_SCOPES } = require('../../backend/lib/admin-scopes');

const { createApp } = require('../../backend/app');
const mongo = require('../../backend/db/mongo');
const { pool, queryAll } = require('../../backend/db/mysql');
const { currentAdminHeadId } = require('../support/admin-head');

let server;
let base;
const created = [];

async function api(path, options = {}) {
  const response = await fetch(base + path, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body };
}

async function makeUser({ role = 'student', fullName, fullNameAr = null } = {}) {
  const email = `arabic-${role}-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const password = 'TestPass123!';
  const hash = await bcrypt.hash(password, 4);
  const adminHeadId = role === 'admin' ? await currentAdminHeadId() : null;
  const result = await queryAll(
    'INSERT INTO accounts (uuid, username, email, password_hash, full_name, full_name_ar, role, admin_head_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, fullName, fullNameAr, role, adminHeadId]
  );
  const id = result.insertId;
  if (role === 'admin') {
    for (const scope of ADMIN_SCOPES) {
      await queryAll('INSERT IGNORE INTO admin_scopes (account_id, scope) VALUES (?, ?)', [id, scope]);
    }
  }
  created.push({ id, email });
  const login = await api('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200, `login failed for ${email}: ${JSON.stringify(login.body)}`);
  return { id, email, token: login.body.token };
}

function auth(user) {
  return { Authorization: `Bearer ${user.token}` };
}

const search = (user, term) => api(`/people?q=${encodeURIComponent(term)}`, { headers: auth(user) });

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  for (const { id } of created) {
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM admin_scopes WHERE account_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
  }
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

test('an Arabic name finds its person, in either spelling', async () => {
  const viewer = await makeUser({ fullName: 'Arabic Viewer' });
  const salma = await makeUser({ fullName: 'Salma Ibrahim', fullNameAr: 'سلمى إبراهيم' });

  /* The seeded demo seats hold a Salma Ibrahim of their own, so the row is found by the id this
     test created rather than by a name the database also carries from the seed. */
  const uuid = (await queryAll('SELECT uuid FROM accounts WHERE id = ?', [salma.id]))[0].uuid;
  const exact = await search(viewer, 'سلمى');
  assert.equal(exact.status, 200);
  const found = exact.body.people.find((p) => p.id === uuid);
  assert.ok(found, `سلمى did not find the account this test seeded: ${JSON.stringify(exact.body)}`);
  assert.equal(found.nameAr, 'سلمى إبراهيم', 'the row carries the Arabic name it was matched on');

  /* The same name typed the other way: alef maqsura against yaa. One of these is what a judge
     types and the other is what the record holds, and neither spelling is the "right" one. */
  const otherSpelling = await search(viewer, 'سلمي');
  assert.equal(otherSpelling.status, 200);
  assert.ok(otherSpelling.body.people.some((p) => p.id === uuid), 'سلمي did not find the same person');

  /* And the Latin name still finds them, which is the behaviour this must not have replaced. */
  const latin = await search(viewer, 'Salma');
  assert.equal(latin.status, 200);
  assert.ok(latin.body.people.some((p) => p.id === uuid));
});

test('the standalone hamza and the space inside a name do not hide a person', async () => {
  /* Both spellings below missed before database/sql/core/070_accounts_full_name_ar_fold.sql:
     هناء was stored and هنا was typed, عبد الله was stored and عبدالله was typed, and each pair
     answered an empty list. The column is generated, so the fix is the migration rebuilding the
     expression, not a change to this test's query. */
  const viewer = await makeUser({ fullName: 'Arabic Viewer Three' });
  const hanaa = await makeUser({ fullName: 'Hanaa Fathy', fullNameAr: 'هناء فتحي' });
  const abdullah = await makeUser({ fullName: 'Abdullah Sabry', fullNameAr: 'عبد الله' });

  const uuidOf = async (id) => (await queryAll('SELECT uuid FROM accounts WHERE id = ?', [id]))[0].uuid;
  const hanaaUuid = await uuidOf(hanaa.id);
  const abdullahUuid = await uuidOf(abdullah.id);

  const viaHamza = await search(viewer, 'هنا فتحي');
  assert.equal(viaHamza.status, 200);
  assert.ok(viaHamza.body.people.some((p) => p.id === hanaaUuid), `هنا فتحي did not find هناء فتحي: ${JSON.stringify(viaHamza.body).slice(0, 300)}`);

  const viaNoSpace = await search(viewer, 'عبدالله');
  assert.equal(viaNoSpace.status, 200);
  assert.ok(viaNoSpace.body.people.some((p) => p.id === abdullahUuid), `عبدالله did not find عبد الله: ${JSON.stringify(viaNoSpace.body).slice(0, 300)}`);

  /* And the spellings the records hold still find them, which is what must not be traded away. */
  const exact = await search(viewer, 'عبد الله');
  assert.equal(exact.status, 200);
  assert.ok(exact.body.people.some((p) => p.id === abdullahUuid), 'عبد الله stopped finding the row it is written in');
  const exactHamza = await search(viewer, 'هناء');
  assert.equal(exactHamza.status, 200);
  assert.ok(exactHamza.body.people.some((p) => p.id === hanaaUuid), 'هناء stopped finding the row it is written in');
});

test('an Arabic query for somebody with no Arabic name returns nothing, not an error and not a Latin row', async () => {
  const viewer = await makeUser({ fullName: 'Arabic Viewer Two' });
  await makeUser({ fullName: 'Ali Ahmed' });

  const response = await search(viewer, 'علي');
  assert.equal(response.status, 200, 'an empty answer is not an error');
  assert.deepStrictEqual(response.body.people, [], 'nothing was substituted for the missing Arabic name');

  /* The person is still findable the way they were recorded. */
  const latin = await search(viewer, 'Ali Ahmed');
  assert.ok(latin.body.people.some((p) => p.name === 'Ali Ahmed'));
});

test('the console search answers Arabic too', async () => {
  const admin = await makeUser({ role: 'admin', fullName: 'Arabic Console Admin' });
  await makeUser({ fullName: 'Nour Hassan', fullNameAr: 'نور حسن' });

  const response = await api(`/admin/users?q=${encodeURIComponent('نور')}`, { headers: auth(admin) });
  assert.equal(response.status, 200);
  assert.ok(response.body.users.some((u) => u.name === 'Nour Hassan'), `the console did not find نور حسن: ${JSON.stringify(response.body).slice(0, 300)}`);

  const none = await api(`/admin/users?q=${encodeURIComponent('لا أحد بهذا الاسم')}`, { headers: auth(admin) });
  assert.equal(none.status, 200);
  assert.equal(none.body.total, 0);
});

test('a term that matches nothing returns nothing from the internships list', async () => {
  /* The approved employer postings are merged into this list before its window. They used to go
     in without the search term, so every query answered at least one row that did not match it
     and the total counted that row: the box could never say zero. */
  const everything = await api('/internships?limit=5');
  assert.equal(everything.status, 200);

  const nonsense = await api('/internships?q=zzzz-no-such-internship-zzzz');
  assert.equal(nonsense.status, 200);
  assert.equal(nonsense.body.total, 0, 'a term nothing matches answered a row');
  assert.equal(nonsense.body.count, 0);
  assert.equal(nonsense.body.totalPostings, 0, 'an approved posting was merged in without being matched');

  const arabic = await api(`/internships?q=${encodeURIComponent('تدريب')}`);
  assert.equal(arabic.status, 200);
  assert.equal(arabic.body.totalPostings, 0, 'the Arabic query was answered with a Latin posting');
  assert.ok(arabic.body.total <= everything.body.total, 'a filtered list cannot be longer than the unfiltered one');
});
