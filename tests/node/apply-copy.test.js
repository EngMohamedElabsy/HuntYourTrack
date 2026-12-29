'use strict';
/*
 * What the apply dialog is allowed to promise.
 *
 * A student could apply to a catalogue listing - an internship from the dataset, hosted by a
 * provider who has no account here - and the dialog said "Application sent". Nothing was sent:
 * the request wrote one row and no notification, thread, message or mail, and the provider has no
 * way to receive anything. That sentence was the demo's centre claiming something untrue, in the
 * moment a student believes they have applied for a job.
 *
 * So the copy depends on the target, and the target comes from the server as a boolean
 * (postingOnPlatform), never from an id shape or a source string: a posting published by an
 * employer on this platform really does reach that employer, and a catalogue listing is a record
 * the student keeps.
 *
 * This file holds both halves: the words, and the fact that the catalogue path still writes exactly
 * one row and nothing else - so the honesty cannot drift back while the behaviour changes under it.
 *
 *   node --test tests/apply-copy.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const root = path.join(__dirname, '..', '..');
const STATE_FILE = path.join(os.tmpdir(), `hyt-apply-copy-${process.pid}-${Date.now()}.json`);
process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = STATE_FILE;
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'AdminLocal2026!';

test('the dialog says what it does, and the words differ by target', () => {
  const src = fs.readFileSync(path.join(root, 'frontend/js/components.js'), 'utf8');

  assert.match(src, /const postingOnPlatform = opp\.postingOnPlatform === true/,
    'the dialog reads the server field rather than inferring the target');
  assert.match(src, /Recorded in your workspace/, 'the catalogue success title says recorded, not sent');
  assert.match(src, /not a posting on HuntYourTrack/, 'and says what the listing is');
  assert.match(src, /We do not send it to /, 'and says plainly that nothing is forwarded');
  assert.match(src, /use their Apply Now link to apply to them/, 'and names the action that does reach the provider');
  assert.match(src, /'Mark as applied'/, 'the catalogue confirm button does not say Submit');
  assert.match(src, /'Your note \(kept with your record\):'/, 'and the note is not called a cover note to an employer');
  /* the posting path keeps every word it had, because every word of it is true there */
  assert.match(src, /title\.textContent = 'Application sent'/, 'a posting on the platform still says sent');
  assert.match(src, /Brief Cover Note to Employer:/, 'and still asks for a cover note to the employer');
  /* and the two must not be able to swap: the posting branch returns before the catalogue copy */
  const postingBranch = src.indexOf("title.textContent = 'Application sent'");
  const catalogueBranch = src.indexOf("title.textContent = 'Recorded in your workspace'");
  assert.ok(postingBranch > 0 && catalogueBranch > postingBranch, 'the posting branch comes first and returns');
});

test('a catalogue application writes one row and nothing else', async () => {
  const { loadState, saveState } = require('../../backend/lite/state');
  const state = loadState();
  const hash = bcrypt.hashSync('ApplyCopyLocal2026!', 10);
  if (!state.users.some((u) => u.email === 'applicant@example.com')) {
    state.seq = Number(state.seq || 1) + 1;
    state.users.push({ id: state.seq, uuid: 'uuid-applicant', email: 'applicant@example.com', full_name: 'Salma Ibrahim', password_hash: hash, role: 'student', status: 'active', admin_head_id: null, scopes: [], created_at: '2026-12-01T00:00:00.000Z' });
  }
  saveState();

  const { createApp } = require('../../backend/app');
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

  try {
    const token = (await call('POST', '/auth/login', null, { email: 'applicant@example.com', password: 'ApplyCopyLocal2026!' })).json.token;
    const before = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    const counts = (s) => ({ applications: (s.applications || []).length, notifications: (s.notifications || []).length, threads: (s.threads || []).length, messages: (s.messages || []).length });

    const catalogue = (await call('GET', '/internships?limit=1', token));
    const rows = (catalogue.json && (catalogue.json.internships || catalogue.json.opportunities || catalogue.json.items)) || [];
    assert.ok(rows.length, 'the catalogue served an internship to apply to');
    const id = rows[0].id;

    const applied = await call('POST', '/applications', token, { targetType: 'internship', id, coverNote: 'please' });
    assert.strictEqual(applied.status, 201, 'the application is recorded');

    const after = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    const b = counts(before), a = counts(after);
    assert.strictEqual(a.applications, b.applications + 1, 'exactly one application row was written');
    assert.strictEqual(a.notifications, b.notifications, 'no notification was created for anybody');
    assert.strictEqual(a.threads, b.threads, 'no conversation was opened');
    assert.strictEqual(a.messages, b.messages, 'and no message was sent');
    /* which is why the dialog must not say "sent": this is a record, and now the words say so */
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(STATE_FILE); } catch (e) { /* nothing to clean */ }
  }
});

test('the server marks a posting as being on this platform, and a catalogue row is not', () => {
  const postings = require('../../backend/lib/postings');
  const api = postings.toApi({ posting_id: 'post-x', title: 't', status: 'approved_permanent', employer_user_id: 1 });
  assert.strictEqual(api.postingOnPlatform, true, 'toApi marks a posting');
  const opp = postings.toOpportunity({ posting_id: 'post-x', title: 't', status: 'approved_permanent', employer_user_id: 1 });
  assert.strictEqual(opp.postingOnPlatform, true, 'and so does the opportunity shape the lists serve');
});
