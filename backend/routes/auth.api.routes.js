'use strict';
const express = require('express');
const crypto = require('crypto');
const { mintToken } = require('../lib/token');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { one, query, queryAll, transaction } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const { userOut } = require('../lib/shapes');
const { requireAuth, requireRole, sha256 } = require('../middleware/auth');
const mongo = require('../db/mongo');
const { uniqueUsername } = require('../lib/accounts');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ROLES = new Set(['student', 'employer', 'admin']);

async function issueSession(userId, req) {
  const token = mintToken();
  const sessionId = crypto.randomUUID();
  const ttl = env.auth.ttlSeconds;
  await queryAll(
    `INSERT INTO app_sessions (id, user_id, token_hash, ip, user_agent, expires_at)
     VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [sessionId, userId, sha256(token), req.ip || null, String(req.headers['user-agent'] || '').slice(0, 255), ttl]
  );
  await queryAll('UPDATE app_users SET last_login_at = NOW() WHERE id = ?', [userId]);
  return { token, sessionId, expiresIn: ttl };
}

async function userWithScopes(userId) {
  const row = await one('SELECT * FROM app_users WHERE id = ?', [userId]);
  if (!row) return null;
  const scopes = (await query('SELECT scope FROM admin_scopes WHERE user_id = ?', [userId])).map((r) => r.scope);
  return userOut(row, scopes);
}

router.post('/register', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const name = String(body.name || body.fullName || '').trim();
  const role = ROLES.has(body.role) ? body.role : 'student';

  if (!EMAIL_RE.test(email)) throw new ApiError(400, 'A valid email address is required.');
  if (password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters.');
  if (!name) throw new ApiError(400, 'Your name is required.');
  if (role === 'admin') throw new ApiError(403, 'Admin accounts can only be provisioned by an existing admin.');

  const existing = await one('SELECT id FROM app_users WHERE email = ?', [email]);
  if (existing) throw new ApiError(409, 'An account with this email already exists.');

  const hash = await bcrypt.hash(password, env.auth.bcryptRounds);
  // accounts.username is NOT NULL with no default, and app_users is a view over accounts: an
  // insert that leaves it out fails the row, which is how registration returned 500 on a fresh
  // database. The username is derived from the address, and uniqued against the accounts table.
  const username = await uniqueUsername(email);
  const result = await queryAll(
    `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, faculty, department, country)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), username, email, hash, name, role, body.faculty || null, body.department || null, body.country || null]
  );
  const userId = result.insertId;
  const user = await userWithScopes(userId);
  const session = await issueSession(userId, req);
  await mongo.logEvent('auth.register', { actorId: userId, email, role, ip: req.ip });
  res.status(201).json({ success: true, ...session, user });
}));

router.post('/login', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!email || !password) throw new ApiError(400, 'Email and password are required.');

  const row = await one('SELECT * FROM app_users WHERE email = ?', [email]);
  if (!row) throw new ApiError(401, 'Invalid email or password.');
  const ok = await bcrypt.compare(password, row.password_hash);
  if (!ok) throw new ApiError(401, 'Invalid email or password.');

  const session = await issueSession(row.id, req);
  const user = await userWithScopes(row.id);
  await mongo.logEvent('auth.login', { actorId: row.id, email, role: row.role, ip: req.ip });
  res.json({ success: true, ...session, user });
}));

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  res.json({ success: true, user: await userWithScopes(req.user.id) });
}));

router.get('/session', requireAuth, asyncHandler(async (req, res) => {
  const user = await userWithScopes(req.user.id);
  const session = await one(
    'SELECT id, created_at, expires_at, ip, user_agent FROM app_sessions WHERE token_hash = ? LIMIT 1',
    [sha256(req.user.token)]
  );
  res.json({ success: true, user, session });
}));

async function logout(req, res) {
  await queryAll('UPDATE app_sessions SET revoked_at = NOW() WHERE token_hash = ?', [sha256(req.user.token)]);
  await mongo.logEvent('auth.logout', { actorId: req.user.id });
  res.json({ success: true, loggedOut: true });
}

// GET as well as POST: the first-generation router behind legacy.bridge.js answered
// GET /auth/logout, so a link or a page that navigates to it worked by accident and
// would have stopped working when the bridge goes. Both verbs are requireAuth, so a
// caller without a session still gets 401.
router.post('/logout', requireAuth, asyncHandler(logout));
router.get('/logout', requireAuth, asyncHandler(logout));

router.patch('/profile', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const fields = [];
  const values = [];
  const allowed = {
    name: 'full_name', fullName: 'full_name', faculty: 'faculty', department: 'department',
    avatarUrl: 'avatar_url', bio: 'bio', country: 'country',
  };
  for (const [key, column] of Object.entries(allowed)) {
    if (body[key] !== undefined) {
      fields.push(`${column} = ?`);
      values.push(body[key]);
    }
  }
  if (!fields.length) throw new ApiError(400, 'No editable fields supplied.');
  values.push(req.user.id);
  await queryAll(`UPDATE app_users SET ${fields.join(', ')} WHERE id = ?`, values);
  const user = await userWithScopes(req.user.id);
  await mongo.logEvent('auth.profile.update', { actorId: req.user.id, fields: Object.keys(body) });
  res.json({ success: true, user });
}));

router.post('/admin/provision', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const name = String(body.name || '').trim();
  if (!EMAIL_RE.test(email)) throw new ApiError(400, 'A valid email address is required.');
  if (password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters.');
  if (!name) throw new ApiError(400, 'Name is required.');
  if (await one('SELECT id FROM app_users WHERE email = ?', [email])) {
    throw new ApiError(409, 'An account with this email already exists.');
  }
  const hash = await bcrypt.hash(password, env.auth.bcryptRounds);
  const result = await queryAll(
    `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, faculty, department, email_verified)
     VALUES (?, ?, ?, ?, ?, 'admin', 'administration', 'platform-ops', 1)`,
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, name]
  );
  const scopes = Array.isArray(body.scopes) && body.scopes.length ? body.scopes : ['moderation', 'catalogue', 'users'];
  await transaction(async (conn) => {
    for (const scope of scopes) {
      await conn.execute(
        'INSERT IGNORE INTO admin_scopes (user_id, scope, granted_by) VALUES (?, ?, ?)',
        [result.insertId, scope, req.user.id]
      );
    }
  });
  await mongo.logEvent('admin.provision', { actorId: req.user.id, targetId: result.insertId, scopes });
  res.status(201).json({ success: true, user: await userWithScopes(result.insertId) });
}));

module.exports = router;
