'use strict';
/**
 * Expired sessions are swept when the account signs in.
 *
 * Every sign-in inserts a session row and nothing else ever deleted an expired one: the list
 * filters them out, so the panel looked right while the table grew forever. The sweep is on the
 * sign-in path and scoped to the account signing in, so it is a range on one user's rows -
 * `ix_sessions_user (user_id, expires_at)` covers it - and never a scan of the table.
 *
 * Measured on a lite store with a 2-second TTL: register 1 row, five sign-ins 6 rows, wait past the
 * TTL 6 rows (nothing swept yet), one more sign-in 1 row.
 *
 * Run: node --test tests/session-sweep.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.TOKEN_TTL_SECONDS = '2';
const STATE_FILE = path.join(os.tmpdir(), `hyt-sweep-test-${process.pid}.json`);
process.env.LITE_STATE_FILE = STATE_FILE;

const { createApp } = require('../../backend/app');

let server = null;
let base = '';

async function boot() {
  try { fs.unlinkSync(STATE_FILE); } catch (err) { /* nothing there yet */ }
  const app = createApp({ mode: 'lite' });
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
}

const post = async (pathname, body, token) => {
  const res = await fetch(base + pathname, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}),
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

const rowsFor = (email) => {
  const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  const user = (state.users || []).find((u) => u.email === email);
  if (!user) return -1;
  return (state.sessions || []).filter((s) => String(s.userId) === String(user.id)).length;
};

test.before(boot);
test.after(async () => { if (server) await new Promise((r) => server.close(r)); });

test('signing in sweeps this account\'s expired rows and leaves another account alone', async () => {
  const stamp = Date.now();
  const mine = { email: `sweep-a-${stamp}@example.test`, password: 'SweepProbe2026!' };
  const other = { email: `sweep-b-${stamp}@example.test`, password: 'SweepProbe2026!' };
  await post('/api/v1/auth/register', { email: mine.email, password: mine.password, name: 'Sweep A', role: 'student' });
  await post('/api/v1/auth/register', { email: other.email, password: other.password, name: 'Sweep B', role: 'student' });

  for (let i = 0; i < 4; i++) await post('/api/v1/auth/login', mine);
  await post('/api/v1/auth/login', other);
  const beforeMine = rowsFor(mine.email);
  const beforeOther = rowsFor(other.email);
  assert.equal(beforeMine, 5, 'register plus four sign-ins is five rows');
  assert.equal(beforeOther, 2, 'the other account has its own rows');

  await new Promise((r) => setTimeout(r, 2500));

  const again = await post('/api/v1/auth/login', mine);
  assert.equal(again.status, 200, 'the sign-in itself still works');
  assert.equal(rowsFor(mine.email), 1, 'the expired rows are gone and only the new session is left');
  assert.equal(rowsFor(other.email), beforeOther, 'the other account was not touched by the sweep');
});
