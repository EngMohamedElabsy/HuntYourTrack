'use strict';
const express = require('express');
const crypto = require('crypto');
const { mintToken } = require('../lib/token');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { one, query, queryAll, transaction } = require('../db/mysql');
const media = require('../lib/media');
const { asyncHandler, ApiError } = require('../lib/http');
const { refusalFor } = require('../lib/signin-refusal');

/* Which of the two refusals this was, for the card's one short line. Outside production only: on a
 * laptop the person signing in is the person running the database, and "no account with that email"
 * is the difference between an evening lost and a seat typed right. In production the answer stays
 * the generic one, because a public page must not say which addresses exist. */
function refusalDetail(refusal) {
  if (!refusal || !refusal.detail) return {};
  return String(env.nodeEnv).toLowerCase() === 'production' ? {} : { detail: refusal.detail };
}
const { userOut } = require('../lib/shapes');
const { requireAuth, requireRole, requireScope, sha256 } = require('../middleware/auth');
const mongo = require('../db/mongo');
const { uniqueUsername } = require('../lib/accounts');
const employerMembership = require('../lib/employer-membership');
const devices = require('../lib/devices');
const mail = require('../lib/mail');
const reset = require('../lib/reset');
const { MAX, profileName } = require('../lib/validate');
const { setSessionCookie, clearSessionCookie, readCookie } = require('../lib/session-cookie');
const { resolveToken } = require('../middleware/auth');
const multer = require('multer');
const cvText = require('../cv/text');
const cvTrack = require('../lib/cv-track');

const router = express.Router();

/* Compared against when no account matches the address. Login for an unknown address then costs
   the same as a wrong password, so response time cannot be used to find which addresses exist.
   A hash of a value nothing can supply, built once when this module loads. */
