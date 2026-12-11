'use strict';
/**
 * The test seats a person needs to exercise every surface of the product by hand: one head
 * administrator, the sub-admins under it, students, and employers.
 *
 * Why a script and not part of the ordinary seed: the password these accounts share is the demo
 * password this repository publishes, and a fresh database should not come up with an
 * administrator anybody who reads the README can sign in as. So they are created only when
 * somebody asks for them - `node scripts/local/test-accounts.js` on a MySQL stack, or
 * SEED_TEST_ACCOUNTS=true on a lite one - and the script prints the credentials it made so the
 * person typing them does not have to go looking.
 *
 * The shape of the team is the point:
 *
 *   root@huntyourtrack.local        heads itself - the one head administrator
 *   sub1..sub4@huntyourtrack.local  each answers to root, which is what makes the delete rule
 *                                   (backend/lib/admin-hierarchy.js) something you can watch happen
 *
 * Seeding is idempotent: an account that already exists is left exactly as it is, password
 * included, so re-running never duplicates a seat or resets a password somebody changed.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { one, queryAll, transaction } = require('../db/mysql');
const { uniqueUsername } = require('../lib/accounts');
const { ADMIN_SCOPES } = require('../lib/admin-scopes');
const env = require('../config/env');

/* The demo password the README already publishes for the seeded student, employer and provider
   seats. One password for every test seat, deliberately: these are typed by hand and searched for
   in the interface, and a second password to remember is a second way to get the demo wrong. */
const TEST_PASSWORD = String(process.env.TEST_ACCOUNT_PASSWORD || 'HuntYourTrack2026!');

const ROOT = 'root@huntyourtrack.local';
const STUDENT = 'student@huntyourtrack.local';

/* The one head administrator, four sub-admins under it, three students and three employers. The
   sub-admins hold different scopes on purpose: a demo that shows four identical accounts shows
   nothing about the permission model, and the delete rule is easier to see when the subs are not
   interchangeable. */
const TEST_ACCOUNTS = [
  /* ONE head administrator: every permission the console offers, and the only account that may
     provision another administrator, change one's permissions, or make one the head over the
     others. It is the account that hands out the supervision. */
  { email: ROOT, full_name: 'Youssef Kamal', role: 'admin', faculty: 'administration', department: 'platform-ops', country: 'Egypt', scopes: ADMIN_SCOPES, head: null },
  /* THREE sub-admins, each scoped to one part of the work and none of them holding manage_users.
     That is the difference the hierarchy is for: a sub-admin runs the moderation queue, or answers
     support, or looks after the catalogue - it cannot mint administrators, widen its own
     permissions, or promote itself, and the server refuses all three (backend/lib/admin-hierarchy.js
     and the guards in both route layers). */
  { email: 'sub1@huntyourtrack.local', full_name: 'Mariam Adel', role: 'admin', faculty: 'administration', department: 'moderation', country: 'Egypt', scopes: ['moderate_reports', 'approve_posts', 'view_numbers'], head: ROOT },
  { email: 'sub2@huntyourtrack.local', full_name: 'Tarek Saleh', role: 'admin', faculty: 'administration', department: 'support', country: 'Egypt', scopes: ['answer_support', 'view_numbers'], head: ROOT },
  { email: 'sub3@huntyourtrack.local', full_name: 'Dina Farouk', role: 'admin', faculty: 'administration', department: 'catalogue', country: 'Egypt', scopes: ['manage_catalogue', 'view_numbers'], head: ROOT },
  /* THREE students, for the search work: names that read like people rather than fixtures, so one
     can be signed in as and searched for by another. */
  { email: 'student1@huntyourtrack.local', full_name: 'Salma Ibrahim', role: 'student', faculty: 'computers-ai', department: 'Computer Science', country: 'Egypt' },
  { email: 'student2@huntyourtrack.local', full_name: 'Yara Mostafa', role: 'student', faculty: 'engineering', department: 'Software Engineering', country: 'Egypt' },
  { email: 'student3@huntyourtrack.local', full_name: 'Ziad Ashraf', role: 'student', faculty: 'computers-ai', department: 'Data Science', country: 'Egypt' },
];

/* The three employer seats the first ask named are NOT in this list: the account set he described
   is four administrators and three students, seven in total, and adding employers would make it
   ten. The employer seat a demo already has (employer@huntyourtrack.local) still exists, and an
   employer is one line in the list above if he wants three more. */


