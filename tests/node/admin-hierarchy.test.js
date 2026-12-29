'use strict';
/*
 * Who heads whom, and what a delete is not allowed to do to the platform.
 *
 * The product is run by one head administrator that creates sub-admins under it. These assertions
 * are the rule that keeps that safe, and they are written as the three refusals the API answers
 * with plus the two ways out:
 *
 *   - you cannot delete the account you are signed in with;
 *   - an administrator that still heads sub-admins cannot be deleted or suspended until those
 *     sub-admins are removed, or one of them is promoted to head over the rest;
 *   - no delete or suspension may leave the platform with no active administrator holding
 *     manage_users, because then nobody can administer anything ever again.
 *
 * Run: node --test tests/admin-hierarchy.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const STATE_FILE = path.join(os.tmpdir(), `hyt-hierarchy-${process.pid}-${Date.now()}.json`);
process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = STATE_FILE;
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';

const PASSWORD = 'HierarchyLocal2026!';

function startServer() {
  const { createApp } = require('../../backend/app');
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  return new Promise((resolve) => server.once('listening', () => resolve(server)));
}

function caller(base) {
  return async function call(method, route, token, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(base + route, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json };
  };
}

/** Put the team into the lite state the server is holding, with a password the test knows. */
function seedTeam() {
  const { loadState, saveState } = require('../../backend/lite/state');
  const state = loadState();
  const hash = bcrypt.hashSync(PASSWORD, 10);
  const at = (email) => state.users.find((u) => u.email === email) || null;
  const nextId = () => { state.seq = Number(state.seq || 1) + 1; return state.seq; };

  const root = at('root@huntyourtrack.local') || (() => {
    const row = {
      id: nextId(), uuid: 'uuid-root', email: 'root@huntyourtrack.local', full_name: 'Youssef Kamal',
      password_hash: hash, role: 'admin', status: 'active', admin_head_id: null,
      scopes: ['manage_users', 'moderate_reports', 'view_numbers'], created_at: '2026-12-01T00:00:00.000Z',
    };
    state.users.push(row);
    return row;
  })();
  for (let n = 1; n <= 4; n += 1) {
    const email = `sub${n}@huntyourtrack.local`;
    if (at(email)) continue;
    state.users.push({
      id: nextId(), uuid: `uuid-sub${n}`, email, full_name: `Sub Admin ${n}`,
      password_hash: hash, role: 'admin', status: 'active', admin_head_id: root.id,
      scopes: ['manage_users', 'view_numbers'], created_at: '2026-12-01T00:00:00.000Z',
    });
  }
  if (!at('student1@huntyourtrack.local')) {
    state.users.push({
      id: nextId(), uuid: 'uuid-student1', email: 'student1@huntyourtrack.local', full_name: 'Salma Ibrahim',
      password_hash: hash, role: 'student', status: 'active', admin_head_id: null, scopes: [],
      created_at: '2026-12-01T00:00:00.000Z',
    });
  }
  if (!at('employer1@huntyourtrack.local')) {
    state.users.push({
      id: nextId(), uuid: 'uuid-employer1', email: 'employer1@huntyourtrack.local', full_name: 'Hana Fathy',
      password_hash: hash, role: 'employer', status: 'active', admin_head_id: null, scopes: [],
      created_at: '2026-12-01T00:00:00.000Z',
    });
  }
  saveState();
  return { state, root, student: at('student1@huntyourtrack.local'), employer: at('employer1@huntyourtrack.local') };
}

