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
/* An explicit yes for a laptop, so the guard stops being a trap: the seats share a published
   password, so a production database is refused unless the person says so with this flag (or
   HYT_LOCAL_DEMO=1). NODE_ENV no longer has to be changed for the command written for a laptop. */
const localDemo = flag('--local-demo') || String(process.env.HYT_LOCAL_DEMO || '') === '1';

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
  const notes = [];

  /* Fails, rather than repairing: a database or state file that carries a state the code can no
     longer produce is a fact somebody needs to see, and the seed command is the moment they are
     looking at it. */
  function checkTeam(current) {
    const admins = (current.users || []).filter((u) => u.role === 'admin' && String(u.status || 'active') !== 'deleted');
    const selfHeaded = admins.filter((u) => Number(u.admin_head_id) === Number(u.id)).map((u) => u.email);
    const roots = admins.filter((u) => u.admin_head_id === null || u.admin_head_id === undefined || u.admin_head_id === '').map((u) => u.email);
    if (selfHeaded.length) {
      throw new Error(`[test-accounts] ${selfHeaded.length} administrator account(s) name themselves as their own head: ${selfHeaded.join(', ')}. `
        + 'That row cannot say who it answers to and the console prints its own name under it. Set admin_head_id to null (a root) or to the account it answers to, then seed again.');
    }
    if (!admins.length) {
      throw new Error('[test-accounts] the state file holds no administrator at all. Something removed the rows the seeder just wrote: check the file before seeding again.');
    }
    if (roots.length > 1) {
      throw new Error(`[test-accounts] the team has ${roots.length} head administrators (${roots.join(', ')}). `
        + 'Exactly one account heads the team: point the others at it (admin_head_id), or re-run with --root <email> to name the one that does.');
    }
    return { selfHeaded, roots };
  }

  /* One boss, the same rule the SQL seeder applies: an account that already heads itself keeps the
     headship, and the root seeded here answers to it instead of becoming a second head. */
  const existingRoot = state.users.find((u) => u.role === 'admin'
    && (u.admin_head_id === null || u.admin_head_id === undefined)
    && String(u.status || 'active') !== 'deleted'
    && String(u.email).toLowerCase() !== String(TEST_ACCOUNTS[0].email).toLowerCase()) || null;
  if (existingRoot) {
    notes.push(`a head administrator already exists (${existingRoot.email}); the administrator seeded here answers to it rather than becoming a second head`);
  }

  for (const account of TEST_ACCOUNTS) {
    const email = account.email.toLowerCase();
    const existing = state.users.find((u) => String(u.email).toLowerCase() === email);
    if (existing) {
      /* The Arabic name is filled on a seat that has none, and never overwritten: the same rule the
         MySQL seeder applies, so a lite stack and a full one carry the same names. */
      if (account.full_name_ar && !String(existing.full_name_ar || '').trim()) {
        existing.full_name_ar = account.full_name_ar;
      }
      present.push({ email, role: account.role });
      continue;
    }
    const head = account.head
      ? state.users.find((u) => String(u.email).toLowerCase() === account.head.toLowerCase())
      : existingRoot;
    if (account.head && !head) throw new Error(`[test-accounts] ${email} answers to ${account.head}, which does not exist.`);
    state.users.push({
      id: nextId(),
      uuid: crypto.randomUUID(),
      email,
      full_name: account.full_name,
      /* The name as the person writes it in Arabic; the search folds it on both sides. */
      full_name_ar: account.full_name_ar || null,
      password_hash: hash,
      role: account.role,
      faculty: account.faculty || null,
      department: account.department || null,
      country: account.country || null,
      provider_slug: null,
      /* only an administrator answers to a head; a student or employer row carries none */
      admin_head_id: account.role === 'admin' && head ? head.id : null,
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
    /* The same list the MySQL side empties, in the same order, plus the two stores this file has
       and the other one does not: achievements and published profile links. Those were missing here
       for the same reason student_achievements was missing in emptyStudentActivityMysql - the store
       was added after this list was written - so a "reset" seat came back with its certificates
       still on it. */
    const counts = { saves: 0, follows: 0, applications: 0, notifications: 0, roadmaps: 0, achievements: 0, profiles: 0 };
    const keep = (arr, pred) => { const out = arr.filter(pred); return [out, arr.length - out.length]; };
    [state.saves, counts.saves] = keep(state.saves || [], (r) => String(r.userId) !== id);
    [state.follows, counts.follows] = keep(state.follows || [], (r) => String(r.userId) !== id);
    [state.applications, counts.applications] = keep(state.applications || [], (r) => String(r.user_id === undefined ? r.userId : r.user_id) !== id);
    [state.notifications, counts.notifications] = keep(state.notifications || [], (r) => String(r.userId) !== id);
    [state.achievements, counts.achievements] = keep(state.achievements || [], (r) => String(r.user_id === undefined ? r.userId : r.user_id) !== id);
    for (const key of Object.keys(state.roadmaps || {})) {
      if (key.startsWith(`${id}::`)) { delete state.roadmaps[key]; counts.roadmaps += 1; }
    }
    for (const key of Object.keys(state.profiles || {})) {
      if (String((state.profiles[key] || {}).userId) === id) { delete state.profiles[key]; counts.profiles += 1; }
    }
    /* What is left, named rather than silently kept: a conversation has other people in it, and a
       report is a record the admin queue reads. */
    const kept = {};
    const leftIn = (rows, field) => (rows || []).filter((r) => String(r[field]) === id).length;
    const threads = leftIn(state.threads, 'userId');
    if (threads) kept.message_threads = { count: threads, why: 'conversations the account is part of; other people are in them' };
    const messages = leftIn(state.messages, 'senderId');
    if (messages) kept.messages = { count: messages, why: 'messages in those conversations' };
    const reports = leftIn(state.reports, 'userId');
    if (reports) kept.reports = { count: reports, why: 'reports the account filed, which are a record the admin queue reads' };
    emptied = { email: student.email, removed: counts, kept, unlisted: {} };
  }

  /* What the state holds, checked rather than assumed - the same two checks the MySQL seeder
     runs, on the way in and on the way out. The code cannot produce a row that names itself as its
     own head or a team with two roots, but a state file can still carry either from an older
     build, and a screenshot is the worst place to find out. */
  const checked = checkTeam(state);

  saveState();
  return { mode: 'lite', stateFile: STATE_FILE, created, present, emptied, notes, checked };
}

/* ---------------------------------------------------------------- mysql */
async function seedMysql() {
  const created = await seedTestAccountsMysql({ password, allowPublishedPassword: localDemo });
  const emptied = emptyStudent ? await emptyStudentActivityMysql(STUDENT) : null;
  return { mode: 'mysql', ...created, emptied };
}

async function main() {
  const asked = String(env.databaseMode || 'auto');
  const mysql = asked === 'mysql' ? true : asked === 'lite' ? false : await mysqlIsThere();
  const result = mysql ? await seedMysql() : seedLite();

  console.log(`\nTest seats on the ${result.mode} data layer${result.mode === 'lite' ? ` (${result.stateFile})` : ''}.`);
  if (result.created.length) console.log(`  created: ${result.created.map((a) => a.email).join(', ')}`);
  if (result.reset && result.reset.length) console.log(`  already there, password reset to the resolved demo password: ${result.reset.map((a) => a.email).join(', ')}`);
  if (result.present.length) console.log(`  already there, left alone: ${result.present.map((a) => a.email).join(', ')}`);
  if (result.notes && result.notes.length) result.notes.forEach((n) => console.log('  ' + n));
  if (result.checked) {
    console.log(`  checked: one head administrator (${result.checked.roots[0]}), and no administrator row names itself as its head`);
  }
  if (result.emptied) {
    const counts = Object.entries(result.emptied.removed).filter(([, n]) => n).map(([t, n]) => `${n} ${t}`).join(', ');
    console.log(`  emptied ${result.emptied.email}: ${counts || 'it held nothing'}`);
    /* Named, so "emptied" is a claim the reader can check. Anything the reset does not know about
       is printed with its count and the fix, because a table that quietly survives a reset is how
       student_achievements stayed on every "empty" seat. */
    const kept = Object.entries(result.emptied.kept || {}).map(([t, v]) => `${v.count} ${t}`);
    if (kept.length) console.log(`  left on purpose (not activity): ${kept.join(', ')}`);
    const unlisted = Object.entries(result.emptied.unlisted || {});
    if (unlisted.length) {
      console.log(`  STILL HOLDS rows in tables this reset does not classify: ${unlisted.map(([t, n]) => `${n} ${t}`).join(', ')}`);
      console.log('    add each one to STUDENT_ACTIVITY (to empty it) or KEPT_ON_PURPOSE (to leave it on purpose) in backend/seed/test-accounts.js');
    }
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
