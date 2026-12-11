#!/usr/bin/env node
/**
 * Create the test seats - one head administrator, four sub-admins under it, three students and
 * three employers - and print the credentials, so they can be typed by hand and searched for in
 * the interface.
 *
 *   node scripts/local/test-accounts.js                     create the seats, print the credentials
 *   node scripts/local/test-accounts.js --empty-student     also empty student@huntyourtrack.local
 *   node scripts/local/test-accounts.js --password 'Other1!' use another password for all of them
 *
 * Both data layers are served: on a MySQL stack the rows are inserted, on a lite one they are
 * written into the lite state file. A lite server holds that file in memory, so STOP IT FIRST or
 * the next write puts the accounts back the way they were.
 *
 * Re-running is safe: an account that exists is left exactly as it is, password included.
 */
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const env = require(path.join(ROOT, 'backend', 'config', 'env'));
const {
  TEST_ACCOUNTS, TEST_PASSWORD, STUDENT, usernameFor, credentialsText,
  seedTestAccountsMysql, emptyStudentActivityMysql,
} = require(path.join(ROOT, 'backend', 'seed', 'test-accounts'));

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const valueOf = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};
const password = valueOf('--password', TEST_PASSWORD);
const emptyStudent = flag('--empty-student');

async function mysqlIsThere() {
  try {
    const { health } = require(path.join(ROOT, 'backend', 'db', 'mysql'));
    await health();
    return true;
  } catch (err) {
    return false;
  }
}

/* ---------------------------------------------------------------- lite */
function seedLite() {
  const { loadState, saveState, STATE_FILE } = require(path.join(ROOT, 'backend', 'lite', 'state'));
  const bcrypt = require('bcryptjs');
  const { ADMIN_SCOPES } = require(path.join(ROOT, 'backend', 'lib', 'admin-scopes'));
  const state = loadState();
  const created = [];
  const present = [];
  const nextId = () => {
    state.seq = Number(state.seq || 1) + 1;
    return state.seq;
  };
  const hash = bcrypt.hashSync(password, 10);

  for (const account of TEST_ACCOUNTS) {
    const email = account.email.toLowerCase();
    if (state.users.some((u) => String(u.email).toLowerCase() === email)) {
      present.push({ email, role: account.role });
      continue;
    }
    const head = account.head
      ? state.users.find((u) => String(u.email).toLowerCase() === account.head.toLowerCase())
      : null;
    if (account.head && !head) throw new Error(`[test-accounts] ${email} answers to ${account.head}, which does not exist.`);
    state.users.push({
      id: nextId(),
      uuid: crypto.randomUUID(),
      email,
      full_name: account.full_name,
      password_hash: hash,
      role: account.role,
      faculty: account.faculty || null,
      department: account.department || null,
      country: account.country || null,
      provider_slug: null,
      admin_head_id: head ? head.id : null,
      avatar_url: null,
      bio: null,
      email_verified: 1,
      scopes: (account.scopes || []).slice(),
      status: 'active',
      created_at: new Date().toISOString(),
      last_login_at: null,
      demo: true,
    });
    created.push({ email, role: account.role, head: account.head || null });
  }

  let emptied = null;
  if (emptyStudent) {
    const student = state.users.find((u) => String(u.email).toLowerCase() === STUDENT);
    if (!student) throw new Error(`[test-accounts] there is no account for ${STUDENT}.`);
    const id = String(student.id);
    const counts = { saves: 0, follows: 0, applications: 0, notifications: 0, roadmaps: 0 };
    const keep = (arr, pred) => { const out = arr.filter(pred); return [out, arr.length - out.length]; };
    [state.saves, counts.saves] = keep(state.saves || [], (r) => String(r.userId) !== id);
    [state.follows, counts.follows] = keep(state.follows || [], (r) => String(r.userId) !== id);
    [state.applications, counts.applications] = keep(state.applications || [], (r) => String(r.user_id === undefined ? r.userId : r.user_id) !== id);
    [state.notifications, counts.notifications] = keep(state.notifications || [], (r) => String(r.userId) !== id);
    for (const key of Object.keys(state.roadmaps || {})) {
      if (key.startsWith(`${id}::`)) { delete state.roadmaps[key]; counts.roadmaps += 1; }
    }
    emptied = { email: student.email, removed: counts };
  }

  saveState();
  return { mode: 'lite', stateFile: STATE_FILE, created, present, emptied };
}

/* ---------------------------------------------------------------- mysql */
async function seedMysql() {
  const created = await seedTestAccountsMysql({ password });
  const emptied = emptyStudent ? await emptyStudentActivityMysql(STUDENT) : null;
  return { mode: 'mysql', ...created, emptied };
}

async function main() {
  const asked = String(env.databaseMode || 'auto');
  const mysql = asked === 'mysql' ? true : asked === 'lite' ? false : await mysqlIsThere();
  const result = mysql ? await seedMysql() : seedLite();

  console.log(`\nTest seats on the ${result.mode} data layer${result.mode === 'lite' ? ` (${result.stateFile})` : ''}.`);
  if (result.created.length) console.log(`  created: ${result.created.map((a) => a.email).join(', ')}`);
  if (result.present.length) console.log(`  already there, left alone: ${result.present.map((a) => a.email).join(', ')}`);
  if (result.emptied) {
    const counts = Object.entries(result.emptied.removed).filter(([, n]) => n).map(([t, n]) => `${n} ${t}`).join(', ');
    console.log(`  emptied ${result.emptied.email}: ${counts || 'it held nothing'}`);
  }
  if (!mysql) {
    console.log('  (a lite server holds this file in memory - if one is running, restart it so it reads these rows)');
  }
  console.log('\nSign in with the EMAIL. The username is a handle the API keeps, not a sign-in field.\n');
  console.log(credentialsText({ password }));
  console.log('');
  if (mysql) {
    const { pool } = require(path.join(ROOT, 'backend', 'db', 'mysql'));
    try { await pool.end(); } catch (err) { /* nothing was open */ }
  }
}

main().catch((err) => {
  console.error(err && err.message ? err.message : err);
  process.exit(1);
});