test('the team, the refusals, and the two ways out', async () => {
  const { state, root, student, employer } = seedTeam();
  const server = await startServer();
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const call = caller(base);
  try {
    const login = await call('POST', '/auth/login', null, { email: 'root@huntyourtrack.local', password: PASSWORD });
    assert.strictEqual(login.status, 200, 'the head administrator can sign in');
    const token = login.json.token;
    const rootId = login.json.user.id;

    /* --- the team is a team ------------------------------------------------------------- */
    const team = await call('GET', '/admin/team', token);
    assert.strictEqual(team.status, 200, 'the team reads');
    const me = team.json.team.find((m) => m.email === 'root@huntyourtrack.local');
    assert.strictEqual(me.headId, null, 'the head administrator heads itself');
    assert.strictEqual(me.subAdmins.length, 4, 'it heads four sub-admins');
    const sub1 = team.json.team.find((m) => m.email === 'sub1@huntyourtrack.local');
    assert.strictEqual(sub1.headName, 'Youssef Kamal', 'a sub-admin names the administrator it answers to');
    assert.strictEqual(sub1.siblingNames.length, 3, 'and the three others it answers alongside');

    /* --- it cannot delete itself -------------------------------------------------------- */
    const self = await call('DELETE', '/admin/users/' + rootId, token);
    assert.strictEqual(self.status, 400, 'the account you are signed in with cannot be deleted');
    assert.match(String(self.json.error), /signed in with/, 'and the answer says why');

    /* --- it cannot delete a head that still heads subs ---------------------------------- */
    const sub2Id = team.json.team.find((m) => m.email === 'sub2@huntyourtrack.local').id;
    /* sub2 holds no manage_users, so make root's own delete the case: root heads four. */
    const rootRow = state.users.find((u) => u.id === root.id);
    const headsRefusal = await call('DELETE', '/admin/users/uuid-root', token);
    assert.strictEqual(headsRefusal.status, 400, 'the signed-in account is refused before the head rule');
    assert.ok(rootRow.admin_head_id === null, 'root still heads itself');

    /* Another administrator tries to delete the head: signed in as sub1, whose head is root. */
    const sub1Login = await call('POST', '/auth/login', null, { email: 'sub1@huntyourtrack.local', password: PASSWORD });
    assert.strictEqual(sub1Login.status, 200, 'a sub-admin signs in');
    const asSub1 = sub1Login.json.token;
    const deleteHead = await call('DELETE', '/admin/users/uuid-root', asSub1);
    assert.strictEqual(deleteHead.status, 409, 'a head that still heads sub-admins cannot be deleted');
    assert.match(String(deleteHead.json.error), /still heads 4 sub-admins/, 'the refusal counts them');
    assert.match(String(deleteHead.json.error), /Remove every sub-admin first, or make one of them the head/, 'and names both ways out');
    for (const n of [1, 2, 3, 4]) {
      assert.match(String(deleteHead.json.error), new RegExp(`Sub Admin ${n}`), 'the refusal names the sub-admin in the way');
    }

    /* --- and it cannot be suspended or demoted either ----------------------------------- */
    const suspendHead = await call('PATCH', '/admin/users/uuid-root/status', asSub1, { status: 'suspended' });
    assert.strictEqual(suspendHead.status, 409, 'a head that still heads sub-admins cannot be suspended');
    const demoteHead = await call('PATCH', '/admin/users/uuid-root/role', asSub1, { role: 'student' });
    assert.strictEqual(demoteHead.status, 409, 'and its role cannot be taken away');

    /* --- a sub-admin cannot promote itself, and cannot hand the headship around ---------- */
    const selfPromote = await call('POST', '/admin/users/' + sub1Login.json.user.id + '/head', asSub1, {});
    assert.strictEqual(selfPromote.status, 400, 'an administrator cannot make itself the head');
    assert.match(String(selfPromote.json.error), /cannot make itself the head/, 'and it says so');

    /* --- a sub-admin cannot provision an administrator ---------------------------------- */
    const subProvision = await call('POST', '/auth/admin/provision', asSub1, {
      name: 'Made By A Sub', email: 'made-by-sub@huntyourtrack.local', password: 'AnotherLocal2026!', scopes: ['manage_users'],
    });
    assert.strictEqual(subProvision.status, 403, 'a sub-admin cannot mint another administrator');
    assert.match(String(subProvision.json.error), /head administrator/, 'and the refusal names who can');

    /* --- way out two: the head promotes one sub to head over the rest -------------------- */
    const rootsBefore = (await call('GET', '/admin/team', token)).json.team.filter((m) => !m.headId).map((m) => m.email).sort();
    const promote = await call('POST', '/admin/users/' + sub1Login.json.user.id + '/head', token, {});
    assert.strictEqual(promote.status, 200, 'the head administrator can make a sub-admin the head');
    assert.strictEqual(promote.json.movedSubAdmins, 3, 'it takes over the other three');
    assert.strictEqual(promote.json.user.adminHeadId, null, 'and it stops answering to anybody');

    const afterPromote = await call('GET', '/admin/team', asSub1);
    const newHead = afterPromote.json.team.find((m) => m.email === 'sub1@huntyourtrack.local');
    const oldHead = afterPromote.json.team.find((m) => m.email === 'root@huntyourtrack.local');
    /* four, not three: the three sub-admins plus the administrator it replaced, which now answers
       to it. The headship moves; it is not duplicated. */
    assert.strictEqual(newHead.subAdmins.length, 4, 'the promoted account heads the other three and the old head');
    assert.strictEqual(oldHead.subAdmins.length, 0, 'the old head now heads nobody');
    /* One boss, and only one. The promote write used to leave the old head's admin_head_id NULL,
       which is exactly what a root is, so the team ended up with two roots and both rows read
       "Heads the admin team" - the walker who pressed Make head read that as two heads and could
       not tell whether the write or the label was wrong. It was the write. */
    assert.strictEqual(afterPromote.json.headId, newHead.id, 'the server names exactly one account as the head');
    assert.strictEqual(oldHead.headId, newHead.id, 'and the old head answers to the promoted account');
    /* the count of roots does not grow: the promoted account takes the old head's place in it.
       (The demo administrator this harness seeds is a root of its own and is none of this test's
       business, which is why the assertion is about the set, not about the number one.) */
    const rootsAfter = afterPromote.json.team.filter((m) => !m.headId).map((m) => m.email).sort();
    const expectedRoots = rootsBefore.filter((e) => e !== 'root@huntyourtrack.local').concat(['sub1@huntyourtrack.local']).sort();
    assert.deepStrictEqual(rootsAfter, expectedRoots, 'the promotion moves the headship instead of adding a second root');
    const movedEmails = newHead.subAdmins.map((sub) => sub.email).sort();
    assert.deepStrictEqual(movedEmails, ['root@huntyourtrack.local', 'sub2@huntyourtrack.local', 'sub3@huntyourtrack.local', 'sub4@huntyourtrack.local'], 'the right accounts moved, and the old head with them');

    /* --- the old head can now be deleted, and another administrator remains ------------- */
    const nowDeletable = await call('DELETE', '/admin/users/uuid-root', asSub1);
    assert.strictEqual(nowDeletable.status, 200, 'a head that heads nobody can be deleted');
    assert.strictEqual(nowDeletable.json.mode, 'purged', 'permanently');
    const gone = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    assert.ok(!gone.users.some((u) => u.uuid === 'uuid-root'), 'the account row is gone from the store');

    /* --- the last administrator cannot be deleted -------------------------------------- */
    /* sub1 now heads three subs, so deleting it is refused by the head rule first; empty the
       team's subs to reach the last-administrator rule itself. */
    for (const email of ['sub2@huntyourtrack.local', 'sub3@huntyourtrack.local', 'sub4@huntyourtrack.local']) {
      const res = await call('DELETE', '/admin/users/' + encodeURIComponent((await call('GET', '/admin/users?q=' + encodeURIComponent(email), asSub1)).json.users[0].id), asSub1);
      assert.strictEqual(res.status, 200, `${email} can be deleted: it heads nobody`);
    }
    /* Every seeded administrator that heads nobody can go. The harness seeds more than one now -
       youssef.kamal@example.com and admin@huntyourtrack.local are both administrators - so this
       deletes the team down to the signed-in account rather than naming one demo seat and expecting
       the count to be one, which was a reading of the seed on the day it had a single demo admin. */
    let teamNow = (await call('GET', '/admin/team', asSub1)).json.team;
    while (teamNow.length > 1) {
      const victim = teamNow.find((m) => m.email !== 'sub1@huntyourtrack.local');
      const res = await call('DELETE', '/admin/users/' + victim.id, asSub1);
      assert.strictEqual(res.status, 200, victim.email + ' heads nobody and can be deleted');
      teamNow = (await call('GET', '/admin/team', asSub1)).json.team;
    }
    const lastTeam = { json: { team: teamNow } };
    assert.strictEqual(lastTeam.json.team.length, 1, 'one administrator is left');
    const lastOne = await call('DELETE', '/admin/users/' + lastTeam.json.team[0].id, asSub1);
    assert.strictEqual(lastOne.status, 400, 'the signed-in account is still refused first');
    /* and the last-administrator rule itself, seen from the module: a second admin without
       manage_users cannot be the one left behind. */
    const { deleteRefusal } = require('../../backend/lib/admin-hierarchy');
    const rows = [
      { id: 1, email: 'a@x', full_name: 'A', role: 'admin', status: 'active', admin_head_id: null },
      { id: 2, email: 'b@x', full_name: 'B', role: 'admin', status: 'active', admin_head_id: null },
    ];
    const scopes = new Map([[1, ['manage_users']], [2, ['view_numbers']]]);
    const refused = deleteRefusal({ target: rows[0], actorId: 99, rows, scopesByUser: scopes });
    assert.ok(refused, 'deleting the only administrator who can administer is refused');
    assert.strictEqual(refused.code, 'last_administrator', 'and it is that refusal, not another');
    assert.strictEqual(deleteRefusal({ target: rows[1], actorId: 99, rows, scopesByUser: scopes }), null, 'the other one may go');

    /* --- deleting an ordinary account takes its data and leaves the record ------------- */
    const studentId = (await call('GET', '/admin/users?q=student1', asSub1)).json.users[0].id;
    const removedStudent = await call('DELETE', '/admin/users/' + studentId, asSub1);
    assert.strictEqual(removedStudent.status, 200, 'a student account is deleted');
    assert.strictEqual(removedStudent.json.removed.accounts, 1, 'one row went');
    const store = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    assert.ok(!store.users.some((u) => u.uuid === 'uuid-student1'), 'the student is gone from the store');
    assert.ok(store.users.some((u) => u.uuid === 'uuid-employer1'), 'and nobody else went with it');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
});

test('an employer delete takes its postings and leaves other students applications', async () => {
  const { state, employer } = seedTeam();
  state.postings = [
    { id: 1, employer_user_id: employer.id, title: 'Data Analyst Intern', status: 'approved_permanent' },
    { id: 2, employer_user_id: 999999, title: 'Somebody else\'s posting', status: 'approved_permanent' },
  ];
  state.applications = [
    { id: 1, user_id: 424242, target_type: 'posting', target_id: '1', status: 'submitted' },
  ];
  const { saveState } = require('../../backend/lite/state');
  saveState();

  const server = await startServer();
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const call = caller(base);
  try {
    const login = await call('POST', '/auth/login', null, { email: 'root@huntyourtrack.local', password: PASSWORD });
    assert.strictEqual(login.status, 200, 'the head administrator signs in');
    const token = login.json.token;
    const employerId = (await call('GET', '/admin/users?q=employer1', token)).json.users[0].id;
    const removed = await call('DELETE', '/admin/users/' + employerId, token);
    assert.strictEqual(removed.status, 200, 'the employer account is deleted');
    assert.strictEqual(removed.json.removed.postings, 1, 'its own posting went with it');

    const store = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    assert.strictEqual(store.postings.length, 1, 'the other employer\'s posting is untouched');
    assert.strictEqual(store.postings[0].employer_user_id, 999999, 'and it is the one that was not this employer\'s');
    /* An application another student filed to the deleted posting stays: it records something
       that happened to that student, and applications.posting_id carries no foreign key for
       exactly that reason (027_application_posting_target.sql). */
    assert.strictEqual(store.applications.length, 1, 'the student\'s application is kept');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
});

test('role promotion attaches a sub-admin; head transfer grants full authority and can be reversed', async () => {
  const { ADMIN_SCOPES } = require('../../backend/lib/admin-scopes');
  seedTeam();
  const server = await startServer();
  const call = caller('http://127.0.0.1:' + server.address().port + '/api/v1');
  async function expectStatus(status, ...args) {
    const result = await call(...args);
    assert.strictEqual(result.status, status, `${args[0]} ${args[1]}: ${JSON.stringify(result.json)}`);
    return result.json;
  }
  try {
    const { token: root, user: { id: rootId } } = await expectStatus(200, 'POST', '/auth/login', null,
      { email: 'root@huntyourtrack.local', password: PASSWORD });
    const { token: sub, user: candidate } = await expectStatus(201, 'POST', '/auth/register', null,
      { name: 'Head Transfer Candidate', email: 'head-transfer@example.test', password: PASSWORD, role: 'student' });
    const { token: otherSub } = await expectStatus(200, 'POST', '/auth/login', null,
      { email: 'sub2@huntyourtrack.local', password: PASSWORD });
    const candidatePath = '/admin/users/' + candidate.id;
    const rootPath = '/admin/users/' + rootId;
    await expectStatus(403, 'PATCH', candidatePath + '/role', otherSub, { role: 'admin' });
    await expectStatus(200, 'PATCH', candidatePath + '/role', root, { role: 'admin' });
    const team = await expectStatus(200, 'GET', '/admin/team', root);
    assert.equal(team.team.find((m) => m.id === candidate.id).headId, rootId);
    await expectStatus(403, 'GET', '/approvals', sub);
    await expectStatus(200, 'PATCH', candidatePath + '/scopes', root, { scopes: ['view_numbers'] });
    await expectStatus(200, 'GET', '/admin/stats', sub);
    await expectStatus(403, 'GET', '/approvals', sub);
    await expectStatus(200, 'PATCH', candidatePath + '/status', root, { status: 'suspended' });
    await expectStatus(409, 'POST', candidatePath + '/head', root, {});
    await expectStatus(200, 'PATCH', candidatePath + '/status', root, { status: 'active' });
    const { token: incoming } = await expectStatus(200, 'POST', '/auth/login', null,
      { email: candidate.email, password: PASSWORD });
    await expectStatus(200, 'PATCH', rootPath + '/scopes', root, { scopes: ADMIN_SCOPES });

    const allScopes = async (token) => {
      const me = await expectStatus(200, 'GET', '/auth/me', token);
      assert.deepEqual([...me.user.scopes].sort(), [...ADMIN_SCOPES].sort());
      for (const url of ['/approvals', '/admin/reports', '/admin/team', '/admin/sync/latest', '/admin/stats', '/auth/dev-mailbox']) {
        await expectStatus(200, 'GET', url, token);
      }
      // The support scope is checked before the handler requires a title. No notification is sent.
      const answerSupport = await expectStatus(400, 'POST', '/admin/notifications', token, {});
      assert.match(answerSupport.error, /title is required/i);
    };
    const provisioned = (who) => ({ name: 'Governance Check ' + who, email: who + '@example.test', password: PASSWORD, scopes: ['view_numbers'] });
    const cannotGovern = async (token, suffix, selfPath, peerPath) => {
      for (const [method, url, body] of [
        ['POST', '/auth/admin/provision', provisioned(suffix)],
        ['PATCH', selfPath + '/scopes', { scopes: ADMIN_SCOPES }],
        ['POST', peerPath + '/head', {}],
      ]) {
        const refused = await expectStatus(403, method, url, token, body);
        assert.match(refused.error, /only the head administrator/i);
      }
    };
    await allScopes(root);
    const first = await expectStatus(200, 'POST', candidatePath + '/head', root, {});
    assert.strictEqual(first.user.adminHeadId, null);
    assert.deepEqual([...first.user.scopes].sort(), [...ADMIN_SCOPES].sort());
    await allScopes(incoming);
    await expectStatus(201, 'POST', '/auth/admin/provision', incoming, provisioned('incoming-head'));
    await expectStatus(200, 'PATCH', rootPath + '/scopes', incoming, { scopes: ADMIN_SCOPES });
    await cannotGovern(root, 'former-head', rootPath, candidatePath);

    const back = await expectStatus(200, 'POST', rootPath + '/head', incoming, {});
    assert.strictEqual(back.user.adminHeadId, null);
    await allScopes(root);
    await expectStatus(201, 'POST', '/auth/admin/provision', root, provisioned('restored-head'));
    await cannotGovern(incoming, 'former-incoming', candidatePath, rootPath);
    await expectStatus(200, 'PATCH', candidatePath + '/scopes', root, { scopes: ['view_numbers'] });
    await expectStatus(403, 'GET', '/approvals', incoming);
    const after = await expectStatus(200, 'GET', '/admin/team', root);
    assert.equal(after.team.find((m) => m.id === candidate.id).headId, rootId);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
});
