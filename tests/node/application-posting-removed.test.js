'use strict';
/*
 * An application outlives the posting it was filed against.
 *
 * Deleting an employer removes its postings, and the applications students filed to them stay -
 * deliberately: the application is the student's record of something that happened to them, not a
 * child row of the posting. What is left is a row naming an id nothing can resolve, and the page
 * used to print its fallback word for it, "Opportunity", which reads like a title.
 *
 * So the read marks the row: postingRemoved true when the application names an employer posting and
 * no posting row exists for it, false while the posting is there. This holds both cases, which is
 * the point - a marker that were true whenever a title was missing would also fire for a catalogue
 * row the page had not loaded.
 *
 *   node --test tests/application-posting-removed.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const STATE_FILE = path.join(os.tmpdir(), `hyt-app-removed-${process.pid}-${Date.now()}.json`);
process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = STATE_FILE;
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';

const PASSWORD = 'AppRemovedLocal2026!';

function seed() {
  const { loadState, saveState } = require('../../backend/lite/state');
  const state = loadState();
  const hash = bcrypt.hashSync(PASSWORD, 10);
  if (!state.users.some((u) => u.email === 'student@example.com')) {
    state.seq = Number(state.seq || 1) + 1;
    state.users.push({ id: state.seq, uuid: 'uuid-student', email: 'student@example.com', full_name: 'Salma Ibrahim', password_hash: hash, role: 'student', status: 'active', admin_head_id: null, scopes: [], created_at: '2026-12-01T00:00:00.000Z' });
  }
  saveState();
}

test('a live posting application resolves, and the same row is marked once the posting is gone', async () => {
  seed();
  const { createApp } = require('../../backend/app');
  const { loadState, saveState } = require('../../backend/lite/state');
  const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const call = async (method, route, token, body) => {
    const res = await fetch(base + route, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, json };
  };

  try {
    const token = (await call('POST', '/auth/login', null, { email: 'student@example.com', password: PASSWORD })).json.token;
    assert.ok(token, 'the student signs in');

    /* a posting that exists, and an application filed against it */
    const state = loadState();
    const posting = {
      posting_id: 'post-test-live', employer_user_id: 999, employer_name: 'Fathy Analytics',
      title: 'Junior Data Analyst', org: 'Fathy Analytics', kind: 'Job', faculty: 'Computing',
      location: 'Cairo', deadline: '2027-01-31', apply_url: 'https://example.com/a', description: 'd',
      seat: 'Employer seat', status: 'approved_permanent', decided_by: 1, decided_at: '2026-12-01T00:00:00.000Z',
      created_at: '2026-12-01T00:00:00.000Z',
    };
    state.postings = (state.postings || []).filter((p) => p.posting_id !== posting.posting_id).concat([posting]);
    state.applications = (state.applications || []).filter((a) => a.target_id !== posting.posting_id);
    state.applications.push({ id: 9001, user_id: state.users.find((u) => u.email === 'student@example.com').id, target_type: 'job', target_id: posting.posting_id, status: 'submitted', submitted_at: '2026-12-01T00:00:00.000Z' });
    saveState();

    const live = await call('GET', '/applications', token);
    const liveRow = (live.json.applications || []).find((a) => String(a.target_id) === posting.posting_id);
    assert.ok(liveRow, 'the application is in the read');
    assert.strictEqual(liveRow.postingRemoved, false, 'a posting that exists is not marked as removed');
    assert.strictEqual(liveRow.job_title, 'Junior Data Analyst', 'and it still resolves to its title');

    /* the employer is deleted: the posting row goes, the application stays */
    const after = loadState();
    after.postings = (after.postings || []).filter((p) => p.posting_id !== posting.posting_id);
    saveState();

    const gone = await call('GET', '/applications', token);
    const goneRow = (gone.json.applications || []).find((a) => String(a.target_id) === posting.posting_id);
    assert.ok(goneRow, 'the application survives the posting, because it is the student record');
    assert.strictEqual(goneRow.postingRemoved, true, 'and the read says the posting it names is gone');
    assert.strictEqual(goneRow.job_title, null, 'with no title invented for it');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
});