const NO_ACCOUNT_HASH = bcrypt.hashSync(crypto.randomUUID(), env.auth.bcryptRounds);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function issueSession(userId, req, res) {
  const token = mintToken();
  const sessionId = crypto.randomUUID();
  const ttl = env.auth.ttlSeconds;
  await queryAll(
    `INSERT INTO app_sessions (id, user_id, token_hash, ip, user_agent, expires_at)
     VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [sessionId, userId, sha256(token), req.ip || null, String(req.headers['user-agent'] || '').slice(0, 255), ttl]
  );
  /* The rows that have already expired for this account go now. Every sign-in inserts one and
     nothing else ever deletes an expired row, so without this the table only grows; the sweep is
     scoped to the account signing in, which `ix_sessions_user (user_id, expires_at)` covers, so it
     stays a range on one user's rows and can never become a scan of the table. */
  await queryAll(
    'DELETE FROM app_sessions WHERE user_id = ? AND expires_at <= NOW()',
    [userId]
  );
  await queryAll('UPDATE app_users SET last_login_at = NOW() WHERE id = ?', [userId]);
  /* The page gate's carrier, set beside the token the caller keeps. It opens documents and no
     endpoint: middleware/auth.js resolves API requests from the Authorization header only. */
  setSessionCookie(req, res, token);
  return { token, sessionId, expiresIn: ttl };
}

/* The account row carries the onboarding answers too. They live on student_profiles rather than
   on the account, because that is where the schema already put them, so the two are joined here
   once and every route that answers with a user answers with the same shape. A row that has no
   profile yet is the ordinary "the wizard has not been answered" case, not an error. */
async function userWithScopes(userId) {
  const row = await one('SELECT * FROM app_users WHERE id = ?', [userId]);
  if (!row) return null;
  const scopes = (await query('SELECT scope FROM admin_scopes WHERE account_id = ?', [userId])).map((r) => r.scope);
  const profile = await one(
    `SELECT onboarding_path, career_track, detected_skills_json, ats_score, cv_filename, cv_data_json,
       cv_track, cv_track_name, cv_track_basis_json, career_track_source, updated_at AS profile_updated_at
     FROM student_profiles WHERE account_id = ? LIMIT 1`,
    [userId]
  );
  /* The account answers the CV record in the same shape GET /auth/cv does (publicCv below), so a
     page that reads only the account still draws the file, the skills and the track. */
  return userOut({ ...row, ...(profile || {}), cvSummary: profile ? publicCv(profile) : null }, scopes);
}

const ONBOARDING_PATHS = new Set(['beginner', 'experienced']);
const ONBOARDING_MAX_SKILLS = 20;

/* The wizard's three answers, validated before anything is written: a path the product does not
   have, or a skill list that is not a list, is refused with a sentence instead of being stored. */
function onboardingFrom(body) {
  const path = String(body.path || '').trim();
  if (!ONBOARDING_PATHS.has(path)) {
    throw new ApiError(400, 'The starting path must be beginner or experienced.');
  }
  const careerTrack = String(body.careerTrack || '').trim().slice(0, 100);
  const asked = Array.isArray(body.skills) ? body.skills : [];
  const skills = [];
  for (const raw of asked) {
    const skill = String(raw === undefined || raw === null ? '' : raw).trim().slice(0, 60);
    if (!skill || skills.includes(skill)) continue;
    skills.push(skill);
    if (skills.length >= ONBOARDING_MAX_SKILLS) break;
  }
  return { path, careerTrack, skills };
}

router.post('/register', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const name = String(body.name || body.fullName || '').trim();
  /* The role first, before the fields are looked at, because the other two implementations do it
     that way (backend/lite/routes.js and the demo in frontend/js/local-api.js) and a request that
     is wrong in two ways must not get one sentence here and another there. A request asking for
     an unknown role with a bad address is 400 "Invalid role specified." in all three.

     A role the product does not have is refused, not quietly turned into a student: this used to
     answer 201 and hand the caller an account they did not ask for, which is the same lie the
     admin refusal exists to prevent, only quieter. No role at all still means student, because
     the form is allowed to leave it out. */
  const askedRole = body.role === undefined || body.role === null ? '' : String(body.role).trim().toLowerCase();
  if (askedRole === 'admin') throw new ApiError(403, 'Admin accounts can only be provisioned by an existing admin.');
  /* A provider seat is a claim about a company, so it is provisioned, never self-registered: the
     same refusal an administrator gets, in the same words the lite router uses, so a client cannot
     tell which mode it reached. */
  if (askedRole === 'provider') throw new ApiError(403, 'Provider accounts can only be provisioned by an existing admin.');
  if (askedRole && askedRole !== 'student' && askedRole !== 'employer') throw new ApiError(400, 'Invalid role specified.');
  const role = askedRole === 'employer' ? 'employer' : 'student';

  /* A field is the type it says it is. String() used to do the validating, and String({a:1}) is the
     15-character "[object Object]", which passed the password length check; String(['aaaaaaaa']) is
     eight characters and passed it too. The lite router refuses the same two requests with the same
     sentence, so a client cannot tell which layer it reached. */
  if (body.email === undefined || body.email === null || body.password === undefined || body.password === null) {
    throw new ApiError(400, 'Email and password are required.');
  }
  if (typeof body.email !== 'string' || typeof body.password !== 'string') {
    throw new ApiError(400, 'email and password must be text.');
  }
  if (body.name !== undefined && body.name !== null && typeof body.name !== 'string') {
    const kind = Array.isArray(body.name) ? 'list' : typeof body.name;
    throw new ApiError(400, `name must be text, not ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}.`);
  }

  if (!EMAIL_RE.test(email)) throw new ApiError(400, 'A valid email address is required.');
  if (password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters.');
  if (!name) throw new ApiError(400, 'Your name is required.');
  if (name.length > MAX.name) throw new ApiError(400, `Name must be ${MAX.name} characters or fewer.`);
  /* The two profile columns are VARCHAR(80) and the insert below takes them straight from the
     body, so a longer value used to reach MySQL and come back as a 500 instead of a sentence. */
  const askedFaculty = body.faculty === undefined || body.faculty === null ? null : String(body.faculty).trim();
  const askedDepartment = body.department === undefined || body.department === null ? null : String(body.department).trim();
  if (askedFaculty && askedFaculty.length > MAX.faculty) throw new ApiError(400, `Faculty must be ${MAX.faculty} characters or fewer.`);
  if (askedDepartment && askedDepartment.length > MAX.department) throw new ApiError(400, `Department must be ${MAX.department} characters or fewer.`);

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
  /* An employer that registers is the first owner of its own company. Without this row the account
     still worked - membershipFor() falls back to "its own company, owner" - but the team screen,
     which lists employer_members, opened on an empty team for the person who owns the account.
     071_employer_owner_seat.sql does the same for the accounts that predate this line. */
  if (role === 'employer') {
    await employerMembership.ensureOwnerSeat(userId);
  }
  const user = await userWithScopes(userId);
  const session = await issueSession(userId, req, res);
  await mongo.logEvent('auth.register', { actorId: userId, email, role, ip: req.ip });
  res.status(201).json({ success: true, ...session, user });
}));

router.post('/login', asyncHandler(async (req, res) => {
  const body = req.body || {};
  /* Type first: String({a:1}) is "[object Object]", which is long enough to be a password and is
     compared against the hash, so an object used to be a credential this endpoint would try. */
  if (body.email === undefined || body.email === null || body.password === undefined || body.password === null) {
    throw new ApiError(400, 'Email and password are required.');
  }
  if (typeof body.email !== 'string' || typeof body.password !== 'string') {
    throw new ApiError(400, 'email and password must be text.');
  }
  const email = body.email.trim().toLowerCase();
  const password = body.password;
  if (!email || !password) throw new ApiError(400, 'Email and password are required.');

  const row = await one('SELECT * FROM app_users WHERE email = ?', [email]);
  if (!row) {
    /* One comparison against a hash no password matches, so an address with no account takes the
       same time as a wrong password. Same 401 either way. */
    await bcrypt.compare(password, NO_ACCOUNT_HASH);
    /* Except for the one case that is not about this address at all: a database with no accounts in
       it refuses everybody, and no password can be right. The sentence and its log line are decided
       in lib/signin-refusal.js, where a test can hold them without a database. */
    const anyAccount = await one('SELECT 1 AS present FROM app_users LIMIT 1');
    const refusal = refusalFor({ reason: 'no-account', email, anyAccount: Boolean(anyAccount) });
    for (const line of refusal.log) console.warn(`[auth] ${line}`);
    throw new ApiError(401, refusal.message, { code: refusal.code, ...refusalDetail(refusal) });
  }
  const ok = await bcrypt.compare(password, row.password_hash);
  if (!ok) {
    const refusal = refusalFor({ reason: 'wrong-password', email });
    for (const line of refusal.log) console.warn(`[auth] ${line}`);
    throw new ApiError(401, refusal.message, { code: refusal.code, ...refusalDetail(refusal) });
  }

  /* Checked after the password so the answer cannot be used to find which addresses exist.
     A status this server cannot read is REFUSED, never treated as active. It used to default to
     'active' when the column was missing, and that default was a way past a suspension: 030
     recreated the app_users view without the status column 025 had added, so every suspended
     account signed in with its own password and got a token, silently. A schema mistake must fail
     closed here, not open. */
  const ACCOUNT_STATUSES = new Set(['active', 'suspended', 'deleted']);
  const status = row.status === undefined || row.status === null ? '' : String(row.status).trim().toLowerCase();
  if (!ACCOUNT_STATUSES.has(status)) {
    console.warn(`[auth] sign-in refused: the status of ${email} could not be read`);
    throw new ApiError(403, 'This account cannot sign in: its status could not be read. An administrator can check it in the users console.');
  }
  if (status !== 'active') {
    console.warn(`[auth] sign-in refused: ${email} is ${status}`);
    throw new ApiError(403, status === 'deleted'
      ? 'This account was removed. Ask an administrator to restore it.'
      : 'This account is suspended. Ask an administrator to restore access.');
  }

  /* A provider seat signs in through this same route and the same password check as a student or
     an employer: the role alone is not a reason to refuse. What it must have is a binding - a
     provider_slug naming a provider in the directory - because the seat's whole permission is
     "read that provider's rows". An unbound seat would authenticate and then read nothing, and a
     slug no page answers would draw an empty page as though the provider had no courses, so both
     are refused here with the reason instead of minting a session that cannot do its job. */
  if (String(row.role || '') === 'provider') {
    const slug = String(row.provider_slug || '').trim().toLowerCase();
    if (!slug) {
      throw new ApiError(403, 'This provider account is not bound to a provider yet. An administrator sets that when the account is provisioned.');
    }
    const bound = await one('SELECT id FROM providers WHERE slug = ?', [slug]);
    if (!bound) {
      throw new ApiError(403, `This provider account is bound to "${slug}", and no provider in the directory has that slug.`);
    }
  }

  const session = await issueSession(row.id, req, res);
  const user = await userWithScopes(row.id);
  await mongo.logEvent('auth.login', { actorId: row.id, email, role: row.role, ip: req.ip });
  res.json({ success: true, ...session, user });
}));

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  res.json({ success: true, user: await userWithScopes(req.user.id) });
}));

/* Hand this browser its own session token back, from the cookie the page gate already reads.
 *
 * The cookie carries the same token the API wants in the Authorization header
 * (lib/session-cookie.js). A browser can hold a live session cookie while the token it stores is
 * gone: storage blocked or cleared, a "simulated-token-*" left behind by the static build, a second
 * tab that signed in and overwrote it. That browser opened the page - the gate read the cookie - and
 * then every call answered 401, which the person reads as "signed in, and told to sign in". This is
 * the one question the front end cannot answer for itself: is there a live session behind this
 * cookie, and if so what is its token.
 *
 * It grants nothing a cross-site caller does not already hold. The response is a JSON body, which
 * another origin cannot read, and the cookie is SameSite=Lax, so a cross-site fetch does not carry
 * it. It changes no state and mints nothing: the token it returns is the one the browser already
 * has. The API still refuses the cookie for every other endpoint (middleware/auth.js); this is the
 * only route that reads it, and it is named in tests/page-gate.test.js.
 */
router.get('/session-token', asyncHandler(async (req, res) => {
  const fromCookie = readCookie(req);
  const user = fromCookie ? await resolveToken(fromCookie, { withScopes: false }) : null;
  if (!user) throw new ApiError(401, 'No live session behind this browser: the token this page holds is not one this server issued.', { code: 'AUTH_SESSION_UNKNOWN' });
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, token: fromCookie });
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
  clearSessionCookie(req, res);
  await mongo.logEvent('auth.logout', { actorId: req.user.id });
  res.json({ success: true, loggedOut: true });
}

// GET as well as POST: the first-generation router behind legacy.bridge.js answered
// GET /auth/logout, so a link or a page that navigates to it worked by accident and
// would have stopped working when the bridge goes. Both verbs are requireAuth, so a
// caller without a session still gets 401.
router.post('/logout', requireAuth, asyncHandler(logout));
router.get('/logout', requireAuth, asyncHandler(logout));

/* What a logo may be: an image the browser made, or a link to one. The length limit is the
 * client's budget with room to spare; the column holds far more than this, so an oversized
 * image is refused with a sentence instead of failing at the database. */
const AVATAR_MAX_CHARS = 200000;

function checkAvatar(value) {
  if (value === undefined || value === null || value === '') return;
  const avatar = String(value);
  if (avatar.length > AVATAR_MAX_CHARS) {
    throw new ApiError(400, `That image is too large to save (${Math.round(avatar.length / 1024)} KB). Use one under 150 KB.`);
  }
  if (!/^(https:\/\/[^\s]+|data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+)$/i.test(avatar)) {
    throw new ApiError(400, 'A logo must be an image file (PNG, JPG or WebP) or an https:// link to one.');
  }
}

router.patch('/profile', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const fields = [];
  const values = [];
  const allowed = {
    name: 'full_name', fullName: 'full_name', faculty: 'faculty', department: 'department',
    avatarUrl: 'avatar_url', bio: 'bio', country: 'country',
  };
  /* A name made of spaces is not a name: it would leave the account nameless on every page. The
     check that used to sit here was `!String(body.name || body.fullName).trim()`, which is false for
     "" because "" || undefined is undefined and String(undefined) is "undefined" - so an empty name
     passed it and was written, and the account lost its name with a 200. profileName() is the same
     decision the lite router and the demo make, with the same sentence. */
  const askedName = body.name !== undefined ? body.name : body.fullName;
  if (askedName !== undefined) profileName(askedName);
  if (body.avatarUrl !== undefined) checkAvatar(body.avatarUrl);
  /* The columns decide, not the form: full_name holds 160, faculty and department 80, bio is TEXT
     but a save that exceeds MAX.bio fails at the database. Refused before anything is written, so a
     save that trips one field does not half-apply the others. */
  /* The lower-case field names lib/validate uses, because the lite router answers this endpoint
     with fieldText and a client must not be able to tell the two layers apart by the sentence. */
  const LIMIT_LABEL = { name: 'name', fullName: 'name', faculty: 'faculty', department: 'department', bio: 'bio' };
  const LIMIT_MAX = { name: MAX.name, fullName: MAX.name, faculty: MAX.faculty, department: MAX.department, bio: MAX.bio };
  for (const key of Object.keys(LIMIT_LABEL)) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== 'string') throw new ApiError(400, `${LIMIT_LABEL[key]} must be text.`);
    if (body[key].trim().length > LIMIT_MAX[key]) {
      throw new ApiError(400, `${LIMIT_LABEL[key]} must be ${LIMIT_MAX[key]} characters or fewer.`);
    }
  }
  for (const [key, column] of Object.entries(allowed)) {
    if (body[key] === undefined) continue;
    fields.push(`${column} = ?`);
    if (column === 'full_name') { values.push(String(body[key]).trim()); continue; }
    /* A photo arrives as a data URL because that is what a browser can read out of a file input
       without a second request. Storing it in the row put the whole image in every response that
       carries a user row - /auth/me went from 591 bytes to 191,759 with one 140 KB photo. The bytes
       go to account_media and the row keeps the URL the page draws. An https:// link is left alone,
       and a row that still holds an old data URL keeps working until it is saved again. */
    if (column === 'avatar_url' && media.isDataUrl(body[key])) {
      const parsed = media.parseDataUrl(body[key]);
      if (!parsed) throw new ApiError(400, 'That image could not be read. Use a PNG, JPG or WebP file.');
      const id = await media.storeMedia({ accountId: req.user.id, kind: 'avatar', mime: parsed.mime, bytes: parsed.bytes });
      values.push(media.mediaUrl(id));
      continue;
    }
    values.push(body[key]);
  }
  if (!fields.length) throw new ApiError(400, 'No editable fields supplied.');
  values.push(req.user.id);
  await queryAll(`UPDATE app_users SET ${fields.join(', ')} WHERE id = ?`, values);
  const user = await userWithScopes(req.user.id);
  await mongo.logEvent('auth.profile.update', { actorId: req.user.id, fields: Object.keys(body) });
  res.json({ success: true, user });
}));

/* What the onboarding wizard asked: a starting path, the track it recommended, and the skills the
 * student ticked. Stored once, read back on every /auth/me, and shown on the student's own
 * settings page - the three answers used to be written to the browser and read by nothing.
 *
 * student_profiles already holds the columns (002_student_profiles.sql): onboarding_path,
 * career_track and detected_skills_json. The account's uuid goes in the legacy user_id column,
 * which is the table's primary key and has no default, so an insert has to name it. */
router.put('/onboarding', requireAuth, asyncHandler(async (req, res) => {
  const answers = onboardingFrom(req.body || {});
  /* The wizard may fill a faculty and may never overwrite one (the owner's call, 2026-12-12): the
     same column is also set by an administrator, so a student re-running the wizard must not undo
     that silently. Written here rather than in the page so a second caller cannot bypass it. */
  const askedFaculty = String((req.body || {}).faculty || '').trim().slice(0, MAX.faculty);
  if (askedFaculty) {
    await queryAll(
      "UPDATE app_users SET faculty = ? WHERE id = ? AND (faculty IS NULL OR faculty = '')",
      [askedFaculty, req.user.id]
    );
  }
  const existing = await one('SELECT user_id FROM student_profiles WHERE account_id = ? LIMIT 1', [req.user.id]);
  if (existing) {
    await queryAll(
      "UPDATE student_profiles SET onboarding_path = ?, career_track = ?, detected_skills_json = ?, career_track_source = 'onboarding' WHERE account_id = ?",
      [answers.path, answers.careerTrack, JSON.stringify(answers.skills), req.user.id]
    );
  } else {
    await queryAll(
      `INSERT INTO student_profiles (user_id, account_id, full_name, onboarding_path, career_track, detected_skills_json, career_track_source)
       VALUES (?, ?, ?, ?, ?, ?, 'onboarding')`,
      [req.user.uuid, req.user.id, req.user.full_name, answers.path, answers.careerTrack, JSON.stringify(answers.skills)]
    );
  }
  await mongo.logEvent('auth.onboarding.save', { actorId: req.user.id, path: answers.path, skills: answers.skills.length });
  res.json({ success: true, onboarding: answers, user: await userWithScopes(req.user.id) });
}));

/* The CV a reader checked, kept on the account: the file itself, the text, the score, the skills,
 * and the track it points at.
 *
 * WHAT WAS KEPT BEFORE, AND WHY IT WAS NOT ENOUGH. The file's NAME, the score and the skills, in
 * student_profiles. That redrew a figure after a reload, and it is not what a reader means by "my
 * CV": there was no file to open, and the track the check pointed at was never written, so the
 * roadmap opened the account's default while the CV page said nothing about a track at all.
 * Three things live here now:
 *   - cv_files holds the bytes, once per account, served back only to its owner (GET /cv/file);
 *   - detected_skills_json and cv_data_json hold what the check found, as before;
 *   - cv_track, cv_track_name and cv_track_basis_json hold the track and the skills that named it.
 *
 * The file can arrive two ways: as JSON with the text already read in the browser, or as the file
 * itself (multipart), which the server reads with the same extractor the check uses. The second is
 * what the CV page sends, so the record's text is the server's own read of the same bytes it keeps,
 * and a browser that cannot decompress a PDF still has a stored CV.
 *
 * career_track follows the CV that is on the account, every time a CV is read: the track belongs to
 * the document the student gave us, not to whichever one arrived first. career_track_source records
 * that the CV is where it came from, so the profile can say so. A CV that names no track (fewer than
 * MIN_NAMED_SKILLS of any ladder's skills) leaves the account's track alone rather than clearing it. */
const CV_MAX_TEXT = 200000;
const CV_MAX_SKILLS = 80;

/* The same cap the check applies to an upload (backend/cv/text.js). */
const cvUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: cvText.MAX_BYTES, files: 1 } });

function receiveCvFile(req, res, next) {
  if (!req.is('multipart/form-data')) return next();
  return cvUpload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new ApiError(413, 'The file is larger than 5MB. Trim the CV or export a smaller PDF.'));
    }
    return next(new ApiError(400, `The upload could not be read (${err.message}).`));
  });
}

/* Multipart fields arrive as text: `skills` is a JSON list, and the numbers are strings Number()
   already reads. A skills field that is not a list is refused rather than stored as nothing. */
function cvBodyOf(req) {
  const body = Object.assign({}, req.body || {});
  if (typeof body.skills === 'string') {
    try {
      body.skills = JSON.parse(body.skills);
    } catch (err) {
      throw new ApiError(400, 'skills must be a list of names.');
    }
  }
  return body;
}

function cvFromBody(body) {
  const text = String(body.text === undefined || body.text === null ? '' : body.text);
  if (!text.trim()) throw new ApiError(400, 'A CV needs its text: read the file first.');
  if (text.length > CV_MAX_TEXT) throw new ApiError(400, `The CV text must be ${CV_MAX_TEXT} characters or fewer.`);
  const fileName = String(body.fileName === undefined || body.fileName === null ? '' : body.fileName).trim().slice(0, 160);
  const score = body.score === undefined || body.score === null || body.score === '' ? null : Number(body.score);
  if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) {
    throw new ApiError(400, 'The CV score must be between 0 and 100.');
  }
  const max = body.max === undefined || body.max === null || body.max === '' ? null : Number(body.max);
  if (max !== null && (!Number.isFinite(max) || max <= 0 || max > 100)) {
    throw new ApiError(400, 'The CV score scale must be between 1 and 100.');
  }
  const skills = (Array.isArray(body.skills) ? body.skills : [])
    .map((s) => String(s === undefined || s === null ? '' : s).trim())
    .filter(Boolean)
    .slice(0, CV_MAX_SKILLS);
  /* How many postings the check scored the CV against. The card draws it beside the skills, so a
     reload that lost it would show a thinner card than the check did. */
  const postings = body.postings === undefined || body.postings === null || body.postings === '' ? 0 : Number(body.postings);
  if (!Number.isInteger(postings) || postings < 0 || postings > 100000) {
    throw new ApiError(400, 'The postings count must be a whole number, 0 or more.');
  }
  /* How many gaps the check named. The dashboard's stage strip draws "Gaps found" from this, and a
     stage with nothing behind it must not read as done. */
  const gaps = body.gaps === undefined || body.gaps === null || body.gaps === '' ? null : Number(body.gaps);
  if (gaps !== null && (!Number.isInteger(gaps) || gaps < 0 || gaps > 1000)) {
    throw new ApiError(400, 'The gaps count must be a whole number, 0 or more.');
  }
  /* How many skills the check's vocabulary holds. The card says so when a CV's skills are none of
     them: "we did not recognise yours" and "you have none" are different sentences, and only one of
     them is true of a marketing CV read by a technical vocabulary. */
  const vocab = body.vocabSize === undefined || body.vocabSize === null || body.vocabSize === '' ? null : Number(body.vocabSize);
  if (vocab !== null && (!Number.isInteger(vocab) || vocab < 0 || vocab > 100000)) {
    throw new ApiError(400, 'The vocabulary size must be a whole number, 0 or more.');
  }
  return { text, fileName, score, max, skills, postings, gaps, vocab, checkedAt: new Date().toISOString() };
}

/** The file in the request, read into text, or null when the body carried the text itself. */
async function cvFileFrom(req) {
  if (!req.file) return null;
  let read;
  try {
    read = await cvText.extract(req.file.buffer, req.file.originalname, req.file.mimetype);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message || 'The file could not be read.');
  }
  return {
    name: String(req.file.originalname || 'cv').trim().slice(0, 160) || 'cv',
    mime: String(req.file.mimetype || 'application/octet-stream').slice(0, 120),
    size: Number(req.file.size) || req.file.buffer.length,
    bytes: req.file.buffer,
    text: read.text,
    kind: read.kind,
  };
}

function parsedJson(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch (err) {
    return null;
  }
}

/* What a page is told about a stored CV. The text stays on the account: no page needs a whole CV to
 * draw a score, and shipping it to every surface would put it in more places than the one that
 * shows it. Every surface reads this one shape - GET /auth/cv and the `cv` on /auth/me - so the CV
 * page, the dashboard and the profile cannot draw three different answers from one record. */
function publicCv(row) {
  if (!row || !row.cv_filename) return null;
  const data = parsedJson(row.cv_data_json) || {};
  const skills = parsedJson(row.detected_skills_json) || [];
  const basis = parsedJson(row.cv_track_basis_json) || null;
  const track = row.cv_track
    ? {
      id: String(row.cv_track),
      name: row.cv_track_name ? String(row.cv_track_name) : String(row.cv_track),
      ladder: basis && basis.ladder ? String(basis.ladder) : null,
      named: basis && Array.isArray(basis.named) ? basis.named : [],
      matched: basis && Number.isFinite(Number(basis.matched)) ? Number(basis.matched) : null,
      considered: basis && Number.isFinite(Number(basis.considered)) ? Number(basis.considered) : null,
    }
    : null;
  const file = data.file && data.file.name
    ? {
      name: String(data.file.name),
      mime: String(data.file.mime || ''),
      size: Number(data.file.size) || 0,
      url: '/api/v1/auth/cv/file',
    }
    : null;
  const score = row.ats_score === null || row.ats_score === undefined ? null : Number(row.ats_score);
  return {
    fileName: row.cv_filename || '',
    score,
    max: data.max === undefined ? null : data.max,
    skills: Array.isArray(skills) ? skills : [],
    postings: data.postings === undefined ? 0 : data.postings,
    gaps: data.gaps === undefined ? null : data.gaps,
    vocabSize: data.vocab === undefined ? null : data.vocab,
    checkedAt: data.checkedAt || null,
    characters: String(data.text || '').length,
    track,
    file,
    /* The two fields /auth/me has answered since the CV card was added. They are here as well so a
       page that reads the record and a page that reads the account print the same figure. */
    atsScore: score,
    profileUpdatedAt: row.profile_updated_at
      ? new Date(String(row.profile_updated_at).replace(' ', 'T') + 'Z').toISOString()
      : null,
  };
}

const CV_SELECT = 'SELECT ats_score, cv_filename, detected_skills_json, cv_data_json, cv_track, cv_track_name, cv_track_basis_json, updated_at AS profile_updated_at FROM student_profiles WHERE account_id = ? OR user_id = ? LIMIT 1';

/* The check itself, run here for a caller that sent the file and no result with it.
 *
 * The CV page runs the check and then stores what it found; a door that has only the file - the
 * onboarding wizard's CV upload - used to compute the skills in the browser and store them beside
 * the check's, which left one account holding two skill lists. Posting the file is now enough: the
 * route runs the same deterministic check the page runs (backend/cv/analyse.js over the same
 * catalogue) and stores its answer. Nothing is invented and nothing is accepted from the caller
 * that this could not also derive. */
async function analyseFile(file) {
  const { loadCatalogue } = require('../cv/source');
  const analyse = require('../cv/analyse');
  const catalogue = await loadCatalogue('full');
  const index = analyse.buildIndex(catalogue);
  const result = analyse.run({ text: file.text, file: { name: file.name, bytes: file.size, type: file.mime, kind: file.kind }, index, mode: 'full', readMs: 0, indexMs: 0, startedAt: Date.now() });
  return {
    skills: Array.isArray(result.skills) ? result.skills : [],
    score: typeof result.atsScore === 'number' ? result.atsScore : null,
    max: result.atsScoreMax || 100,
    postings: Number(result.postingsWithSkills) || 0,
    gaps: Array.isArray(result.gaps) ? result.gaps.length : null,
    /* The size of the vocabulary the skills were matched against, so the record can say "we did not
       recognise yours" instead of leaving a bare zero on the card. */
    vocabSize: result.catalogue && Number.isFinite(Number(result.catalogue.skills)) ? Number(result.catalogue.skills) : null,
  };
}

router.put('/cv', requireAuth, receiveCvFile, asyncHandler(async (req, res) => {
  const file = await cvFileFrom(req);
  const body = cvBodyOf(req);
  /* A file with no result beside it is checked here, so the record's skills are the check's own. */
  if (file && !(Array.isArray(body.skills) && body.skills.length)) {
    const found = await analyseFile(file);
    body.skills = found.skills;
    if (body.score === undefined || body.score === null || body.score === '') body.score = found.score;
    if (body.max === undefined || body.max === null || body.max === '') body.max = found.max;
    if (body.postings === undefined || body.postings === null || body.postings === '') body.postings = found.postings;
    if (body.gaps === undefined || body.gaps === null || body.gaps === '') body.gaps = found.gaps;
    if (body.vocabSize === undefined || body.vocabSize === null || body.vocabSize === '') body.vocabSize = found.vocabSize;
  }
  const cv = cvFromBody(file ? Object.assign({}, body, { text: file.text, fileName: body.fileName || file.name }) : body);

  /* The track the skills point at, by the ladder rule in lib/cv-track.js. It is computed here
     rather than accepted from the caller: it is a fact about the catalogue, and a client that
     posted its own answer could store a track no ladder supports. */
  const track = cvTrack.trackForSkills(cv.skills);

  const existing = await one(
    'SELECT user_id, account_id, career_track, career_track_source, cv_data_json FROM student_profiles WHERE account_id = ? OR user_id = ? LIMIT 1',
    [req.user.id, req.user.uuid]
  );
  const previous = parsedJson(existing && existing.cv_data_json) || {};
  /* A save without the file keeps the one already stored, but only while it is the document this
     record describes: a record named second-cv.txt must not offer first-cv.pdf to open. */
  const keptFile = file
    ? { name: file.name, mime: file.mime, size: file.size, kind: file.kind }
    : (previous.file && previous.file.name && previous.file.name === cv.fileName ? previous.file : null);

  const data = { text: cv.text, max: cv.max, postings: cv.postings, gaps: cv.gaps, vocab: cv.vocab, checkedAt: cv.checkedAt };
  if (keptFile) data.file = keptFile;
  if (track) {
    data.track = { id: track.track, name: track.name, ladder: track.ladder, named: track.named, matched: track.matched, considered: track.considered };
  }
  const basisJson = track
    ? JSON.stringify({ ladder: track.ladder, named: track.named, matched: track.matched, considered: track.considered })
    : null;

  if (existing) {
    await queryAll(
      `UPDATE student_profiles SET ats_score = ?, cv_filename = ?, detected_skills_json = ?, cv_data_json = ?,
         cv_track = ?, cv_track_name = ?, cv_track_basis_json = ?
       WHERE user_id = ? OR account_id = ?`,
      [
        cv.score === null ? 0 : cv.score, cv.fileName,
        JSON.stringify(cv.skills), JSON.stringify(data),
        track ? track.track : null, track ? track.name : null, basisJson,
        existing.user_id, existing.account_id === null || existing.account_id === undefined ? req.user.id : existing.account_id,
      ]
    );
    if (track) {
      await queryAll(
        "UPDATE student_profiles SET career_track = ?, career_track_source = 'cv' WHERE user_id = ? OR account_id = ?",
        [track.track, existing.user_id, existing.account_id === null || existing.account_id === undefined ? req.user.id : existing.account_id]
      );
    }
  } else {
    await queryAll(
      `INSERT INTO student_profiles (user_id, account_id, full_name, ats_score, cv_filename, detected_skills_json, cv_data_json,
         cv_track, cv_track_name, cv_track_basis_json, career_track, career_track_source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.uuid, req.user.id, req.user.full_name,
        cv.score === null ? 0 : cv.score, cv.fileName,
        JSON.stringify(cv.skills), JSON.stringify(data),
        track ? track.track : null, track ? track.name : null, basisJson,
        track ? track.track : 'ai-deeplearning', track ? 'cv' : 'default',
      ]
    );
  }

  if (file) {
    await queryAll(
      `INSERT INTO cv_files (account_id, filename, mime, byte_size, bytes) VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE filename = VALUES(filename), mime = VALUES(mime),
         byte_size = VALUES(byte_size), bytes = VALUES(bytes), uploaded_at = NOW()`,
      [req.user.id, file.name, file.mime, file.size, file.bytes]
    );
  }

  const row = await one(CV_SELECT, [req.user.id, req.user.uuid]);
  await mongo.logEvent('auth.cv.save', {
    actorId: req.user.id,
    characters: cv.text.length,
    score: cv.score,
    file: file ? file.size : 0,
    track: track ? track.track : null,
  });
  res.json({ success: true, cv: publicCv(row) });
}));

