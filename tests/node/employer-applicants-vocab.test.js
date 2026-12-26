'use strict';
/*
 * An employer sees every application to its postings, whatever type the application carries.
 *
 * A Job posted here is applied to with target_type 'job', and the lite employer applicants list
 * filtered for 'internship' and 'posting' only - so the student was invisible to the employer while
 * the same posting applied to as 'internship' appeared. Measured on a running stack before the fix:
 *   targetType 'job'        -> 201 created, employer applicants: 0 rows
 *   targetType 'internship' -> 201 created, employer applicants: 1 row
 *
 * The two requests are the test, because the bug was a difference between two values that both
 * looked right. The catalogue case is here as well: a job application that names a catalogue id is
 * not an application to a posting and must not appear, whatever its type - that is what the posting
 * lookup guards, and it is the half that stops this fix from becoming "show everything".
 *
 *   node --test tests/employer-applicants-vocab.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const STATE_FILE = path.join(os.tmpdir(), `hyt-emp-apps-${process.pid}-${Date.now()}.json`);
process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = STATE_FILE;
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';

const PASSWORD = 'EmpAppsLocal2026!';

function seed() {
  const { loadState, saveState } = require('../../backend/lite/state');
  const state = loadState();
  const hash = bcrypt.hashSync(PASSWORD, 10);
  const add = (email, name, role) => {
    if (state.users.some((u) => u.email === email)) return state.users.find((u) => u.email === email);
    state.seq = Number(state.seq || 1) + 1;
    const row = { id: state.seq, uuid: 'uuid-' + email, email, full_name: name, password_hash: hash, role, status: 'active', admin_head_id: null, scopes: [], created_at: '2026-12-01T00:00:00.000Z' };
    state.users.push(row);
    return row;
  };
  add('employer@example.com', 'Hana Fathy', 'employer');
  add('studenta@example.com', 'Salma Ibrahim', 'student');
  add('studentb@example.com', 'Yara Mostafa', 'student');
  saveState();
}

test('a Job application to a posting appears, a catalogue job does not, and the dialog sends the real type', async () => {
  seed();
  const { createApp } = require('../../backend/app');
  const { loadState, saveState } = require('../../backend/lite/state');
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const call = async (method, route, token, body) => {
    const res = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json };
  };
  const signIn = async (email) => (await call('POST', '/auth/login', null, { email, password: PASSWORD })).json.token;

  try {
    const employer = await signIn('employer@example.com');
    const a = await signIn('studenta@example.com');
    const b = await signIn('studentb@example.com');

    /* a live posting owned by this employer, written straight into the store */
    const state = loadState();
    const posting = {
      posting_id: 'post-vocab-1', employer_user_id: state.users.find((u) => u.email === 'employer@example.com').id,
      employer_name: 'Hana Fathy', title: 'Data Analyst', org: 'Fathy Analytics', kind: 'Job', faculty: 'Computing',
      location: 'Cairo', deadline: '2027-10-31', apply_url: 'https://example.com/v', description: 'd', seat: 'Employer seat',
      status: 'approved_permanent', decided_by: 1, decided_at: '2026-12-01T00:00:00.000Z', created_at: '2026-12-01T00:00:00.000Z',
    };
    state.postings = (state.postings || []).filter((p) => p.posting_id !== posting.posting_id).concat([posting]);
    state.applications = (state.applications || []).filter((x) => !['post-vocab-1', 'opp-catalogue-job'].includes(String(x.target_id)));
    saveState();

    const asJob = await call('POST', '/applications', a, { targetType: 'job', id: posting.posting_id });
    assert.strictEqual(asJob.status, 201, 'a Job application to a posting is accepted');
    let list = await call('GET', '/employer/applicants', employer);
    assert.strictEqual(list.json.count, 1, 'and the employer sees it - this was 0 before the fix');
    assert.strictEqual(list.json.applicants[0].email, 'studenta@example.com', 'the right student');

    const asInternship = await call('POST', '/applications', b, { targetType: 'internship', id: posting.posting_id });
    assert.strictEqual(asInternship.status, 201, 'the internship-typed request still works');
    list = await call('GET', '/employer/applicants', employer);
    assert.strictEqual(list.json.count, 2, 'both applications are listed, not one');

    /* a catalogue job is not an application to this employer's posting */
    const catalogue = (await call('GET', '/jobs?limit=1', a)).json;
    const catRows = (catalogue && (catalogue.jobs || catalogue.opportunities || catalogue.items)) || [];
    if (catRows.length) {
      const catApply = await call('POST', '/applications', a, { targetType: 'job', id: catRows[0].id });
      assert.strictEqual(catApply.status, 201, 'the catalogue application is recorded');
      const after = await call('GET', '/employer/applicants', employer);
      assert.strictEqual(after.json.count, 2, 'and it does not appear in the employer\'s list');
    }

    /* the dialog sends the opportunity's own kind rather than the word internship */
    const src = fs.readFileSync(path.join(__dirname, '..', '../frontend/js/components.js'), 'utf8');
    assert.match(src, /applications\.add\(applyTargetType\(\)/, 'the apply call sends the real type');
    assert.match(src, /overlay\.dataset\.targetType = opp\.type === 'job'/, 'taken from the opportunity the dialog was opened for');
    assert.doesNotMatch(src, /applications\.add\('internship'/, 'and the hardcoded internship is gone');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
});
