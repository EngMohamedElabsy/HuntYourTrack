'use strict';
/**
 * The company's own routes: its seat, its team, and the invitations that put somebody on it.
 *
 * Every route here answers for the COMPANY the caller works for, never for the caller's own user
 * id. A seat is resolved by backend/lib/employer-membership.js, which is also the only list of
 * what a role may do - the team screen draws its controls from the permissions this file returns.
 *
 * GET    /employers/me                      the seat, its role, its permissions, and the counts
 * GET    /employers/me/followers            how many accounts follow this company (unchanged)
 * GET    /employers/team                    the people on the account, and the open invitations
 * POST   /employers/invitations             invite an address, at a role
 * GET    /invitations/open                  what a link is, read by a person with no account
 * POST   /invitations/accept                take an invitation up: join, or create the account
 * DELETE /employers/invitations/:id         revoke an invitation that has not been used
 * PATCH  /employers/team/:id                change a member's role
 * DELETE /employers/team/:id                remove a member; their work stays with the company
 */
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const { one, query, queryAll } = require('../db/mysql');
const { ApiError, asyncHandler } = require('../lib/http');
const { optionalAuth, requireAuth, sha256 } = require('../middleware/auth');
const env = require('../config/env');
const mongo = require('../db/mongo');
const followers = require('../lib/employer-followers');
const membership = require('../lib/employer-membership');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITE_TTL_DAYS = 7;
const MAX_NAME = 160;

/* The company's display name.
 *
 * There is no company record, and the account's full_name is the person who registered it - printing
 * that as the company told an invitee they were joining a human being. The organisation a company
 * publishes under is the name an employer typed on its own postings, so that is the name used here,
 * newest posting first, and null when the account has never published one. A null company is not a
 * gap to paper over: the invitation then says who invited them and leaves the company row out. */
async function companyName(companyId) {
  const row = await one(
    `SELECT org FROM employer_postings
      WHERE employer_user_id = ? AND org IS NOT NULL AND org <> ''
      ORDER BY created_at DESC, id DESC LIMIT 1`,
    [companyId]
  );
  return (row && row.org) || null;
}

/* Who sent the invitation, by name, so the invitation can say it. */
async function inviterName(accountId) {
  if (!accountId) return null;
  const row = await one('SELECT full_name FROM accounts WHERE id = ?', [accountId]);
  return (row && row.full_name) || null;
}

/* accounts.username is NOT NULL with no default and app_users is a view over accounts, so an insert
   that leaves it out fails the row. Same derivation as registration: the address, uniqued. */
async function uniqueUsername(email) {
  const base = String(email).split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40) || 'seat';
  for (let n = 1; n < 1000; n += 1) {
    const candidate = n === 1 ? base : `${base}${n}`;
    const taken = await one('SELECT id FROM accounts WHERE username = ?', [candidate]);
    if (!taken) return candidate;
  }
  return `${base}${crypto.randomBytes(3).toString('hex')}`;
}

function seatPayload(company) {
  const role = membership.ROLES[company.role] || null;
  return {
    company: { id: company.companyId, name: company.companyName || null },
    role: company.role,
    roleLabel: role ? role.label : company.role,
    summary: role ? role.summary : null,
    permissions: company.permissions,
    permissionsInWords: company.permissions.map((p) => membership.PERMISSION_WORDS[p] || p),
    roles: membership.roleCatalogue(),
  };
}

/* ---------------------------------------------------------------- the seat
 *
 * The four figures the team screen prints, each from the query named beside it. A number on that
 * screen that this object did not come from does not exist.
 */