/** The username an address gets, by the same rule lib/accounts.js applies to a registration. */
function usernameFor(email) {
  const local = String(email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '');
  return local.slice(0, 56) || 'user';
}

/**
 * Create the seats. Returns what was created and what was already there, so a caller can say both
 * instead of implying a second run did something.
 */
async function seedTestAccountsMysql({ password = TEST_PASSWORD } = {}) {
  if (String(env.nodeEnv).toLowerCase() === 'production') {
    throw new Error('Refusing to seed known-password test accounts with NODE_ENV=production.');
  }
  const hash = await bcrypt.hash(password, env.auth.bcryptRounds);
  const out = { created: [], present: [], password };

  /* The head first: every sub-admin points at its row, so it has to exist before them. */
  for (const account of TEST_ACCOUNTS) {
    const email = account.email.toLowerCase();
    const existing = await one('SELECT id, role, admin_head_id FROM app_users WHERE email = ?', [email]);
    if (existing) {
      out.present.push({ email, role: existing.role });
      continue;
    }
    const head = account.head
      ? await one('SELECT id FROM app_users WHERE email = ?', [account.head.toLowerCase()])
      : null;
    if (account.head && !head) {
      throw new Error(`[test-accounts] ${email} answers to ${account.head}, which does not exist. Seed the head first.`);
    }
    const id = await transaction(async (conn) => {
      const [res] = await conn.execute(
        `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, faculty, department, country, admin_head_id, email_verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          crypto.randomUUID(), await uniqueUsername(email), email, hash, account.full_name, account.role,
          account.faculty || null, account.department || null, account.country || null,
          head ? head.id : null,
        ]
      );
      for (const scope of account.scopes || []) {
        await conn.execute(
          'INSERT IGNORE INTO admin_scopes (user_id, scope, granted_by) VALUES (?, ?, ?)',
          [res.insertId, scope, head ? head.id : null]
        );
      }
      return res.insertId;
    });
    out.created.push({ email, role: account.role, id, head: account.head || null });
  }
  return out;
}

/**
 * Empty a student account of everything it holds, and keep the account.
 *
 * "Empty" means the activity: saved items, follows, applications, enrolments, completions,
 * verifications, notifications and saved roadmaps. The profile row is left alone - the name,
 * faculty and onboarding answers are the account, not something it collected - and the caller is
 * told the counts so the difference between "emptied" and "emptied the things I meant" is visible.
 */
async function emptyStudentActivityMysql(email = STUDENT) {
  const account = await one('SELECT id, email FROM app_users WHERE email = ?', [String(email).toLowerCase()]);
  if (!account) throw new Error(`[test-accounts] there is no account for ${email}.`);
  const tables = [
    'saved_items', 'follows', 'applications', 'course_completions',
    'student_course_enrollments', 'completion_verifications', 'notifications', 'user_roadmaps',
  ];
  const removed = {};
  await transaction(async (conn) => {
    for (const table of tables) {
      const [res] = await conn.execute(`DELETE FROM ${table} WHERE user_id = ?`, [account.id]);
      removed[table] = Number((res && res.affectedRows) || 0);
    }
  });
  return { email: account.email, removed };
}

/** The credentials as a person needs to read them: what to type, and what it signs in as. */
function credentialsTable({ password = TEST_PASSWORD } = {}) {
  const rows = TEST_ACCOUNTS.map((a) => ({
    email: a.email,
    username: usernameFor(a.email),
    password,
    role: a.role,
    reportsTo: a.head || (a.role === 'admin' ? 'heads the team' : '-'),
  }));
  return rows;
}

function credentialsText({ password = TEST_PASSWORD } = {}) {
  const rows = credentialsTable({ password });
  const width = Math.max(...rows.map((r) => r.email.length));
  return [
    'email'.padEnd(width) + '  username' + ' '.repeat(4) + 'role      password                reports to',
    '-'.repeat(width + 78),
    ...rows.map((r) => `${r.email.padEnd(width)}  ${r.username.padEnd(12)}${r.role.padEnd(10)}${r.password.padEnd(24)}${r.reportsTo}`),
  ].join('\n');
}

module.exports = {
  TEST_ACCOUNTS,
  TEST_PASSWORD,
  ROOT,
  STUDENT,
  usernameFor,
  seedTestAccountsMysql,
  emptyStudentActivityMysql,
  credentialsTable,
  credentialsText,
};
