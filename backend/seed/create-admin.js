'use strict';
/**
 * Create (or promote) an admin account.
 *
 *   node src/seed/create-admin.js --email you@example.com [--name "Your Name"] [--password '...']
 *
 * The password may come from ADMIN_PASSWORD instead of the flag, which keeps it out of the process
 * list; that is the form scripts/admin/ensure-admin.js uses.
 *
 * With no --password a random one is generated and printed once.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { uniqueUsername } = require('../lib/accounts');
const { ADMIN_SCOPES } = require('../lib/admin-scopes');
const env = require('../config/env');
const { one, queryAll, transaction, pool } = require('../db/mysql');
const mongo = require('../db/mongo');

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : true;
}

async function main() {
  const email = String(arg('email', '') || '').trim().toLowerCase();
  if (!email) {
    console.error('Usage: node src/seed/create-admin.js --email you@example.com [--name "Your Name"] [--password "..."]');
    process.exit(1);
  }
  const name = String(arg('name', 'Platform Admin'));
  /* The password may also come from ADMIN_PASSWORD, which is how the container stack hands it over:
     an argument is visible in the process list to anyone who can run ps. */
  const provided = arg('password', process.env.ADMIN_PASSWORD || null);
  const password = typeof provided === 'string' ? provided : crypto.randomBytes(9).toString('base64url');
  if (password.length < 8) {
    console.error('Password must be at least 8 characters.');
    process.exit(1);
  }
  const hash = await bcrypt.hash(password, env.auth.bcryptRounds);
  const existing = await one('SELECT id, role FROM app_users WHERE email = ?', [email]);

  let userId;
  if (existing) {
    userId = existing.id;
    await queryAll("UPDATE app_users SET role = 'admin', password_hash = ?, full_name = ? WHERE id = ?", [hash, name, userId]);
  } else {
    const result = await queryAll(
      `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, faculty, department, email_verified)
       VALUES (?, ?, ?, ?, ?, 'admin', 'administration', 'platform-ops', 1)`,
      [crypto.randomUUID(), await uniqueUsername(email), email, hash, name]
    );
    userId = result.insertId;
  }
  await transaction(async (conn) => {
    for (const scope of ADMIN_SCOPES) {
      await conn.execute('INSERT IGNORE INTO admin_scopes (account_id, scope) VALUES (?, ?)', [userId, scope]);
    }
  });
  await mongo.connect();
  await mongo.logEvent('admin.bootstrap', { actorId: userId, email });
  await mongo.close();
  await pool.end();

  console.log(`[admin] ${existing ? 'updated' : 'created'} admin: ${email}`);
  if (typeof provided !== 'string') console.log(`[admin] generated password: ${password}`);
  console.log('[admin] sign in with POST /api/v1/auth/login');
}

main().catch((err) => {
  console.error('[admin] failed:', err.message);
  process.exit(1);
});