async function seatCounts(companyId) {
  const [members, invitations, postings, waiting] = await Promise.all([
    one(
      `SELECT COUNT(*) AS n FROM employer_members WHERE employer_user_id = ? AND status = 'active'`,
      [companyId]
    ),
    one(
      `SELECT COUNT(*) AS n FROM employer_invitations
        WHERE employer_user_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()`,
      [companyId]
    ),
    one('SELECT COUNT(*) AS n FROM employer_postings WHERE employer_user_id = ?', [companyId]),
    one(
      `SELECT COUNT(*) AS n FROM applications a
         JOIN employer_postings p ON p.posting_id = a.posting_id
        WHERE p.employer_user_id = ? AND a.status IN ('submitted','in_review')`,
      [companyId]
    ),
  ]);
  return {
    members: Number((members && members.n) || 0),
    invitations: Number((invitations && invitations.n) || 0),
    postings: Number((postings && postings.n) || 0),
    waiting: Number((waiting && waiting.n) || 0),
    /* What each figure counts, in the reader's words. The team screen prints these under its
       four figures, so they describe the seats, invitations, postings and applications a person
       is looking at; the tables and columns they are counted from stay here, in the queries
       above, where nobody outside this file can read them. */
    sources: {
      members: 'the seats on this company\'s team that are active',
      invitations: 'the ones sent that have not been answered yet',
      postings: 'the ones this company has published',
      waiting: 'the applications to those postings that are waiting on a reply',
    },
    countedAt: new Date().toISOString(),
  };
}

router.get('/employers/me', requireAuth, asyncHandler(async (req, res) => {
  const company = await membership.attachCompany(req);
  if (!company) throw new ApiError(403, 'This account does not work for a company.');
  company.companyName = await companyName(company.companyId);
  const counts = await seatCounts(company.companyId);
  res.json({ success: true, mode: 'mysql', ...seatPayload(company), counts });
}));

router.get('/employers/me/followers', requireAuth, asyncHandler(async (req, res) => {
  const { count, matchedOn, rule } = await followers.followerCount(req.user);
  res.json({ success: true, count, matchedOn, rule });
}));

/* ---------------------------------------------------------------- the team */

router.get('/employers/team', requireAuth, membership.requireCompanyPermission('company.read'), asyncHandler(async (req, res) => {
  const company = req.company;
  /* One row per seat, with what that seat has published and decided. Both counts come from the
     attribution columns 056 added, so the number beside a name is the number of rows that name
     is written on. */
  const members = await queryAll(
    `SELECT m.id, m.role, m.status, m.joined_at, m.removed_at,
            a.id AS account_id, a.full_name, a.email,
            (SELECT COUNT(*) FROM employer_postings p
              WHERE p.employer_user_id = m.employer_user_id AND p.created_by_user_id = m.member_user_id) AS postings,
            (SELECT COUNT(*) FROM applications ap
               JOIN employer_postings p2 ON p2.posting_id = ap.posting_id
              WHERE p2.employer_user_id = m.employer_user_id AND ap.decided_by_user_id = m.member_user_id) AS decisions
       FROM employer_members m
       JOIN accounts a ON a.id = m.member_user_id
      WHERE m.employer_user_id = ?
      ORDER BY (m.role = 'owner') DESC, m.joined_at ASC, m.id ASC`,
    [company.companyId]
  );
  const invitations = await queryAll(
    `SELECT i.id, i.email, i.role, i.created_at, i.expires_at, i.accepted_at, i.revoked_at
       FROM employer_invitations i
      WHERE i.employer_user_id = ?
      ORDER BY i.created_at DESC, i.id DESC`,
    [company.companyId]
  );
  const counts = await seatCounts(company.companyId);
  res.json({
    success: true,
    mode: 'mysql',
    ...seatPayload({ ...company, companyName: await companyName(company.companyId) }),
    counts,
    members: members.map((m) => ({
      id: Number(m.id),
      accountId: Number(m.account_id),
      name: m.full_name || null,
      email: m.email || null,
      role: m.role,
      roleLabel: (membership.ROLES[m.role] || {}).label || m.role,
      status: m.status,
      joinedAt: m.joined_at,
      removedAt: m.removed_at,
      postings: Number(m.postings || 0),
      decisions: Number(m.decisions || 0),
      isYou: String(m.account_id) === String(req.user.id),
    })),
    invitations: invitations.map((i) => ({
      id: Number(i.id),
      email: i.email,
      role: i.role,
      roleLabel: (membership.ROLES[i.role] || {}).label || i.role,
      createdAt: i.created_at,
      expiresAt: i.expires_at,
      state: i.accepted_at ? 'accepted' : (i.revoked_at ? 'revoked' : (new Date(i.expires_at).getTime() < Date.now() ? 'expired' : 'open')),
    })),
  });
}));

/* ---------------------------------------------------------------- invitations */