router.get('/cv', requireAuth, asyncHandler(async (req, res) => {
  const row = await one(CV_SELECT, [req.user.id, req.user.uuid]);
  res.json({ success: true, cv: publicCv(row) });
}));

/* The CV file itself, to its owner and nobody else. A CV carries an address, a phone number and an
 * employment history, so this is not the public-URL trade the account photo makes: the request has
 * to carry the owner's session. */
router.get('/cv/file', requireAuth, asyncHandler(async (req, res) => {
  const row = await one('SELECT filename, mime, byte_size, bytes FROM cv_files WHERE account_id = ? LIMIT 1', [req.user.id]);
  if (!row || !row.bytes) throw new ApiError(404, 'No CV file is stored on this account.');
  const name = String(row.filename || 'cv').replace(/["\\\r\n]/g, '').slice(0, 160) || 'cv';
  res.set('Content-Type', String(row.mime || 'application/octet-stream'));
  res.set('Content-Length', String(Number(row.byte_size) || 0));
  res.set('Content-Disposition', `inline; filename="${name}"`);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'private, no-store');
  res.send(row.bytes);
}));

/* Deleting your own account.
 *
 * The cascade, and why it is this shape (the owner's call, 2026-12-13):
 *   - the login is soft-deleted. The row survives with status 'deleted', an address nothing can
 *     sign in with and a password hash nothing can match, so the door is shut and the applications
 *     that point at this account still have a row to point at;
 *   - personal content is deleted: the CV and the profile row behind it, the bio, the photo, the
 *     saved items and the follows;
 *   - the applications stay. They are also the employer's applicant list, and deleting your
 *     account must not empty somebody else's list. The name on them now reads "Deleted account"
 *     because it is read from this row;
 *   - every session is revoked, so the browser that asked is signed out and so is every other one.
 * Messages are left as sent: a message is a record the other side of the conversation holds.
 *
 * The confirmation is a typed word and the current password, because this is the one action in the
 * product that cannot be undone and a button is pressed by accident. */
router.delete('/account', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  if (String(body.confirm || '').trim() !== 'DELETE') {
    throw new ApiError(400, 'Type DELETE in the box to confirm: deleting an account cannot be undone.');
  }
  const password = String(body.password || '');
  if (!password) throw new ApiError(400, 'Your current password is required to delete the account.');
  const row = await one('SELECT id, uuid, email, password_hash FROM app_users WHERE id = ?', [req.user.id]);
  if (!row) throw new ApiError(404, 'Account not found.');
  if (!bcrypt.compareSync(password, row.password_hash)) {
    throw new ApiError(400, 'That is not your current password, so nothing was deleted.');
  }
  const tombstone = `deleted+${row.uuid}@deleted.invalid`;
  const unuseable = bcrypt.hashSync(crypto.randomUUID(), env.auth.bcryptRounds);
  /* Counted before the transaction, with the same column the writer uses, so the answer describes
     the rows it is talking about instead of a number that merely looks plausible. */
  const keptApplications = await one('SELECT COUNT(*) AS c FROM applications WHERE user_id = ?', [row.id]);
  const removed = await transaction(async (conn) => {
    const [profiles] = await conn.execute('DELETE FROM student_profiles WHERE user_id = ? OR account_id = ?', [row.uuid, row.id]);
    /* The CV itself: the row above is its metadata and this is the document. */
    const [cvFiles] = await conn.execute('DELETE FROM cv_files WHERE account_id = ?', [row.id]);
    const [saved] = await conn.execute('DELETE FROM saved_items WHERE user_id = ?', [row.id]);
    const [follows] = await conn.execute('DELETE FROM follows WHERE user_id = ?', [row.id]);
    const [sessions] = await conn.execute('DELETE FROM app_sessions WHERE user_id = ?', [row.id]);
    /* A saved roadmap and the notifications sent to this account are personal content too; they go
       with the rest. Both tables ship in the migrations, so a migrated database has them. */
    const [roadmaps] = await conn.execute('DELETE FROM user_roadmaps WHERE user_id = ?', [row.id]);
    const [notifications] = await conn.execute('DELETE FROM notifications WHERE user_id = ?', [row.id]);
    /* The published profile is the most visible thing an account ever put in public, and it is
       keyed to the account rather than to the login row: leaving it behind means a deleted person
       is still listed in the directory and their share link still answers 200 with their name in
       it. Cleared here, and the lite router clears the same thing from its own store. */
    const [publications] = await conn.execute('DELETE FROM profile_publications WHERE account_id = ?', [row.id]);
    /* The student's own record of what they did. Every one of these tables cascades on accounts(id),
       and this cascade deliberately does not delete the accounts row - the applications that point
       at it have to survive - so no cascade can fire for them. They are deleted explicitly, each
       with the key its own writer uses: some rows carry the numeric account id and some the uuid
       string, so both are matched rather than guessed at. */
    const [achievements] = await conn.execute('DELETE FROM student_achievements WHERE account_id = ?', [row.id]);
    /* The pictures those rows carried, and the account's own photo: an image that outlives its
       account is still served at its public address, which is the one thing a deletion has to end
       (account_media, 058). */
    const [media] = await conn.execute('DELETE FROM account_media WHERE account_id = ?', [row.id]);
    const [completions] = await conn.execute('DELETE FROM course_completions WHERE user_id = ?', [row.id]);
    /* completion_verifications.user_id is BIGINT UNSIGNED (014_verifications_for_app_users.sql) and
       the table also carries account_id (016_accounts.sql). Binding the uuid here raised
       ER_TRUNCATED_WRONG_VALUE 1292 under STRICT_TRANS_TABLES and answered 500, so the delete
       worked on an account with no verification rows and failed on one that had them - the exact
       shape of account a person deletes. Both keys are numeric here, and no uuid is ever bound. */
    const [verifications] = await conn.execute(
      'DELETE FROM completion_verifications WHERE account_id = ? OR user_id = ?', [row.id, row.id]
    );
    const [enrollments] = await conn.execute(
      'DELETE FROM student_course_enrollments WHERE user_id = ? OR user_id = ?', [String(row.uuid), String(row.id)]
    );
    /* opportunity_applications is the legacy table, and the employer's Hiring Hub does not read it:
       postings.api.routes.js reads `applications` and only that, which is why the kept list lives
       there. This one is the student's own record, so it goes. */
    const [legacyApplications] = await conn.execute(
      'DELETE FROM opportunity_applications WHERE user_id = ? OR user_id = ?', [String(row.uuid), String(row.id)]
    );
    await conn.execute(
      `UPDATE app_users SET email = ?, password_hash = ?, full_name = 'Deleted account', avatar_url = NULL,
         bio = NULL, faculty = NULL, department = NULL, status = 'deleted' WHERE id = ?`,
      [tombstone, unuseable, row.id]
    );
    /* The console reads its own table for the same accounts; a row left 'active' there would list
       an account that cannot sign in. */
    await conn.execute("UPDATE accounts SET status = 'deleted', email = ? WHERE id = ?", [tombstone, row.id]);
    return {
      profiles: Number((profiles && profiles.affectedRows) || 0),
      cvFiles: Number((cvFiles && cvFiles.affectedRows) || 0),
      saved: Number((saved && saved.affectedRows) || 0),
      follows: Number((follows && follows.affectedRows) || 0),
      sessions: Number((sessions && sessions.affectedRows) || 0),
      roadmaps: Number((roadmaps && roadmaps.affectedRows) || 0),
      notifications: Number((notifications && notifications.affectedRows) || 0),
      publications: Number((publications && publications.affectedRows) || 0),
      achievements: Number((achievements && achievements.affectedRows) || 0),
      completions: Number((completions && completions.affectedRows) || 0),
      verifications: Number((verifications && verifications.affectedRows) || 0),
      enrollments: Number((enrollments && enrollments.affectedRows) || 0),
      legacyApplications: Number((legacyApplications && legacyApplications.affectedRows) || 0),
    };
  });
  const kept = { applications: Number((keptApplications && keptApplications.c) || 0) };
  await mongo.logEvent('auth.account.delete', { actorId: row.id, ...removed, keptApplications: kept.applications });
  res.json({ success: true, deleted: true, mode: 'soft-login', removed, kept });
}));

