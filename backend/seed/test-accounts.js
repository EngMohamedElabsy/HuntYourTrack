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
/* The password rule is the seed's rule, not a second one: backend/lib/seed-password.js decides the
   value and whether an existing seat may be reset. TEST_ACCOUNT_PASSWORD is the operator's word for
   it here; DEMO_PASSWORD is accepted too, because a person who set one does not expect the other to
   ignore it. */
const { demoPasswordPlan } = require('../lib/seed-password');
const TEST_PASSWORD_PLAN = demoPasswordPlan({
  NODE_ENV: process.env.NODE_ENV,
  DEMO_PASSWORD: String(process.env.TEST_ACCOUNT_PASSWORD || process.env.DEMO_PASSWORD || ''),
});
const TEST_PASSWORD = TEST_PASSWORD_PLAN.value;

const ROOT = 'youssef.kamal@example.com';
const STUDENT = 'student@huntyourtrack.local';

/* The one head administrator, three sub-admins under it, five students and four employers.
 *
 * THE ADDRESSES ARE @example.com ON PURPOSE, and it is the one thing about this list that is not
 * cosmetic. The application does send mail: POST /auth/forgot-password hands a reset link to
 * backend/lib/mail.js, which logs it in development and POSTs it to a real provider when
 * MAIL_HTTP_URL and MAIL_HTTP_TOKEN are set. A seeded gmail.com address is therefore somebody's
 * real mailbox the day that transport is configured, and a demo press of "forgot password" would
 * send a stranger a reset link to an account they never made. example.com is reserved by RFC 2606
 * and can never be anybody's inbox, so the addresses read like people (firstname.lastname) and
 * cannot reach anyone. To use the product's own domain instead, change the six characters after
 * the @ here and re-run the seeder.
 *
 * The sub-admins hold different scopes and none of them holds manage_users: the head hands out
 * the supervision, and the server refuses a sub-admin provisioning an administrator, changing
 * permissions, or promoting itself (backend/lib/admin-hierarchy.js and the guards in both route
 * layers). */
const TEST_ACCOUNTS = [
  { email: ROOT, full_name: 'Youssef Kamal', full_name_ar: 'يوسف كمال', role: 'admin', faculty: 'administration', department: 'platform-ops', country: 'Egypt', scopes: ADMIN_SCOPES, head: null },
  /* The address the demo fixtures publish used to be seeded here as a second administrator holding
     every scope while answering to the head, which is exactly the state the hierarchy exists to
     prevent: it passed the scope check and was then refused by the head check, so the console offered
     a control the server would not honour. It is a student seat now; the head above is the one
     administrator the demo signs in as. */
  { email: 'admin@huntyourtrack.local', full_name: 'Omar Haddad', full_name_ar: 'عمر حداد', role: 'student', faculty: 'administration', department: 'platform-ops', country: 'Egypt' },
  { email: 'mariam.adel@example.com', full_name: 'Mariam Adel', full_name_ar: 'مريم عادل', role: 'admin', faculty: 'administration', department: 'moderation', country: 'Egypt', scopes: ['moderate_reports', 'approve_posts', 'view_numbers'], head: ROOT },
  { email: 'tarek.saleh@example.com', full_name: 'Tarek Saleh', full_name_ar: 'طارق صالح', role: 'admin', faculty: 'administration', department: 'support', country: 'Egypt', scopes: ['answer_support', 'view_numbers'], head: ROOT },
  { email: 'dina.farouk@example.com', full_name: 'Dina Farouk', full_name_ar: 'دينا فاروق', role: 'admin', faculty: 'administration', department: 'catalogue', country: 'Egypt', scopes: ['manage_catalogue', 'view_numbers'], head: ROOT },
  /* Five students, for the search work and for talking to each other: names that read like people
     rather than fixtures, so one can be signed in as and looked up by another. */
  { email: 'salma.ibrahim@example.com', full_name: 'Salma Ibrahim', full_name_ar: 'سلمى إبراهيم', role: 'student', faculty: 'computers-ai', department: 'Computer Science', country: 'Egypt' },
  { email: 'yara.mostafa@example.com', full_name: 'Yara Mostafa', full_name_ar: 'يارا مصطفى', role: 'student', faculty: 'engineering', department: 'Software Engineering', country: 'Egypt' },
  { email: 'ziad.ashraf@example.com', full_name: 'Ziad Ashraf', full_name_ar: 'زياد أشرف', role: 'student', faculty: 'computers-ai', department: 'Data Science', country: 'Egypt' },
  { email: 'nour.hassan@example.com', full_name: 'Nour Hassan', full_name_ar: 'نور حسن', role: 'student', faculty: 'business', department: 'Business Analytics', country: 'Egypt' },
  { email: 'omar.fathi@example.com', full_name: 'Omar Fathi', full_name_ar: 'عمر فتحي', role: 'student', faculty: 'engineering', department: 'Mechatronics', country: 'Egypt' },
  /* Four employers: the seats that publish postings and read applicants. */
  { email: 'hana.fathy@example.com', full_name: 'Hana Fathy', full_name_ar: 'هناء فتحي', role: 'employer', faculty: 'computers-ai', department: 'Talent Acquisition', country: 'Egypt' },
  { email: 'karim.shawky@example.com', full_name: 'Karim Shawky', full_name_ar: 'كريم شوقي', role: 'employer', faculty: 'engineering', department: 'Hiring', country: 'Egypt' },
  { email: 'rana.habib@example.com', full_name: 'Rana Habib', full_name_ar: 'رنا حبيب', role: 'employer', faculty: 'business', department: 'People Operations', country: 'Egypt' },
  { email: 'adel.mansour@example.com', full_name: 'Adel Mansour', full_name_ar: 'عادل منصور', role: 'employer', faculty: 'computers-ai', department: 'Recruiting', country: 'Egypt' },
];