router.post('/employers/invitations', requireAuth, membership.requireCompanyPermission('team.manage'), asyncHandler(async (req, res) => {
  const company = req.company;
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  const role = String(body.role || 'screener').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new ApiError(400, 'A valid email address is required.');
  if (!membership.isRole(role)) {
    throw new ApiError(400, `role must be one of ${membership.ROLE_NAMES.join(', ')}`);
  }
  /* One live link per address. Issuing a second one revokes the first rather than leaving two
     working links to the same seat. */
  const seated = await one(
    `SELECT m.id FROM employer_members m JOIN accounts a ON a.id = m.member_user_id
      WHERE m.employer_user_id = ? AND m.status = 'active' AND LOWER(a.email) = ? LIMIT 1`,
    [company.companyId, email]
  );
  if (seated) throw new ApiError(409, 'That address already has a seat on this account.');

  await query(
    `UPDATE employer_invitations SET revoked_at = NOW()
      WHERE employer_user_id = ? AND LOWER(email) = ? AND accepted_at IS NULL AND revoked_at IS NULL`,
    [company.companyId, email]
  );

  const token = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const inserted = await queryAll(
    `INSERT INTO employer_invitations (employer_user_id, email, role, token_hash, invited_by, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [company.companyId, email, role, sha256(token), req.user.id, expiresAt]
  );
  await mongo.logEvent('employer.invite', {
    actorId: req.user.id, companyId: company.companyId, email, role, invitationId: inserted.insertId,
  });
  /* The link is returned once, to the person who asked for it. It is not stored in the clear and
     there is no route that reads it back, so a link lost is a link reissued. */
  res.status(201).json({
    success: true,
    mode: 'mysql',
    invitation: { id: Number(inserted.insertId), email, role, roleLabel: (membership.ROLES[role] || {}).label || role, expiresAt },
    acceptUrl: `/pages/invite.html?token=${token}`,
    note: 'This link is shown once. Send it to the person; it works once and expires in 7 days.',
  });
}));

/* What the link is, before anybody acts on it.
 *
 * The acceptance page is opened by someone who is not signed in and has never seen the product, so
 * it has to be able to say who invited them, for which address, at what role, and - when the link
 * cannot be used - why. The token is the secret; this route answers about it and changes nothing.
 */
router.get('/invitations/open', asyncHandler(async (req, res) => {
  const token = String(req.query.token || '').trim();
  if (!token) throw new ApiError(400, 'An invitation token is required.');
  const row = await one(
    `SELECT i.* FROM employer_invitations i WHERE i.token_hash = ? LIMIT 1`,
    [sha256(token)]
  );
  if (!row) throw new ApiError(404, 'No invitation matches this link. Ask the company to send you a new one.');
  if (row.accepted_at) {
    throw new ApiError(410, 'This invitation has already been used. If that was you, sign in; if it was not, ask the company for a new link.', { code: 'INVITATION_GONE' });
  }
  if (row.revoked_at) throw new ApiError(410, 'The company cancelled this invitation. Ask them to send you a new one.', { code: 'INVITATION_GONE' });
  if (new Date(row.expires_at).getTime() < Date.now()) {
    throw new ApiError(410, 'This invitation has expired. Ask the company to send you a new one.', { code: 'INVITATION_GONE' });
  }
  const company = await companyName(row.employer_user_id);
  res.json({
    success: true,
    mode: 'mysql',
    invitation: {
      email: row.email,
      role: row.role,
      roleLabel: (membership.ROLES[row.role] || {}).label || row.role,
      summary: (membership.ROLES[row.role] || {}).summary || null,
      expiresAt: row.expires_at,
      /* Null when the account has published nothing: the page then leaves the company row out
         rather than printing the account holder's name in it. */
      company: company ? { id: Number(row.employer_user_id), name: company } : null,
      invitedBy: await inviterName(row.invited_by),
    },
  });
}));

router.post('/invitations/accept', optionalAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const token = String(body.token || '').trim();
  if (!token) throw new ApiError(400, 'An invitation token is required.');
  const invitation = await one(
    `SELECT * FROM employer_invitations
      WHERE token_hash = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW() LIMIT 1`,
    [sha256(token)]
  );
  if (!invitation) {
    throw new ApiError(404, 'This invitation is not open: it was used, revoked or has expired. Ask the company for a new one.');
  }
  const email = String(invitation.email || '').trim().toLowerCase();

  let accountId = null;
  let created = false;
  if (req.user) {
    const mine = String(req.user.email || '').trim().toLowerCase();
    if (mine !== email) {
      throw new ApiError(403, `This invitation is for ${email}. Sign in as that account, or open the link in a browser where you are not signed in to set that account up.`);
    }
    accountId = req.user.id;
  } else {
    /* No session: the invitation is how this person gets an account. They choose the password, so
       the company never knows it and there is no generated secret to leak. */
    const name = String(body.name || '').trim();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!name) throw new ApiError(400, 'Your name is required.');
    if (name.length > MAX_NAME) throw new ApiError(400, `Name must be ${MAX_NAME} characters or fewer.`);
    if (password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters.');
    const existing = await one('SELECT id FROM app_users WHERE email = ?', [email]);
    if (existing) {
      throw new ApiError(409, 'An account with this email already exists. Sign in and open the link again.');
    }
    const hash = await bcrypt.hash(password, env.auth.bcryptRounds);
    const username = await uniqueUsername(email);
    const result = await queryAll(
      `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, country)
       VALUES (?, ?, ?, ?, ?, 'employer', ?)`,
      [crypto.randomUUID(), username, email, hash, name, body.country || null]
    );
    accountId = result.insertId;
    created = true;
  }

  /* One company per account: the unique key on member_user_id says so, and this says it in words
     before the key has to. */
  const held = await one(
    `SELECT employer_user_id, status FROM employer_members WHERE member_user_id = ? LIMIT 1`,
    [accountId]
  );
  if (held && held.status === 'active' && String(held.employer_user_id) !== String(invitation.employer_user_id)) {
    throw new ApiError(409, 'This account already works for another company. One account belongs to one company.');
  }
  if (held && held.status === 'active') {
    /* Already on this company: taking the link up again is a no-op, not a second row. */
    await query('UPDATE employer_invitations SET accepted_at = NOW(), accepted_by = ? WHERE id = ?', [accountId, invitation.id]);
    const name = await companyName(invitation.employer_user_id);
    return res.json({ success: true, mode: 'mysql', joined: true, alreadyMember: true, company: { id: Number(invitation.employer_user_id), name }, role: held.role, created: false });
  }
  if (held) {
    /* A removed seat comes back as an active row at the new role, so the history stays one row. */
    await query(
      `UPDATE employer_members SET status = 'active', role = ?, employer_user_id = ?, joined_at = NOW(),
              removed_at = NULL, removed_by = NULL, invited_by = ? WHERE id = ?`,
      [invitation.role, invitation.employer_user_id, invitation.invited_by, held.id]
    );
  } else {
    await query(
      `INSERT INTO employer_members (employer_user_id, member_user_id, role, status, invited_by)
       VALUES (?, ?, ?, 'active', ?)`,
      [invitation.employer_user_id, accountId, invitation.role, invitation.invited_by]
    );
  }
  await query('UPDATE employer_invitations SET accepted_at = NOW(), accepted_by = ? WHERE id = ?', [accountId, invitation.id]);
  await mongo.logEvent('employer.invite.accept', {
    actorId: accountId, companyId: Number(invitation.employer_user_id), role: invitation.role, created,
  });
  res.status(created ? 201 : 200).json({
    success: true,
    mode: 'mysql',
    joined: true,
    created,
    company: (await companyName(invitation.employer_user_id))
      ? { id: Number(invitation.employer_user_id), name: await companyName(invitation.employer_user_id) }
      : null,
    invitedBy: await inviterName(invitation.invited_by),
    role: invitation.role,
    roleLabel: (membership.ROLES[invitation.role] || {}).label || invitation.role,
    signInRequired: created,
  });
}));

router.delete('/employers/invitations/:id', requireAuth, membership.requireCompanyPermission('team.manage'), asyncHandler(async (req, res) => {
  const company = req.company;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(404, 'No invitation with that id.');
  const row = await one(
    `SELECT id, accepted_at FROM employer_invitations WHERE id = ? AND employer_user_id = ?`,
    [id, company.companyId]
  );
  if (!row) throw new ApiError(404, 'No invitation with that id.');
  if (row.accepted_at) throw new ApiError(409, 'That invitation was already taken up. Remove the seat instead.');
  await query('UPDATE employer_invitations SET revoked_at = NOW() WHERE id = ? AND revoked_at IS NULL', [id]);
  res.json({ success: true, mode: 'mysql', revoked: id });
}));

/* ---------------------------------------------------------------- the seats */

router.patch('/employers/team/:id', requireAuth, membership.requireCompanyPermission('team.manage'), asyncHandler(async (req, res) => {
  const company = req.company;
  const id = Number(req.params.id);
  const role = String((req.body || {}).role || '').trim().toLowerCase();
  if (!membership.isRole(role)) throw new ApiError(400, `role must be one of ${membership.ROLE_NAMES.join(', ')}`);
  const member = await one(
    `SELECT * FROM employer_members WHERE id = ? AND employer_user_id = ? AND status = 'active'`,
    [id, company.companyId]
  );
  if (!member) throw new ApiError(404, 'No seat with that id on this account.');
  if (member.role === role) {
    return res.json({ success: true, mode: 'mysql', unchanged: true, member: { id, role } });
  }
  /* The last owner cannot stop being an owner: nobody would be left able to add or remove a seat,
     and there is no administrator route that repairs a company without one. */
  if (member.role === 'owner' && role !== 'owner' && (await membership.ownerCount(company.companyId)) <= 1) {
    throw new ApiError(409, 'This is the only owner. Give someone else the owner role first.');
  }
  await query('UPDATE employer_members SET role = ? WHERE id = ?', [role, id]);
  await mongo.logEvent('employer.role.change', { actorId: req.user.id, companyId: company.companyId, memberId: id, from: member.role, to: role });
  res.json({
    success: true,
    mode: 'mysql',
    member: { id, role, roleLabel: (membership.ROLES[role] || {}).label || role },
  });
}));

router.delete('/employers/team/:id', requireAuth, membership.requireCompanyPermission('team.manage'), asyncHandler(async (req, res) => {
  const company = req.company;
  const id = Number(req.params.id);
  const member = await one(
    `SELECT * FROM employer_members WHERE id = ? AND employer_user_id = ? AND status = 'active'`,
    [id, company.companyId]
  );
  if (!member) throw new ApiError(404, 'No seat with that id on this account.');
  if (String(member.member_user_id) === String(req.user.id)) {
    throw new ApiError(409, 'You cannot remove your own seat. Ask another owner to do it.');
  }
  if (member.role === 'owner' && (await membership.ownerCount(company.companyId)) <= 1) {
    throw new ApiError(409, 'This is the only owner. Give someone else the owner role first.');
  }
  /* What the person leaves behind, counted before the removal so the answer can say it: the rows
     stay with the company, because they were always the company's (employer_user_id), and the
     attribution column keeps the name on them. */
  const keptPostings = await one(
    `SELECT COUNT(*) AS n FROM employer_postings WHERE employer_user_id = ? AND created_by_user_id = ?`,
    [company.companyId, member.member_user_id]
  );
  const keptDecisions = await one(
    `SELECT COUNT(*) AS n FROM applications a JOIN employer_postings p ON p.posting_id = a.posting_id
      WHERE p.employer_user_id = ? AND a.decided_by_user_id = ?`,
    [company.companyId, member.member_user_id]
  );
  await query(
    `UPDATE employer_members SET status = 'removed', removed_at = NOW(), removed_by = ? WHERE id = ?`,
    [req.user.id, id]
  );
  await mongo.logEvent('employer.seat.remove', {
    actorId: req.user.id, companyId: company.companyId, memberId: id, memberUserId: member.member_user_id, role: member.role,
  });
  res.json({
    success: true,
    mode: 'mysql',
    removed: id,
    kept: {
      postings: Number((keptPostings && keptPostings.n) || 0),
      decisions: Number((keptDecisions && keptDecisions.n) || 0),
    },
    note: 'Their postings and decisions stay with the account. The seat stops working immediately; the rows keep their name.',
  });
}));

module.exports = router;