/* The seven scopes the console offers, the same list lite mode enforces (lib/admin-scopes). */
const { ADMIN_SCOPES } = require('../lib/admin-scopes');

/* Exactly the scopes the form granted. This used to fall back to a default set when none were
   supplied, which gave a new administrator more access than the form said it was giving. */
function adminScopesFrom(body) {
  const asked = Array.isArray(body.scopes) ? body.scopes
    : Array.isArray(body.permissions) ? body.permissions
    : [];
  const out = [];
  for (const raw of asked) {
    const key = String(raw === undefined || raw === null ? '' : raw).trim();
    if (!key) continue;
    if (!ADMIN_SCOPES.includes(key)) {
      throw new ApiError(400, `Unknown permission scope "${key}". Known scopes: ${ADMIN_SCOPES.join(', ')}.`);
    }
    if (!out.includes(key)) out.push(key);
  }
  return out;
}

/* Ask for a reset link. With a real transport the answer is the same whether or not the address
 * has an account: telling a stranger which addresses are registered is the thing this endpoint
 * must not do.
 *
 * On a build with the development transport there is no inbox to read - the link is written to the
 * server log and kept in the admin outbox, and a person resetting their own password can open
 * neither - so the link itself comes back in the answer and the card shows it. That build cannot
 * send a message at all, so `sent` is false and `emailConfigured` says why; a build with a
 * transport never carries a link, whatever the caller asks for. Gated on the transport the process
 * is really running (lib/mail.js), never on an environment name.
 *
 * The trade the development branch makes: an address with no account gets no link, so on a demo
 * build the answer does tell a caller which addresses exist. That is inherent in showing the link
 * at all, and it is confined to builds that cannot send mail and are demos by definition. */