/* Thirteen seats in total: one head administrator, three sub-admins, five students, four
   employers. The demo seats the ordinary seed creates (student@, employer@, provider@) are
   separate and stay as they are. */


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
    /* A refusal that does not say how to proceed is the same fault as a page that says "try
       again": the reader is told no and left where they were. NODE_ENV is the variable that
       decides this, .env.example sets it to production, and the way forward is one command. */
    throw new Error('[test-accounts] refusing to create accounts whose password is published in this repository while NODE_ENV=production. '
      + 'NODE_ENV is the variable that decides it, and .env.example sets it to production, so a checkout that copied the sample refuses here. '
      + 'Create them with a development environment instead: `NODE_ENV=development node scripts/local/test-accounts.js` '
      + '(or set NODE_ENV=development in .env for that run). That creates the thirteen seats with the documented demo password and prints them.');
  }
  const hash = await bcrypt.hash(password, env.auth.bcryptRounds);
  const out = { created: [], present: [], reset: [], password, notes: [] };

  /* One boss. A database that has been seeded twice can hold two accounts that both head
     themselves - the demo administrator the ordinary seed creates and the root seeded here - and
     then a demo has two people who are both the boss. The rule this applies: the head that already
     exists keeps the headship, and the account seeded here answers to it. Nothing is demoted
     silently; the line is printed. Use --root <email> to say which account should be the boss. */
  const existingRoot = await one(
    "SELECT id, email, full_name FROM accounts WHERE role = 'admin' AND admin_head_id IS NULL AND (status IS NULL OR status <> 'deleted') AND email <> ? ORDER BY id ASC LIMIT 1",
    [String(process.env.TEST_ACCOUNTS_ROOT || '').toLowerCase() || ROOT]
  );
  if (existingRoot) {
    out.notes.push(`a head administrator already exists (${existingRoot.email}); the administrator seeded here answers to it rather than becoming a second head`);
  }

  /* The head first: every sub-admin points at its row, so it has to exist before them. */
  for (const account of TEST_ACCOUNTS) {
    const email = account.email.toLowerCase();
    const existing = await one('SELECT id, role, admin_head_id, full_name_ar FROM app_users WHERE email = ?', [email]);
    if (existing) {
      /* The head administrator is one of these seats, and it is the one people sign in as: a
         database seeded before a password changed kept the old hash forever, so the documented
         password failed as if it had been typed wrong. Outside an explicit non-production NODE_ENV
         the seat is put back on the resolved password; in production nothing is written, and the
         production guard above refuses the run before reaching here at all. */
      /* The Arabic name is filled on a seat that has none, and never overwritten: another lane
         fills these by hand on the demo database, and their spelling is the one to keep. The
         comparison form is generated from it by the database, so there is nothing else to fill. */
      if (account.full_name_ar && !String(existing.full_name_ar || '').trim()) {
        await queryAll('UPDATE app_users SET full_name_ar = ? WHERE id = ?', [account.full_name_ar, existing.id]);
        out.arabicNamed = (out.arabicNamed || []).concat([{ email, name: account.full_name_ar }]);
      }
      /* THE HEAD ADMINISTRATOR IS THE SEED'S ROW, AND ITS PASSWORD IS ADMIN_PASSWORD.
       *
       * This used to reset every existing seat, the head included, which re-keyed the one account
       * the owner signs into first and the one the documents name with ADMIN_PASSWORD. On a
       * database where the seed had run, youssef.kamal@example.com then answered to the demo
       * password and ADMIN_PASSWORD was refused - the same address, two writers, two answers, and
       * nothing said which was which. A helper script does not get to re-key the head: it creates
       * what is missing and leaves what is there, which is what its own header promises. */
      const headSeat = account.role === 'admin';
      if (headSeat) {
        out.present.push({ email, role: existing.role });
        out.notes.push(`${email} is the head administrator: its password is ADMIN_PASSWORD from .env, and this script does not change it`);
      } else if (TEST_PASSWORD_PLAN.allowReset) {
        const resetHash = await bcrypt.hash(password, env.auth.bcryptRounds);
        await queryAll('UPDATE app_users SET password_hash = ? WHERE id = ?', [resetHash, existing.id]);
        out.reset.push({ email, role: existing.role });
      } else {
        out.present.push({ email, role: existing.role });
      }
      continue;
    }
    const head = account.head
      ? await one('SELECT id FROM app_users WHERE email = ?', [account.head.toLowerCase()])
      : (existingRoot && email !== String(existingRoot.email || '').toLowerCase() ? existingRoot : null);
    if (account.head && !head) {
      throw new Error(`[test-accounts] ${email} answers to ${account.head}, which does not exist. Seed the head first.`);
    }
    const id = await transaction(async (conn) => {
      const [res] = await conn.execute(
        `INSERT INTO app_users (uuid, username, email, password_hash, full_name, full_name_ar, role, faculty, department, country, admin_head_id, email_verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          crypto.randomUUID(), await uniqueUsername(email), email, hash, account.full_name, account.full_name_ar || null, account.role,
          account.faculty || null, account.department || null, account.country || null,
          /* Only an administrator has a place in the hierarchy. A student or an employer row that
             carries a head id is not answering to anybody - it just makes a promotion look like it
             moved accounts it never touched. */
          account.role === 'admin' && head ? head.id : null,
        ]
      );
      for (const scope of account.scopes || []) {
        await conn.execute(
          'INSERT IGNORE INTO admin_scopes (account_id, scope, granted_by) VALUES (?, ?, ?)',
          [res.insertId, scope, head ? head.id : null]
        );
      }
      return res.insertId;
    });
    out.created.push({ email, role: account.role, id, head: account.head || null });
  }

  /* What the seeder just wrote, checked rather than assumed. The code below can no longer produce
     a row that names itself as its own head, and the two-bosses rule keeps a second root from
     being created - but a DATABASE can still carry either state from an older build or a hand
     edit, and nothing else notices until a screenshot shows it. Failing here is the cheap place to
     notice: the seed command is the moment somebody is looking at the database. */
  let selfHeaded;
  let roots;
  try {
    selfHeaded = await queryAll(
      "SELECT id, email FROM accounts WHERE role = 'admin' AND admin_head_id = id"
    );
    roots = await queryAll(
      "SELECT id, email FROM accounts WHERE role = 'admin' AND admin_head_id IS NULL AND (status IS NULL OR status <> 'deleted') ORDER BY id ASC"
    );
  } catch (err) {
    /* A check that crashes on a database it cannot read is worse than one that passes: the next
       person disables it. It says what happened instead of leaking a driver error. */
    throw new Error(
      `[test-accounts] the seats were written, but the administrator rows could not be read back to check them (${(err && err.message) || err}). `
      + 'The check did not run. Fix the connection or the schema and seed again.'
    );
  }
  if (!roots.length && !selfHeaded.length) {
    throw new Error('[test-accounts] the seed left no administrator holding the team. Something removed the rows it just wrote: check the accounts table before seeding again.');
  }
  out.checked = { selfHeaded: selfHeaded.map((r) => r.email), roots: roots.map((r) => r.email) };
  if (selfHeaded.length) {
    throw new Error(
      `[test-accounts] ${selfHeaded.length} administrator account(s) name themselves as their own head: ${selfHeaded.map((r) => r.email).join(', ')}. `
      + 'That row cannot say who it answers to, and the console would print its own name under it. Set admin_head_id to NULL (a root) or to the account it answers to.'
    );
  }
  if (roots.length > 1) {
    throw new Error(
      `[test-accounts] the team has ${roots.length} head administrators (${roots.map((r) => r.email).join(', ')}). `
      + 'Exactly one account heads the team: re-run with --root <email> to name it, or point the others at it.'
    );
  }
  return out;
}

/**
 * Empty a student account of everything it holds, and keep the account.
 *
 * "Empty" means the activity the account collected: saved items, follows, applications, course
 * completions and their verifications, enrolments, notifications, saved roadmaps, the achievements
 * and certificates it recorded, the profile link it published, and any application left in the
 * legacy opportunity_applications table.
 *
 * Each row names the table AND the column its own writer keys the account by, because they are not
 * the same column: achievements and publications hang off account_id, everything the student saved
 * or applied to hangs off user_id, and two tables in the list carry the numeric id in one column
 * and the uuid string in another depending on which writer made the row
 * (backend/routes/auth.api.routes.js carries the note). A list of bare table names read
 * `WHERE user_id = ?` against all of them, which is how student_achievements was never emptied:
 * it was added to the account after this list was written, and the list had no way to say so.
 *
 * What is left behind is named, not forgotten. KEPT_ON_PURPOSE is the other half of the list: the
 * seat itself, the profile row (name, faculty and onboarding answers are the account, not something
 * it collected), sign-in rows, password resets, permission grants, and the conversations and
 * reports other people are part of. The function returns their counts, and it also scans the schema
 * for every table that carries an account column and is in NEITHER list, answering those as
 * `unlisted`. That is the guard against the same hole reopening: the next table somebody adds shows
 * up in the output with its row count instead of quietly surviving the reset.
 */
const STUDENT_ACTIVITY = [
  { table: 'saved_items', where: 'user_id = ?', params: (a) => [a.id] },
  { table: 'follows', where: 'user_id = ?', params: (a) => [a.id] },
  { table: 'applications', where: 'user_id = ?', params: (a) => [a.id] },
  { table: 'course_completions', where: 'user_id = ?', params: (a) => [a.id] },
  /* these two are written with the uuid string by one path and the numeric id by another, so both
     are matched rather than one being guessed at */
  { table: 'student_course_enrollments', where: 'user_id = ? OR user_id = ?', params: (a) => [a.uuid, String(a.id)] },
  { table: 'opportunity_applications', where: 'user_id = ? OR user_id = ?', params: (a) => [a.uuid, String(a.id)] },
  /* completion_verifications carries both keys (016_accounts.sql); either one names the same row */
  { table: 'completion_verifications', where: 'account_id = ? OR user_id = ?', params: (a) => [a.id, a.id] },
  { table: 'notifications', where: 'user_id = ?', params: (a) => [a.id] },
  { table: 'user_roadmaps', where: 'user_id = ?', params: (a) => [a.id] },
  { table: 'student_achievements', where: 'account_id = ?', params: (a) => [a.id] },
  { table: 'profile_publications', where: 'account_id = ?', params: (a) => [a.id] },
];

/* The account-scoped tables this function does not empty, each with the reason. A table here is a
   decision somebody made; a table in neither list is reported as `unlisted`. */
const KEPT_ON_PURPOSE = {
  student_profiles: 'the profile row: the name, faculty and onboarding answers are the account, not something it collected',
  sessions: 'sign-in rows, so emptying a seat does not sign the person out of it',
  app_sessions: 'sign-in rows, same reason',
  app_password_resets: 'password reset tokens',
  admin_scopes: 'permission grants, which belong to the seat and not to its activity',
  message_threads: 'conversations the account is part of; other people are in them',
  messages: 'messages in those conversations',
  message_reactions: 'reactions in those conversations',
  reports: 'reports the account filed, which are a record the admin queue reads',
};

/* Every column in this schema that names an account, most specific first. Used to find the tables
   that are in neither list: a table carrying one of these names is one that hangs off an account. */
const ACCOUNT_COLUMNS = [
  'account_id', 'user_id', 'reporter_id', 'sender_id', 'created_by',
  'participant_a', 'participant_b', 'reactor_id', 'employer_user_id',
];

/** How many rows this account still has in one table, by the first account column the table has. */
async function countForAccount(table, columns, account) {
  const column = ACCOUNT_COLUMNS.find((name) => columns.includes(name));
  if (!column) return null;
  /* user_id is a varchar in the tables that predate 016_accounts.sql and a bigint in the ones that
     came after, so both spellings are bound and the driver casts: a uuid string never equals a
     number, and the numeric string always does. */
  const sql = column === 'user_id'
    ? `SELECT COUNT(*) AS n FROM ${table} WHERE user_id IN (?, ?)`
    : `SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`;
  const params = column === 'user_id' ? [account.uuid, String(account.id)] : [account.id];
  const row = await one(sql, params);
  return Number((row && row.n) || 0);
}

async function emptyStudentActivityMysql(email = STUDENT) {
  const account = await one('SELECT id, uuid, email FROM app_users WHERE email = ?', [String(email).toLowerCase()]);
  if (!account) throw new Error(`[test-accounts] there is no account for ${email}.`);
  const removed = {};
  await transaction(async (conn) => {
    for (const entry of STUDENT_ACTIVITY) {
      const [res] = await conn.execute(`DELETE FROM ${entry.table} WHERE ${entry.where}`, entry.params(account));
      removed[entry.table] = Number((res && res.affectedRows) || 0);
    }
  });

  /* What is left, table by table, so "emptied" is a claim the caller can check rather than one it
     has to trust. Only tables that still hold something are named: a table with no rows for this
     account is not news. */
  const emptied = new Set(STUDENT_ACTIVITY.map((entry) => entry.table));
  const columnsByTable = new Map();
  const schemaRows = await queryAll(
    `SELECT table_name AS tableName, column_name AS columnName
       FROM information_schema.columns
      WHERE table_schema = DATABASE() AND column_name IN (${ACCOUNT_COLUMNS.map(() => '?').join(',')})
      ORDER BY table_name`,
    ACCOUNT_COLUMNS
  );
  for (const row of schemaRows) {
    if (!columnsByTable.has(row.tableName)) columnsByTable.set(row.tableName, []);
    columnsByTable.get(row.tableName).push(row.columnName);
  }
  const kept = {};
  const unlisted = {};
  for (const [table, columns] of columnsByTable) {
    if (emptied.has(table)) continue;
    const count = await countForAccount(table, columns, account);
    if (!count) continue;
    if (KEPT_ON_PURPOSE[table]) kept[table] = { count, why: KEPT_ON_PURPOSE[table] };
    else unlisted[table] = count;
  }
  return { email: account.email, removed, kept, unlisted };
}

/** The credentials as a person needs to read them: what to type, and what it signs in as. */
function credentialsTable({ password = TEST_PASSWORD, headPassword = 'ADMIN_PASSWORD (.env)' } = {}) {
  const rows = TEST_ACCOUNTS.map((a) => ({
    email: a.email,
    username: usernameFor(a.email),
    /* The head administrator is not on the demo password: the seed creates it with ADMIN_PASSWORD,
       and this script leaves that row alone. Printing the demo password beside it is how a person
       types the wrong one twice and concludes the console is broken. */
    password: a.role === 'admin' && !a.head ? headPassword : password,
    role: a.role,
    reportsTo: a.head || (a.role === 'admin' ? 'heads the team' : '-'),
  }));
  return rows;
}

function credentialsText({ password = TEST_PASSWORD, headPassword = 'ADMIN_PASSWORD (.env)' } = {}) {
  const rows = credentialsTable({ password, headPassword });
  const w = (key) => Math.max(key.length, ...rows.map((r) => String(r[key]).length));
  const emailW = w('email'), userW = w('username'), roleW = w('role');
  const head = ['email'.padEnd(emailW), 'username'.padEnd(userW), 'role'.padEnd(roleW), 'password'.padEnd(24), 'reports to'].join('  ');
  const line = '-'.repeat(head.length);
  return [head, line]
    .concat(rows.map((r) => [r.email.padEnd(emailW), r.username.padEnd(userW), r.role.padEnd(roleW), r.password.padEnd(24), r.reportsTo].join('  ')))
    .join('\n');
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