router.post('/forgot', asyncHandler(async (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const developmentTransport = mail.mode() !== 'http';
  const answer = { success: true, sent: !developmentTransport, emailConfigured: !developmentTransport };
  if (!EMAIL_RE.test(email)) { res.json(answer); return; }
  if (!reset.allow(`${req.ip || ''}|${email}`)) { res.json(answer); return; }

  if (!reset.configuredOrigin()) {
    /* Fail closed and say why. A link built from anything the caller sent is the hole this
       replaced; a link built from nothing is not worth sending. The build-level fact is the same
       for every address, so a demo build can say it without naming an account. */
    console.error('[reset] PUBLIC_ORIGIN is not set: no reset link can be built, so none is sent. '
      + 'Set it to the origin people reach this site on, for example https://your.host');
    if (developmentTransport) answer.linkUnavailable = true;
    res.json(answer);
    return;
  }

  const row = await one('SELECT id FROM app_users WHERE email = ?', [email]);
  if (row) {
    const token = reset.mintToken();
    const link = reset.link(token);
    await queryAll(
      `INSERT INTO app_password_resets (id, user_id, token_hash, expires_at, ip)
       VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE), ?)`,
      [crypto.randomUUID(), row.id, reset.hashToken(token), reset.TTL_MINUTES, req.ip || null]
    );
    await mail.send({ to: email, subject: 'Reset your HuntYourTrack password', text: reset.text(link) });
    await mongo.logEvent('auth.password.forgot', { actorId: row.id, ip: req.ip });
    if (developmentTransport) answer.devResetUrl = link;
  }
  res.json(answer);
}));

/* Spend a reset token: set the new password, mark the token used, and end every session the
 * account had. A password change that leaves old sessions alive is not a reset. */
router.post('/reset', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const token = String(body.token || '');
  const next = String(body.newPassword || '');
  if (!token) throw new ApiError(400, 'This reset link is incomplete. Ask for a new one.');
  if (next.length < 8) throw new ApiError(400, 'The new password must be at least 8 characters.');

  const row = await one(
    'SELECT id, user_id FROM app_password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()',
    [reset.hashToken(token)]
  );
  if (!row) throw new ApiError(400, 'This reset link has expired or has already been used. Ask for a new one.');

  await queryAll('UPDATE app_users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(next, env.auth.bcryptRounds), row.user_id]);
  await queryAll('UPDATE app_password_resets SET used_at = NOW() WHERE id = ?', [row.id]);
  await queryAll('UPDATE app_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [row.user_id]);
  await mongo.logEvent('auth.password.reset', { actorId: row.user_id, ip: req.ip });
  res.json({ success: true, reset: true });
}));

/* Whether a message can leave this build at all, for the one sentence the sign-in page writes
 * above the address field. Public on purpose: the page that needs it is the page a stranger is
 * standing on, and the answer names no account, no address and no message - only which transport
 * this process is running. The transport's own name ('log') stays with the admin console. */
router.get('/mail-status', asyncHandler(async (req, res) => {
  const configured = mail.mode() === 'http';
  res.json({ success: true, configured, transport: configured ? 'http' : 'development' });
}));

/* What the mail transport did, for the admin console. With the development transport this is
 * where the link can be read and the flow demonstrated without an inbox. */
/* The development outbox holds every password-reset link that has been minted, so the role is not
 * enough: an administrator holding no scope is refused here exactly as lite mode refuses them. */
router.get('/dev-mailbox', requireAuth, requireRole('admin'), requireScope('manage_settings'), asyncHandler(async (req, res) => {
  res.json({ success: true, transport: mail.describe(), messages: mail.recent() });
}));

/* The devices this account is signed in on. One row per live session: what the browser
 * said it was, the address it came from, when it signed in and when it expires. No
 * geo-IP lookup exists here, so no city is invented. */
router.get('/sessions', requireAuth, asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT id, ip, user_agent, created_at, expires_at, token_hash FROM app_sessions
      WHERE user_id = ? AND revoked_at IS NULL AND expires_at > NOW()
      ORDER BY created_at DESC`,
    [req.user.id]
  );
  const currentHash = sha256(req.user.token);
  res.json({
    success: true,
    sessions: rows.map((r) => ({
      id: r.id,
      current: r.token_hash === currentHash,
      ...devices.describe(r.user_agent),
      ip: r.ip || null,
      signedInAt: r.created_at,
      expiresAt: r.expires_at,
    })),
  });
}));

/* End one of your other sessions, on the server. This is the difference between a list
 * and a control: the row's token stops authenticating on the next request. */
router.post('/sessions/revoke', requireAuth, asyncHandler(async (req, res) => {
  const id = String((req.body || {}).id || '');
  if (!id) throw new ApiError(400, 'A session id is required.');
  const row = await one('SELECT id, token_hash FROM app_sessions WHERE id = ? AND user_id = ? AND revoked_at IS NULL', [id, req.user.id]);
  if (!row) throw new ApiError(404, 'That session is not one of yours, or it has already ended.');
  if (row.token_hash === sha256(req.user.token)) throw new ApiError(400, 'That is this device. Sign out to end it.');
  await queryAll('UPDATE app_sessions SET revoked_at = NOW() WHERE id = ?', [id]);
  await mongo.logEvent('auth.session.revoke', { actorId: req.user.id, sessionId: id });
  res.json({ success: true, revoked: id });
}));

/* Change your own password. Anyone with a session can use it: a student who registered
 * here, an account an admin provisioned, an admin themselves. Nothing about the role is
 * checked, because there is nothing to check - you are proving you are the account holder
 * with the current password, which is the only credential this route needs. */
router.post('/password', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const current = String(body.currentPassword || '');
  const next = String(body.newPassword || '');
  if (!current) throw new ApiError(400, 'Your current password is required.');
  if (next.length < 8) throw new ApiError(400, 'The new password must be at least 8 characters.');

  const row = await one('SELECT id, password_hash FROM app_users WHERE id = ?', [req.user.id]);
  if (!row) throw new ApiError(401, 'Your session is no longer valid: it was signed out, or it expired.', { code: 'AUTH_SESSION_UNKNOWN' });
  if (!(await bcrypt.compare(current, row.password_hash))) {
    throw new ApiError(400, 'That is not your current password.');
  }
  if (await bcrypt.compare(next, row.password_hash)) {
    throw new ApiError(400, 'The new password must be different from the current one.');
  }

  await queryAll('UPDATE app_users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(next, env.auth.bcryptRounds), row.id]);
  /* Every other session ends with the change. A password changed because somebody else had it is
     not a change while their session keeps working; the reset path has always ended them
     (see the reset handler above). The session making this request keeps its own token, so the tab
     the person is using stays signed in. */
  await queryAll(
    'UPDATE app_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL AND token_hash <> ?',
    [row.id, sha256(req.user.token)]
  );
  await mongo.logEvent('auth.password.change', { actorId: row.id, ip: req.ip });
  res.json({ success: true, changed: true });
}));

router.post('/admin/provision', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  /* Being an administrator is not the permission to make more of them. This handler checked the
   * role and nothing else, so a one-scope administrator - or one holding no scopes at all - could
   * mint a brand new full administrator and go around every scope the console offers.
   * manage_users is the permission, the same rule the permissions editor applies below, and an
   * admin holding no scopes does not hold it. */
  const callerScopes = await query('SELECT scope FROM admin_scopes WHERE account_id = ?', [req.user.id]);
  if (!callerScopes.some((r) => r.scope === 'manage_users')) {
    throw new ApiError(403, 'Provisioning an administrator requires the manage_users scope.');
  }
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const name = String(body.name || '').trim();
  /* Two seats can be made here: an administrator and a provider. A provider seat carries the
     provider it reads, so the request has to name one that exists in the directory - the seat is
     provisioned, never self-registrable, and a seat bound to a slug no page answers would be a
     login that reads nothing. */
  const askedRole = String(body.role === undefined || body.role === null ? 'admin' : body.role).trim().toLowerCase();
  const askedProvider = String(body.providerSlug || body.provider_slug || '').trim().toLowerCase();
  if (askedRole === 'provider') {
    if (!askedProvider) {
      throw new ApiError(400, 'A provider seat needs the provider it reads: send providerSlug.');
    }
    const boundProvider = await one('SELECT id FROM providers WHERE slug = ?', [askedProvider]);
    if (!boundProvider) {
      throw new ApiError(400, `No provider in the directory has the slug "${askedProvider}".`);
    }
  }
  if (askedRole !== 'admin' && askedRole !== 'provider') {
    throw new ApiError(400, 'An administrator can provision an admin account or a provider account.');
  }
  if (!EMAIL_RE.test(email)) throw new ApiError(400, 'A valid email address is required.');
  if (password.length < 8) throw new ApiError(400, 'Password must be at least 8 characters.');
  if (!name) throw new ApiError(400, 'Name is required.');
  // validated before the row exists, so a bad scope cannot leave a half-created admin
  const scopes = adminScopesFrom(body);
  if (await one('SELECT id FROM app_users WHERE email = ?', [email])) {
    throw new ApiError(409, 'An account with this email already exists.');
  }
  const hash = await bcrypt.hash(password, env.auth.bcryptRounds);
  /* A provider seat carries the provider it reads and no admin scopes: it is read-only, and an
     admin scope on it would be a permission nobody granted on purpose. */
  const isProviderSeat = askedRole === 'provider';
  /* The head administrator hands out the supervision; a sub-admin cannot mint a peer of the
     account it answers to. */
  if (!isProviderSeat) {
    const caller = await one('SELECT admin_head_id FROM app_users WHERE id = ?', [req.user.id]);
    if (!caller || caller.admin_head_id !== null) {
      throw new ApiError(403, 'Only the head administrator can provision another administrator.');
    }
  }
  const result = await queryAll(
    `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, faculty, department, provider_slug, admin_head_id, email_verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      crypto.randomUUID(), await uniqueUsername(email), email, hash, name, askedRole,
      isProviderSeat ? null : 'administration',
      isProviderSeat ? 'Partnerships' : 'platform-ops',
      isProviderSeat ? askedProvider : null,
      /* An administrator provisioned here answers to the administrator that provisioned it, which
         is what makes "one head admin and four sub-admins under it" a fact the platform can check
         rather than a description of the demo. A provider seat answers to nobody: it is not part
         of the admin team. */
      isProviderSeat ? null : req.user.id,
    ]
  );
  if (!isProviderSeat) {
    await transaction(async (conn) => {
      for (const scope of scopes) {
        await conn.execute(
          'INSERT IGNORE INTO admin_scopes (account_id, scope, granted_by) VALUES (?, ?, ?)',
          [result.insertId, scope, req.user.id]
        );
      }
    });
  }
  await mongo.logEvent('admin.provision', { actorId: req.user.id, targetId: result.insertId, role: askedRole, providerSlug: isProviderSeat ? askedProvider : null, scopes: isProviderSeat ? [] : scopes });
  res.status(201).json({ success: true, user: await userWithScopes(result.insertId) });
}));

module.exports = router;
