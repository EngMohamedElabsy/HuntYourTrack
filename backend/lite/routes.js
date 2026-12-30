'use strict';
/**
 * Lite mode routes. Same paths and same response shapes as the SQL/Mongo
 * routers, served from the in-memory dataset. Anything that genuinely needs a
 * database (sync reconciliation, CV parsing, moderation queues) answers 501
 * with a plain explanation instead of pretending to work.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { mintToken } = require('../lib/token');
const { normaliseArabicName } = require('../lib/arabic-names');
const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const cvText = require('../cv/text');
const cvTrack = require('../lib/cv-track');
const env = require('../config/env');
const http = require('../lib/http');
const { checkSort } = require('../lib/sort-param');
const shapes = require('../lib/shapes');
const { FOLLOW_TYPES, normalizeFollowType, followTargetId, isFollowType } = require('../lib/follows');
const { MAX, text: fieldText, profileName } = require('../lib/validate');
const providerScope = require('../lib/provider-scope');
const { store, reload } = require('./store');
const { jobExternalId } = require('../lib/job-identity');
const catalogueFiles = require('../lib/catalogue-files');
const verification = require('../lib/completion-verification');
const devices = require('../lib/devices');
const linkPreview = require('../lib/link-preview');
const mail = require('../lib/mail');
const reset = require('../lib/reset');
const { modeInfo } = require('../mode');
const failures = require('../lib/failures');

/* A refusal this router answers itself - rather than throwing for the error handler - still carries
 * the one refusal shape (backend/lib/failures.js): the same keys, a code for the client and a
 * sentence for the person. */
function refuse(res, status, code, message, extra = {}) {
  return res.status(status).json(failures.envelope({
    code,
    message,
    source: 'backend/lite/routes.js',
    path: (res.req && res.req.path) || undefined,
    extra,
  }));
}
const { setSessionCookie, clearSessionCookie, readCookie } = require('../lib/session-cookie');
const { syncLive } = require('../sync/live');
const { writeLog, latestLog } = require('../sync/log');
const syncState = require('../sync/state');
const pipeline = require('../lib/data-pipeline');
const pipelineSteps = require('../lib/pipeline-steps');
const pipelineRunner = require('../lib/pipeline-runner');
const pipelineGithub = require('../lib/pipeline-github');
const pipelineGuards = require('../lib/pipeline-guards');
const pipelineConnections = require('../lib/pipeline-connections');
const ingestionRoutes = require('../lib/ingestion-routes');

/* Compared against when no account matches the address, so a login for an unknown address costs
   the same as a wrong password and response time cannot reveal which addresses exist. Built once
   when this module loads, from a value nothing can supply. */
const NO_ACCOUNT_HASH = bcrypt.hashSync(crypto.randomUUID(), env.auth.bcryptRounds);

const ApiError = http.ApiError;
/* The two achievement addresses, from the module the MySQL route uses too. */
const { cleanRepoUrl, cleanLinkedInUrl } = require('../lib/achievement-links');
const asyncHandler = http.asyncHandler || ((fn) => fn);
const paged = http.paged;
const pagination = http.pagination;
const { slugify, courseOut, providerOut, internshipOut, jobOut, userOut } = shapes;

const { loadState, saveState } = require('./state');
const postingsLib = require('../lib/postings');
const applicantsLib = require('../lib/applicants');

const nextId = () => {
  loadState();
  const st = loadState();
  st.seq += 1;
  return st.seq;
};

// ---------------------------------------------------------------- auth
const TTL = env.auth.ttlSeconds || 60 * 60 * 24 * 7;

function publicUser(row, scopes) {
  /* The CV record rides on the account in the same shape GET /auth/cv answers, so a page that
     reads only /auth/me still draws the file, the skills and the track (the SQL layer does the
     same in userWithScopes). */
  const merged = row && row.cv !== undefined ? { ...row, cvSummary: publicCv(row.cv) } : row;
  if (Array.isArray(scopes)) return userOut(merged, scopes);
  // an account carries its own scopes: they are stored on the row, not passed in by each caller
  return userOut(merged, Array.isArray(row && row.scopes) ? row.scopes : []);
}

/* The seven scopes the console offers (lib/admin-scopes). Anything else is refused rather
   than stored, so an account can only ever hold a permission the console knows to check. */
const { ADMIN_SCOPES } = require('../lib/admin-scopes');
const { normaliseForYou, forYouOut } = require('../lib/for-you-profile');
const { normaliseRender, renderOut } = require('../lib/for-you-render');

/* Grant exactly what was asked for. No scopes asked for means no scopes: this used to fall
   back to a default set, which handed a new administrator more than the form said. */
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

const isActive = (user) => String((user && user.status) || 'active') === 'active';

/* The address rule the API router and the original controller use. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function issueSession(user, req, res) {
  const token = mintToken();
  const session = {
    id: crypto.randomUUID(),
    userId: user.id,
    token,
    ip: req.ip || null,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 255),
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + TTL * 1000).toISOString(),
  };
  /* Expired rows for this account are dropped on the way in: nothing else ever deletes them, so
     without this the store only grows. Scoped to the account signing in, exactly like the SQL
     router's DELETE. */
  const now = Date.now();
  const state = loadState();
  state.sessions = state.sessions.filter((s) => s.userId !== user.id || !s.expiresAt || new Date(s.expiresAt).getTime() > now);
  state.sessions.push(session);
  user.last_login_at = new Date().toISOString();
  saveState();
  /* The page gate's carrier, the same one the SQL router sets. Lite mode answers the gate from
     this store, so a demo that runs without MySQL is gated without a database. */
  setSessionCookie(req, res, token);
  return { token, sessionId: session.id, expiresIn: TTL };
}

/* The page gate's lookup for this mode: the role behind a session cookie, or null.
   Same rules as currentUser() below - an expired session, a removed account and a suspended one
   all answer null, so the gate sends them to sign-in instead of serving a page. */
function roleForToken(token) {
  const clean = String(token || '').trim();
  if (!clean) return null;
  const st = loadState();
  const found = st.sessions.find((s) => s.token === clean);
  if (!found) return null;
  if (new Date(found.expiresAt).getTime() < Date.now()) return null;
  const user = st.users.find((u) => u.id === found.userId) || null;
  if (!user || !isActive(user)) return null;
  return { id: user.id, role: user.role };
}

function bearer(req) {
  const header = String(req.headers.authorization || '');
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  return header.slice(7).trim();
}

function currentUser(req) {
  const token = bearer(req);
  if (!token) return null;
  const found = loadState().sessions.find((s) => s.token === token);
  if (!found) return null;
  if (new Date(found.expiresAt).getTime() < Date.now()) return null;
  const user = loadState().users.find((u) => u.id === found.userId) || null;
  /* A suspended or removed account holds no session. The decision is checked on every request
     and not only at the next sign-in, so a token minted before it stops working too. */
  if (!user || !isActive(user)) return null;
  return user;
}

/* Why a session did not resolve, in the catalogue's words.
 *
 * Lite mode used to answer "Authentication required." for every case, so a demo session that had
 * simply timed out read the same as a request that sent no token at all, and the page's two
 * different repairs (sign in again / ask an administrator) were both hidden behind one sentence.
 * The full stack distinguishes these on the same failure path (backend/middleware/auth.js,
 * explainToken); this is the demo build's version of the same answer, so a client cannot tell which
 * layer replied. */
function signedOutRefusal(req) {
  const token = bearer(req);
  if (!token) return new ApiError(401, 'Authentication required.', { code: 'AUTH_REQUIRED' });
  const state = loadState();
  const found = state.sessions.find((s) => s.token === token);
  if (!found) {
    return new ApiError(401, 'No live session behind this browser: the token this page holds is not one this build issued.', { code: 'AUTH_SESSION_UNKNOWN' });
  }
  if (new Date(found.expiresAt).getTime() < Date.now()) {
    return new ApiError(401, 'That session has expired. Sign in again to get a new one.', { code: 'AUTH_SESSION_EXPIRED' });
  }
  const user = state.users.find((u) => u.id === found.userId) || null;
  if (!user || !isActive(user)) {
    return new ApiError(401, 'This account is not active, so its sessions do not authenticate. An administrator re-activates it in the console.', { code: 'AUTH_ACCOUNT_INACTIVE' });
  }
  return new ApiError(401, 'Authentication required.', { code: 'AUTH_REQUIRED' });
}

function requireAuth(req, res, next) {
  const user = currentUser(req);
  if (!user) return next(signedOutRefusal(req));
  req.user = user;
  next();
}

/* A route that answers signed in or signed out. Taking an invitation up is both: an account that
   already exists joins its company, and a person with no account sets one up from the same link. */
function optionalAuth(req, res, next) {
  const user = currentUser(req);
  if (user) req.user = user;
  next();
}

function adminOnly(req, res, next) {
  const user = currentUser(req);
  if (!user) return next(signedOutRefusal(req));
  if (user.role !== 'admin') return next(new ApiError(403, 'Administrator role required: this account is signed in as ' + String(user.role || 'unknown') + '.', { code: 'FORBIDDEN_ROLE' }));
  req.user = user;
  next();
}

/* Which administrator, not only whether one.
 *
 * An admin account holds a set of the console's seven scopes, and the console hides every
 * section whose scope it does not hold (frontend/js/admin-perms.js, SECTION_PERM). The API only
 * ever asked "is this an administrator", so a token minted for an account holding nothing but
 * View numbers could change roles, suspend and delete accounts and provision new administrators:
 * the section was hidden and the route behind it answered 200. Each admin route now names the
 * scope it belongs to, using the same words as the console's section map.
 *
 * An account holding no scopes at all is refused rather than trusted. That is what the console
 * already does with such an account - every section is closed to it - and what the provisioning
 * form now grants when no box is ticked.
 */
/* The scope names are internal; a refusal that names one tells the person nothing they can act on.
   Each scope gets a plain phrase, and the sentence points at the primary administrator who can
   grant it. */
const SCOPE_PLAIN = {
  view_numbers: 'seeing the platform numbers',
  manage_users: "changing other people's roles",
  approve_posts: 'approving posts',
  moderate_reports: 'handling reports',
  manage_content: 'editing content',
  manage_services: 'managing services',
  publish_roadmap: 'publishing the roadmap',
  manage_catalogue: 'editing the catalogue',
  answer_support: 'answering support requests',
};
function adminScope(scope) {
  return function requireAdminScope(req, res, next) {
    const user = req.user || currentUser(req);
    if (!user) return next(new ApiError(401, 'Authentication required.'));
    if (user.role !== 'admin') return next(new ApiError(403, 'Administrator role required: this account is signed in as ' + String(user.role || 'unknown') + '.', { code: 'FORBIDDEN_ROLE' }));
    const held = Array.isArray(user.scopes) ? user.scopes : [];
    if (!held.includes(scope)) {
      const plain = SCOPE_PLAIN[scope] || 'this action';
      return next(new ApiError(403, `Your administrator seat does not include ${plain}. The primary administrator can add it to your seat.`, { code: 'FORBIDDEN_SCOPE' }));
    }
    req.user = user;
    next();
  };
}

function createUser({ email, password, name, role = 'student', faculty = null, department = null, country = null, scopes = [], providerSlug = null, adminHeadId = null }) {
  loadState();
  /* A field is the type it says it is. String() used to do the validating, and String({a:1}) is the
     15-character "[object Object]", which passed the length check and signed in with the same
     object. A number is not an email either. */
  if (email === undefined || email === null || password === undefined || password === null) {
    throw new ApiError(400, 'Email and password are required.');
  }
  if (typeof email !== 'string' || typeof password !== 'string') {
    throw new ApiError(400, 'email and password must be text.');
  }
  if (name !== undefined && name !== null && typeof name !== 'string') {
    const kind = Array.isArray(name) ? 'list' : typeof name;
    throw new ApiError(400, `name must be text, not ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}.`);
  }
  /* The API router's two sentences, not a combined one of our own: an empty address and a short
     password are two different refusals, and the words have to be the same in both modes or a
     client matching the sentence can tell which layer it reached. */
  const lower = email.trim().toLowerCase();
  const secret = password;
  const fullName = String(name === undefined || name === null ? '' : name).trim();
  /* The same two rules the API router and the original controller apply, in the same words.
     Without them this layer created an account for "not-an-email" with a 1-character password:
     the page checks the form, but the API is the boundary, and anything that is not the page
     (a script, another site, a test) could register one and sign in with it. */
  if (!EMAIL_RE.test(lower)) throw new ApiError(400, 'A valid email address is required.');
  if (secret.length < 8) throw new ApiError(400, 'Password must be at least 8 characters.');
  /* A name is required, and it is not invented. This used to fall back to the part of the address
     before the @, which put a name on the account that nobody typed - a field filled in on the
     person's behalf is still a field that is wrong. The API router already refuses this request
     with the same 400, so lite answers it the same way. */
  if (!fullName) throw new ApiError(400, 'Your name is required.');
  if (fullName.length > MAX.name) throw new ApiError(400, `Name must be ${MAX.name} characters or fewer.`);
  /* The same two column limits the SQL router applies, so a value that saves in one mode saves in
     the other and a value that fails says the same sentence in both. */
  const askedFaculty = faculty === undefined || faculty === null ? null : String(faculty).trim();
  const askedDepartment = department === undefined || department === null ? null : String(department).trim();
  if (askedFaculty && askedFaculty.length > MAX.faculty) throw new ApiError(400, `Faculty must be ${MAX.faculty} characters or fewer.`);
  if (askedDepartment && askedDepartment.length > MAX.department) throw new ApiError(400, `Department must be ${MAX.department} characters or fewer.`);
  if (loadState().users.some((u) => u.email === lower)) throw new ApiError(409, 'An account with this email already exists.');
  const id = nextId();
  const row = {
    id,
    uuid: crypto.randomUUID(),
    email: lower,
    full_name: fullName,
    password_hash: bcrypt.hashSync(secret, 10),
    role,
    faculty: askedFaculty,
    department: askedDepartment,
    country: country === undefined || country === null ? null : String(country).trim(),
    /* A provider account carries the provider it reads, on the account. Nothing in a request can
       change it: the guard reads this field and no other. */
    provider_slug: providerSlug ? String(providerSlug).trim().toLowerCase() : null,
    /* Which administrator this one answers to (migration 032 puts the same column on accounts).
       Null means it heads itself: a root administrator. */
    admin_head_id: adminHeadId === undefined || adminHeadId === null ? null : Number(adminHeadId),
    avatar_url: null,
    bio: null,
    email_verified: 1,
    // the scopes the form granted, stored on the account itself
    scopes: Array.isArray(scopes) ? scopes.slice() : [],
    status: 'active',
    created_at: new Date().toISOString(),
    last_login_at: null,
  };
  loadState().users.push(row);
  saveState();
  return row;
}

// Demo accounts. A lite install has no seeded database, so they are created in
// the state file on the first run, all five of them, including both administrators.
//
// THE ADMINISTRATORS ARE LITE-ONLY DEMO SEATS. The full-mode seed (backend/seed/seed.js) refuses
// to create an admin without SEED_DEMO_ADMIN and a supplied password, and that rule is unchanged:
// a real installation must never carry an account whose password is published here. Lite mode is
// the local demo - no database, a state file on the machine, a server a person starts to show the
// product - and the walk it exists for ends at the approve step: publish a posting as the employer,
// then approve it as an administrator. Without those seats the walk stops dead at a sign-in form
// with no account behind it, which reads as a broken product rather than a missing seed.
const DEMO_PASSWORD = String(process.env.LITE_DEMO_PASSWORD || 'HuntYourTrack2026!');
// WHAT SEED_DEMO_ADMIN GOVERNS, and what it does not. This comment used to say an administrator is
// only created when the flag is set. The code has never done that: a lite boot creates both
// administrators every time, because the demo walk needs one and the first thing a person does on a
// fresh clone is sign in - a boot with no administrator is a broken first run, and that is worse
// than a demo seat that exists without being asked for. What the flag governs is the password: with
// SEED_DEMO_ADMIN=true the boot requires LITE_ADMIN_PASSWORD (or ADMIN_PASSWORD) of at least 8
// characters and refuses to start without one, so a run that asks for an administrator is never
// quietly handed the password published in this repository. With the flag unset the boot still
// creates both seats, on LITE_ADMIN_PASSWORD when it was given, else ADMIN_PASSWORD from a .env,
// else the published demo password. On a boot whose seats already exist, a supplied
// LITE_ADMIN_PASSWORD resets both administrators to it, so the password a person was told is the
// password that works. The full-mode seed is where the stricter rule lives.
const SEED_DEMO_ADMIN = process.env.SEED_DEMO_ADMIN === 'true';
const ADMIN_PASSWORD = String(process.env.LITE_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || '');
const DEMO_ACCOUNTS = [
  { email: 'student@huntyourtrack.local', full_name: 'Mariam Adel', role: 'student', faculty: 'computers-ai', department: 'Computer Science', country: 'Egypt' , bio: 'Third-year Computer Science student. Backend and cloud focus, currently working through Docker and Kubernetes.'},
  { email: 'employer@huntyourtrack.local', full_name: 'Nadia Fahmy', role: 'employer', faculty: 'computers-ai', department: 'Talent Acquisition', country: 'Egypt' , bio: 'Talent acquisition lead hiring for data and backend roles across the region.'},
  /* The provider seat. It reads one provider's page and that provider's courses and can do
     nothing else, so the demo password the repository publishes is the whole of what it protects.
     A second provider seat (any other provider) is made by an administrator through
     POST /auth/admin/provision, which is how the real one would be made too. */
  { email: 'provider@huntyourtrack.local', full_name: 'Laila Mansour', role: 'provider', provider_slug: 'coursera', faculty: 'computers-ai', department: 'Partnerships', country: 'Egypt' , bio: 'Partnerships lead at Coursera, looking after what the catalog carries of ours.'},
  { email: 'youssef.kamal@example.com', full_name: 'Youssef Kamal', role: 'admin', faculty: 'administration', department: 'platform-ops', country: 'Egypt' , bio: 'Platform operations and account provisioning for HuntYourTrack.', scopes: ADMIN_SCOPES },
  /* The seat the documentation names. It is a second administrator, not a second copy of the first:
     docs/reference/run-locally.md lists admin@huntyourtrack.local as an administrator the seed
     creates, backend/seed/demo-accounts.js has carried it as one since the demo console was added,
     and this list did not - so a person who followed the documentation on the lite path typed a
     correct address and a correct password and was answered 401, which reads as a broken product.
     It takes the same password rule as the other administrator: LITE_ADMIN_PASSWORD when this boot
     was given one, the documented demo password otherwise. demo_password marks it as the seat
     LITE_ADMIN_EMAIL must not rename, so a run that sets that variable still gets both seats. */
  { email: 'admin@huntyourtrack.local', full_name: 'Omar Haddad', role: 'admin', demo_password: true, faculty: 'administration', department: 'platform-ops', country: 'Egypt' , bio: 'Demo console seat: approves, revokes and takes down postings.', scopes: ADMIN_SCOPES },
];

function ensureDemoAccounts() {
  if (SEED_DEMO_ADMIN && ADMIN_PASSWORD.length < 8) {
    throw new Error(
      '[lite] SEED_DEMO_ADMIN=true needs LITE_ADMIN_PASSWORD (or ADMIN_PASSWORD) of at least 8 characters; ' +
      'refusing to create an admin account with the demo password that is published in this repository'
    );
  }
  const s = loadState();
  const added = [];
  const created = [];
  /* A seat that already exists keeps its row, and the administrator keeps its password - unless
     this boot was given one. LITE_ADMIN_PASSWORD was applied only when the seat was created, so a
     second boot with the variable set left an administrator nobody could sign in as, and the line
     above the prompt said the password it had been given. The obvious next move after that refusal
     is to delete the state file, which throws away every posting, application and message with it,
     and nothing on the screen suggests it. A supplied password is applied to the seat that exists,
     and the boot says which account it changed. */
  const repassworded = [];
  for (const account of DEMO_ACCOUNTS) {
    /* No seat is skipped. The administrator is created on every lite boot, with the supplied
       password when there is one and the demo password otherwise; the full-mode seed is where the
       "never with a published password" rule lives. */
    /* LITE_ADMIN_EMAIL renames the administrator this boot creates, and only that one: the demo
       console seat keeps its own address, because the documentation sends people to it by name. */
    const email = String(account.role === 'admin' && !account.demo_password ? process.env.LITE_ADMIN_EMAIL || account.email : account.email)
      .trim()
      .toLowerCase();
    const password = account.role === 'admin' ? (ADMIN_PASSWORD || DEMO_PASSWORD) : DEMO_PASSWORD;
    /* A seat is identified by the address it was created for, not by the address it holds now.
       Deleting your own account moves the address to a tombstone and keeps the row, so a boot that
       only looked at the live address would hand the same demo seat straight back and the deletion
       would last until the next restart. */
    if (s.users.some((u) => u.email === email || u.demo_seat === email)) {
      if (account.role === 'admin' && ADMIN_PASSWORD && ADMIN_PASSWORD.length >= 8) {
        const seat = s.users.find((u) => u.email === email || u.demo_seat === email);
        if (seat && !bcrypt.compareSync(ADMIN_PASSWORD, String(seat.password_hash || ''))) {
          seat.password_hash = bcrypt.hashSync(ADMIN_PASSWORD, 10);
          repassworded.push(email);
        }
      }
      continue;
    }
    s.users.push({
      id: nextId(),
      uuid: crypto.randomUUID(),
      email,
      full_name: account.full_name,
      password_hash: bcrypt.hashSync(password, 10),
      role: account.role,
      faculty: account.faculty,
      department: account.department,
      country: account.country,
      provider_slug: account.provider_slug || null,
      avatar_url: null,
      bio: null,
      email_verified: 1,
      scopes: Array.isArray(account.scopes) ? account.scopes.slice() : [],
      status: 'active',
      created_at: new Date().toISOString(),
      last_login_at: null,
      demo: true,
      demo_seat: email,
    });
    added.push(email);
    created.push({ email, role: account.role });
  }
  /* A state file written before scopes were stored has no scopes on the demo administrator.
     Record the set it already behaves as, once, so the console reads the account instead of
     falling back to a seat in the browser. An account whose scopes were deliberately emptied
     has the field and is left alone. */
  const repaired = [];
  for (const row of s.users) {
    if (row.demo && row.role === 'admin' && row.scopes === undefined) {
      row.scopes = ADMIN_SCOPES.slice();
      repaired.push(row.email);
    }
    if (row.status === undefined) row.status = 'active';
  }
  if (added.length || repaired.length || repassworded.length) saveState();
  if (repaired.length) console.log(`[lite] scopes recorded on the existing account(s): ${repaired.join(', ')}`);
  if (repassworded.length) {
    console.log(`[lite] the administrator's password is now the one this boot was given: ${repassworded.join(', ')}`);
  } else if (ADMIN_PASSWORD.length < 8) {
    /* Nothing was supplied, so an administrator that already exists was left exactly as it was.
       Saying so is the point: the boot prints the seats it created, and a person who reads that
       list as "these are the accounts and their passwords" needs the one seat it did not create
       named as unchanged rather than assumed. */
    const existingAdmin = s.users.find((u) => u.demo && u.role === 'admin');
    if (existingAdmin && !added.includes(existingAdmin.email)) {
      console.log(`[lite] ${existingAdmin.email} already existed: its password is unchanged. Start with LITE_ADMIN_PASSWORD=<at least 8 characters> to set it.`);
    }
  }
  if (added.length) {
    /* Every seat, and what each one is for, in the order the demo walk uses them: a person reading
       the console has to be able to tell which account approves a posting without opening the
       README. The password is one line because it is one password. */
    console.log('[lite] demo seats ready:');
    const SEAT_PURPOSE = {
      student: 'browse courses, save a track, apply to a posting',
      employer: 'publish a posting; it waits for approval',
      provider: 'read one provider page and the courses it carries',
      admin: 'approve, revoke and take down postings',
    };
    for (const a of created) {
      const password = a.role === 'admin' ? (ADMIN_PASSWORD || DEMO_PASSWORD) : DEMO_PASSWORD;
      console.log(`[lite]   ${a.email.padEnd(34)} ${String(a.role).padEnd(9)} ${SEAT_PURPOSE[a.role] || ''} (password: ${password})`);
    }
    console.log('[lite] lite mode is a local demo: these accounts live in .data/lite-state.json on this machine and the password is published in this repository, so do not expose this port.');
  }
  return added;
}

ensureDemoAccounts();

/* A demo employer with nothing to manage is not a demo of an employer.
 *
 * Every employer seat started with zero postings, so Manage Postings read "No postings yet", the
 * applicant table had no rows and the screening counts were all zero. A reader walking the
 * employer side found nothing to edit, delete or review. The page was fine; there was nothing on
 * it. This seeds one live posting per employer seat that owns none, and one application against it
 * from the student seat, so the board, the applicant list and the counts are not all empty.
 *
 * It is a seed and not a fixture: it writes only when the account owns no posting at all, it
 * carries the same row shape the publish route writes (postingsLib.normalize plus the decision the
 * admin approve route records), and nothing downstream has to know where the row came from. A
 * posting the employer deletes comes back on the next boot, because the demo's whole point is that
 * there is something to manage.
 */
const DEMO_POSTING_EMPLOYERS = [
  { email: 'employer@huntyourtrack.local', postingId: 'post-demo-data-engineering-intern', org: 'Nadia Fahmy Consulting' },
  /* Seeded only when the test accounts have been written into this state; a from-scratch lite state
     carries the four demo seats and not this one. */
  { email: 'hana.fathy@example.com', postingId: 'post-demo-hana-data-intern', org: 'Fahmy Consulting' },
];

function ensureDemoEmployerPostings() {
  const s = loadState();
  const students = (s.users || []).filter((u) => u.role === 'student');
  const student = students.find((u) => u.email === 'student@huntyourtrack.local')
    || students.find((u) => u.email === 'salma.ibrahim@example.com')
    || students[0];
  if (!student) return [];
  const admin = (s.users || []).find((u) => u.role === 'admin');
  const now = new Date();
  const deadline = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const added = [];
  for (const seat of DEMO_POSTING_EMPLOYERS) {
    const employer = (s.users || []).find((u) => u.email === seat.email);
    if (!employer) continue;
    if ((s.postings || []).some((p) => String(p.employer_user_id) === String(employer.id))) continue;
    if ((s.postings || []).some((p) => p.posting_id === seat.postingId)) continue;
    let clean;
    try {
      clean = postingsLib.normalize({
        title: 'Data Engineering Intern',
        org: seat.org,
        kind: 'internship',
        faculty: 'Computing & AI',
        location: 'Cairo, Egypt',
        deadline,
        apply_url: 'https://' + seat.org.toLowerCase().replace(/[^a-z]+/g, '') + '.example.com/careers/data-engineering-intern',
        description: 'Twelve weeks with the data team: build and maintain the pipelines behind the monthly reports, and write the checks that tell us when a load went wrong. Cairo-based, hybrid.',
      });
    } catch (err) {
      console.warn('[lite] the demo posting was not seeded: ' + ((err && err.message) || err));
      continue;
    }
    s.postings.push({
      posting_id: seat.postingId,
      employer_user_id: employer.id,
      /* The demo posting is written by the account that owns it, and says so: a row with no author
         would print 0 beside the only person on the team while the strip counted the posting. */
      created_by_user_id: employer.id,
      employer_name: employer.full_name || null,
      ...clean,
      status: 'approved_permanent',
      decided_by: admin ? admin.id : null,
      decided_at: now.toISOString(),
      created_at: now.toISOString(),
    });
    s.applications.push({
      id: nextId(),
      user_id: student.id,
      target_type: 'internship',
      target_id: seat.postingId,
      status: 'submitted',
      cover_note: null,
      submitted_at: now.toISOString(),
    });
    added.push(seat.email);
  }
  if (added.length) {
    saveState();
    console.log('[lite]   seeded one live posting and one application for: ' + added.join(', '));
  }
  return added;
}

ensureDemoEmployerPostings();

// ---------------------------------------------------------------- helpers
const lower = (v) => String(v === undefined || v === null ? '' : v).toLowerCase();
const has = (value, needle) => lower(value).includes(lower(needle));
/* The catalogue search folds Arabic spellings: the same word typed with a hamza and without, with a
   taa marbuta and with a haa, is one word to a reader and has to be one word to the box. The rule
   lives in backend/lib/arabic-fold.js and is derived from the account-name map, so a spelling folded
   there is folded here. Only the searches whose rows can carry Arabic use it; the plain `has` above
   is left alone for the rows that cannot. */
const { matches: arabicMatches } = require('../lib/arabic-fold');

function sortRows(rows, sort) {
  const copy = rows.slice();
  const by = {
    rating: (a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0),
    reviews: (a, b) => (Number(b.reviews_count) || 0) - (Number(a.reviews_count) || 0),
    enrolled: (a, b) => (Number(b.enrolled_count) || 0) - (Number(a.enrolled_count) || 0),
    title: (a, b) => String(a.title || '').localeCompare(String(b.title || '')),
    name: (a, b) => String(a.name || '').localeCompare(String(b.name || '')),
    courses: (a, b) => (Number(b.course_count) || 0) - (Number(a.course_count) || 0),
    deadline: (a, b) => String(a.deadline || '9999').localeCompare(String(b.deadline || '9999')),
    posted: (a, b) => String(b.posted_date || '').localeCompare(String(a.posted_date || '')),
  };
  const cmp = by[sort];
  return cmp ? copy.sort(cmp) : copy;
}

/* The sorts that order a course row. sortRows carries more keys for the other lists (name,
 * courses, deadline, posted); none of them order a course, and before this list existed an
 * unsupported ?sort= on /courses came back in file order with a 200. */
const COURSE_SORT_KEYS = ['rating', 'reviews', 'enrolled', 'title'];

function slice(rows, req) {
  // A catalogue load asks for the whole set in one request (all=1): the page paginates
  // locally afterwards, so sixty round trips buy nothing but latency, and PAGE_CAP stops
  // the walk short of the catalogue. The paged shape is unchanged; the one page holds
  // every row and limit reports how many.
  if (String(req.query.all || '') === '1') return { page: 1, limit: rows.length, items: rows.slice() };
  const { page, limit, offset } = pagination(req.query);
  return { page, limit, items: rows.slice(offset, offset + limit) };
}

function providerFor(row) {
  const s = store();
  return row.provider_id ? s.providers.find((p) => p.id === row.provider_id) || null : null;
}

// ---------------------------------------------------------------- router
const router = express.Router();
const startedAt = Date.now();

// ---------------------------------------------------------------- saved roadmap
// One roadmap per account per track, in the same state file as follows and saves.
// Same paths and same shapes as backend/routes/roadmap.api.routes.js in full mode.
const { MAX_PLAN_DEPTH, depthOf, planTooDeep } = require('../lib/json-depth');
const { roadmapProgress } = require('../lib/roadmap-progress');
const roadmapSkills = require('../lib/roadmap-skills');
const roadProof = require('../lib/roadmap-proof');
const { newMediaId, ALLOWED_MIME, MAX_MEDIA_BYTES } = require('../lib/media');
const ROADMAP_MAX_TRACK = 120;
const ROADMAP_MAX_BYTES = 64 * 1024;

/* The tracks this application actually has: the ones the CV matcher names, plus the ones the
   catalogue files its courses under. A track is not a free-text field, and storing a roadmap under
   "not-a-track" made a row no page can ever show. */
/* A track is a key in the roadmap table, so it has to be a bounded name rather than whatever text
 * arrived: the old route stored any string under a key of its own, so one account could create
 * unlimited rows and a 200,000-character key. The shape below is the shape the page already mints
 * - catalogue tracks ("web-development"), and "layer-N" for the layers a visitor builds by hand -
 * so it refuses junk without refusing a real roadmap. */
const TRACK_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function roadmapTrack(value) {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw new ApiError(400, `track must be text, not ${/^[aeiou]/.test(Array.isArray(value) ? 'list' : typeof value) ? 'an' : 'a'} ${Array.isArray(value) ? 'list' : typeof value}.`);
  }
  const track = (value === undefined || value === null ? '' : value).trim();
  /* no track yet is a state: a plan started before the student chose one is stored under '' */
  if (!track) return '';
  if (track.length > ROADMAP_MAX_TRACK) throw new ApiError(400, `track must be ${ROADMAP_MAX_TRACK} characters or fewer.`);
  if (!TRACK_PATTERN.test(track)) {
    throw new ApiError(400, 'track must be a short name of letters, digits, dots, dashes or underscores.');
  }
  return track;
}

const roadmapKey = (userId, track) => `${userId}::${track}`;

/* ── projects ──────────────────────────────────────────────────────────────
   A plan is a project with a name, and a track may hold more than one of them, which is what the
   student asked for on 16 Dec. This file used to keep one record per account per track, keyed
   `<user>::<track>`, so a second plan on the same track wrote over the first.

   A record now carries its own id, its track and its name, and its key is that id. A record
   written before this change is read as the project `t:<track>`: its key is unchanged, it is
   written back to the same key, and it gains a name from the plan's own `folderName` (or its
   track) the first time it is saved - so a machine that ran the old build keeps every plan it had
   and gains the names the container needs. */

function liteRoadmapRecords(userId) {
  const all = loadState().roadmaps || {};
  const prefix = `${userId}::`;
  return Object.keys(all)
    .filter((key) => key.indexOf(prefix) === 0)
    .map((key) => {
      const suffix = key.slice(prefix.length);
      const record = all[key] || {};
      const legacy = !/^p[0-9]+$/.test(suffix);
      return {
        key,
        id: record.id ? String(record.id) : (legacy ? `t:${suffix}` : suffix),
        track: record.track || (legacy ? suffix : ''),
        name: record.name || '',
        folder: record.folder || '',
        roadmap: record.roadmap || null,
        createdAt: record.createdAt || null,
        updatedAt: record.updatedAt || null,
      };
    });
}

function liteRoadmapById(userId, id) {
  const wanted = String(id == null ? '' : id);
  return liteRoadmapRecords(userId).find((r) => r.id === wanted) || null;
}

function liteRoadmapNewest(userId, track) {
  const rows = liteRoadmapRecords(userId).filter((r) => r.track === track);
  rows.sort((a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0)
    || String(b.id).localeCompare(String(a.id)));
  return rows[0] || null;
}

function liteRoadmapWrite(key, patch, discard = [], owner = null) {
  const s = loadState();
  if (!s.roadmaps) s.roadmaps = {};
  s.roadmaps[key] = { ...(s.roadmaps[key] || {}), ...patch };
  liteRemoveRoadProofs(s, owner, discard);
  saveState();
  return s.roadmaps[key];
}

function liteProjectId() {
  const s = loadState();
  s.projectSeq = (Number(s.projectSeq) || 0) + 1;
  return `p${s.projectSeq}`;
}

/* The name a record should carry after a write: what the plan says, then what the row already
   said, then its track. Never an empty name, because a project with no name is a row nobody can
   find in the list. */
function liteProjectName(record, roadmap, track) {
  const fromPlan = String((roadmap && roadmap.folderName) || '').trim();
  if (fromPlan) return fromPlan.slice(0, 80);
  if (record && record.name) return record.name;
  return String(track || '').slice(0, 80);
}

/* ── the skills a finished step earns, in this mode ────────────────────────
   Same rules as the SQL build, and the same module owns them (backend/lib/roadmap-skills.js):
   membership against the ladder node, and the skills the named course teaches. What differs is
   only where the two are kept - the catalogue is the shipped file here rather than course_skills
   rows, and the award lives in the state file rather than a table.

   The skills come from the catalogue row's own `skills` array, which is what
   frontend/js/course-skills.js reads for the same pills in the browser and what
   scripts/export/frontend-data.js writes out of course_skills. One source, two stores. */

let liteCourseIndex = null;

function liteCoursesById() {
  if (liteCourseIndex) return liteCourseIndex;
  const map = new Map();
  /* keyed by the catalogue's own id, which the store carries as `external_id`: `id` on those rows
     is the store's internal number, and a step names the catalogue id */
  for (const row of (store().courses || [])) if (row && row.external_id) map.set(String(row.external_id), row);
  liteCourseIndex = map;
  return liteCourseIndex;
}

function liteSkillRows(userId) {
  const s = loadState();
  const all = s.skills && typeof s.skills === 'object' ? s.skills : {};
  return Array.isArray(all[userId]) ? all[userId] : [];
}

function liteSkillWrite(userId, rows) {
  const s = loadState();
  if (!s.skills || typeof s.skills !== 'object') s.skills = {};
  s.skills[userId] = rows;
  saveState();
}

/* The award for one save, as a diff against the plan the account held before it: the same shape as
   the SQL build's sync(), because a board that awards on one build and not the other is two
   products. A step no longer done, or done with no course named, loses exactly its own rows. */
function liteAwardSkills({ userId, projectId, plan, previous }) {
  const done = roadmapSkills.doneOf(plan);
  const claims = roadmapSkills.claimsOf(plan);
  const previousDone = roadmapSkills.doneOf(previous);
  const previousClaims = roadmapSkills.claimsOf(previous);
  const now = new Date().toISOString();

  const clear = new Set();
  for (const stepId of Object.keys(previousDone)) {
    if (!Object.prototype.hasOwnProperty.call(done, stepId)) clear.add(stepId);
  }
  for (const stepId of Object.keys(done)) {
    if (!claims.has(stepId)) clear.add(stepId);
  }

  const write = new Map();
  for (const [stepId, courseId] of claims) {
    const wasDone = Object.prototype.hasOwnProperty.call(previousDone, stepId);
    const wasCourse = previousClaims.get(stepId);
    if (!wasDone || wasCourse !== courseId) write.set(stepId, courseId);
  }

  if (!clear.size && !write.size) return { awarded: 0, cleared: 0, named: claims.size };

  const kept = liteSkillRows(userId).filter((row) => !clear.has(row.step));
  const byStep = new Map();
  for (const row of kept) {
    if (!byStep.has(row.step)) byStep.set(row.step, []);
    byStep.get(row.step).push(row);
  }
  let awarded = 0;
  for (const [stepId, courseId] of write) {
    const course = liteCoursesById().get(String(courseId)) || null;
    const skills = course && Array.isArray(course.skills) ? course.skills : [];
    const existing = (byStep.get(stepId) || []).filter((row) => String(row.courseId || '') === String(courseId));
    const seen = new Set(existing.map((row) => row.skillKey));
    for (const skill of skills) {
      const key = roadmapSkills.skillKey(skill);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      existing.push({
        skill: String(skill).trim(),
        skillKey: key,
        step: stepId,
        projectId: projectId === null || projectId === undefined ? null : String(projectId),
        courseId: String(courseId),
        awardedAt: now,
        audience: 'everyone',
      });
      awarded += 1;
    }
    byStep.set(stepId, existing);
  }
  const rows = [];
  for (const list of byStep.values()) rows.push(...list);
  liteSkillWrite(userId, rows);
  return { awarded, cleared: clear.size, named: claims.size };
}

function liteAwardQuietly(input) {
  try {
    return liteAwardSkills(input);
  } catch (err) {
    console.error('[roadmap] lite skills award failed:', err && err.message ? err.message : err);
    return null;
  }
}

/* The account's skills with the course and project each came from: the same answer the SQL build
   gives, read from the state file.
 *
 * `everyoneOnly` is the reader a person's page makes, not the owner's own list: a skill the account
 * narrowed to a smaller audience is left out here. The filter is the SQL build's, in
 * backend/lib/roadmap-skills.js readForPerson, so the two layers cannot answer a page differently. */
function liteSkillList(userId, opts) {
  const rows = liteSkillRows(userId)
    .filter((row) => !(opts && opts.everyoneOnly) || String(row.audience || 'everyone') === 'everyone')
    .slice()
    .sort((a, b) => String(b.awardedAt || '').localeCompare(String(a.awardedAt || '')));
  const projects = new Map(liteRoadmapRecords(userId).map((r) => [String(r.id), r.name || '']));
  return rows.map((row) => {
    const course = row.courseId ? liteCoursesById().get(String(row.courseId)) : null;
    return {
      skill: row.skill,
      skillKey: row.skillKey,
      step: row.step,
      projectId: row.projectId || null,
      projectName: row.projectId ? projects.get(String(row.projectId)) || null : null,
      courseId: row.courseId || null,
      courseTitle: course ? (course.title || '') : null,
      provider: course ? (course.provider || '') : null,
      awardedAt: row.awardedAt || null,
      audience: row.audience || 'everyone',
    };
  });
}

router.get('/roadmap/skills', requireAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const skills = liteSkillList(req.user.id);
  res.json({ success: true, count: skills.length, skills });
});

router.get('/roadmap', requireAuth, asyncHandler(async (req, res) => {
  /* No ?track= means "whichever project I was last in": a browser that has never opened this
     account has no track to ask about, and the catalogue's first track is not the person's. Only
     an absent parameter means latest - ?track= is still the empty track, and still a 400. */
  if (req.query.track === undefined) {
    const rows = liteRoadmapRecords(req.user.id);
    rows.sort((a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0)
      || String(b.id).localeCompare(String(a.id)));
    const best = rows[0] || null;
    res.set('Cache-Control', 'no-store');
    /* empty is its own answer: a client that cannot tell "nothing saved" from "could not read"
       draws an empty canvas and means it */
    if (!best) {
      return res.json({
        success: true, track: null, projectId: null, name: '', roadmap: null, updatedAt: null, empty: true,
        progress: roadmapProgress(null),
      });
    }
    return res.json({
      success: true,
      track: best.track,
      projectId: best.id,
      name: best.name || best.track,
      roadmap: best.roadmap,
      updatedAt: best.updatedAt,
      empty: false,
      progress: roadmapProgress(best.roadmap),
    });
  }
  const track = roadmapTrack(req.query.track);
  const saved = liteRoadmapNewest(req.user.id, track);
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    track,
    projectId: saved ? saved.id : null,
    name: saved ? (saved.name || saved.track) : '',
    roadmap: saved ? saved.roadmap : null,
    updatedAt: saved ? saved.updatedAt : null,
    progress: roadmapProgress(saved ? saved.roadmap : null),
  });
}));

/* Every project this account has saved, with how much of each is done. Same route and same shape
   as full mode (backend/routes/roadmap.api.routes.js), counted by the same rule
   (lib/roadmap-progress.js) from the plan the canvas stored. */
router.get('/roadmaps', requireAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const roadmaps = liteRoadmapRecords(req.user.id)
    .map((record) => {
      const progress = roadmapProgress(record.roadmap);
      return {
        projectId: record.id,
        name: record.name || record.track,
        folder: record.folder || '',
        track: record.track,
        boxes: progress.boxes,
        done: progress.done,
        percent: progress.percent,
        empty: progress.boxes === 0,
        savedAt: record.createdAt || record.updatedAt || null,
        updatedAt: record.updatedAt || null,
      };
    })
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const boxes = roadmaps.reduce((sum, r) => sum + r.boxes, 0);
  const done = roadmaps.reduce((sum, r) => sum + r.done, 0);
  res.json({
    success: true,
    mode: 'lite',
    count: roadmaps.length,
    roadmaps,
    totals: { roadmaps: roadmaps.length, boxes, done, percent: boxes ? Math.round((done * 100) / boxes) : null },
  });
});

/* A save, to the project it names. Without a projectId this is the path every existing caller
   takes - server-mode.js and the pages that add a course to the roadmap - and it means the newest
   project on that track, created when the account holds none. */
router.put('/roadmap', requireAuth, asyncHandler(async (req, res) => {
  if (!req.is('application/json')) throw new ApiError(415, 'Send the roadmap as application/json.');
  const body = req.body || {};
  const track = roadmapTrack(body.track);
  const roadmap = body.roadmap;
  if (!roadmap || typeof roadmap !== 'object' || Array.isArray(roadmap)) {
    throw new ApiError(400, 'roadmap must be a JSON object, not a list.');
  }
  /* before the size check, which stringifies: see backend/lib/json-depth.js */
  const depth = depthOf(roadmap);
  if (depth > MAX_PLAN_DEPTH) throw new ApiError(400, planTooDeep(depth));

  const wanted = body.projectId === undefined || body.projectId === null ? '' : String(body.projectId).trim();
  const now = new Date().toISOString();
  if (wanted) {
    const record = liteRoadmapById(req.user.id, wanted);
    if (!record) throw new ApiError(404, 'That project is not on this account.');
    const removed = roadProof.reconcileProofs(roadmap, record.roadmap);
    checkLitePlanSize(roadmap);
    const name = liteProjectName(record, roadmap, track);
    liteRoadmapWrite(record.key, {
      id: record.id, track, name, roadmap, updatedAt: now, createdAt: record.createdAt || now,
    }, removed, req.user.id);
    liteAwardQuietly({ userId: req.user.id, projectId: record.id, plan: roadmap, previous: record.roadmap });
    return res.json({ success: true, track, projectId: record.id, name, updatedAt: now });
  }
  const newest = liteRoadmapNewest(req.user.id, track);
  if (newest) {
    const removed = roadProof.reconcileProofs(roadmap, newest.roadmap);
    checkLitePlanSize(roadmap);
    const name = liteProjectName(newest, roadmap, track);
    liteRoadmapWrite(newest.key, {
      id: newest.id, track, name, roadmap, updatedAt: now, createdAt: newest.createdAt || now,
    }, removed, req.user.id);
    liteAwardQuietly({ userId: req.user.id, projectId: newest.id, plan: roadmap, previous: newest.roadmap });
    return res.json({ success: true, track, projectId: newest.id, name, updatedAt: now });
  }
  roadProof.reconcileProofs(roadmap, null);
  checkLitePlanSize(roadmap);
  const id = liteProjectId();
  const name = liteProjectName(null, roadmap, track);
  liteRoadmapWrite(`${req.user.id}::${id}`, { id, track, name, roadmap, createdAt: now, updatedAt: now });
  liteAwardQuietly({ userId: req.user.id, projectId: id, plan: roadmap, previous: null });
  res.json({ success: true, track, projectId: id, name, updatedAt: now });
}));

/* A project, saved on purpose: the Save under the missing list. The page has been holding a draft
   in the browser until here, and this is the call that puts it in Projects. */
router.post('/roadmap/projects', requireAuth, asyncHandler(async (req, res) => {
  if (!req.is('application/json')) throw new ApiError(415, 'Send the project as application/json.');
  const body = req.body || {};
  const name = String(body.name === undefined || body.name === null ? '' : body.name).trim();
  if (!name) throw new ApiError(400, 'name is required.');
  if (name.length > 80) throw new ApiError(400, 'name must be 80 characters or fewer.');
  const track = roadmapTrack(body.track);
  /* a folder is a label on the row: the same rule the real server keeps */
  const folder = String(body.folder === undefined || body.folder === null ? '' : body.folder).trim().slice(0, 80);
  const roadmap = body.roadmap;
  if (!roadmap || typeof roadmap !== 'object' || Array.isArray(roadmap)) {
    throw new ApiError(400, 'roadmap must be a JSON object, not a list.');
  }
  const depth = depthOf(roadmap);
  if (depth > MAX_PLAN_DEPTH) throw new ApiError(400, planTooDeep(depth));
  roadProof.reconcileProofs(roadmap, null);
  checkLitePlanSize(roadmap);
  const id = liteProjectId();
  const now = new Date().toISOString();
  liteRoadmapWrite(`${req.user.id}::${id}`, { id, track, name, folder, roadmap, createdAt: now, updatedAt: now });
  /* A plan saved on purpose with steps already done awards them here, the same as the first save
     of a plan built before this shipped. */
  liteAwardQuietly({ userId: req.user.id, projectId: id, plan: roadmap, previous: null });
  const progress = roadmapProgress(roadmap);
  res.status(201).json({
    success: true,
    project: {
      projectId: id, name, folder, track, boxes: progress.boxes, done: progress.done, savedAt: now, updatedAt: now,
    },
  });
}));

/* Renaming a project that is already saved. The canvas renames through the save it already sends
   (the name is in the plan), so this is for the list itself. */
router.patch('/roadmap/projects/:id', requireAuth, asyncHandler(async (req, res) => {
  if (!req.is('application/json')) throw new ApiError(415, 'Send the name as application/json.');
  const body = req.body || {};
  const wantsFolder = Object.prototype.hasOwnProperty.call(body, 'folder');
  const name = String(body.name === undefined || body.name === null ? '' : body.name).trim();
  if (!name && !wantsFolder) throw new ApiError(400, 'name or folder is required.');
  if (name.length > 80) throw new ApiError(400, 'name must be 80 characters or fewer.');
  const record = liteRoadmapById(req.user.id, req.params.id);
  if (!record) throw new ApiError(404, 'That project is not on this account.');
  const folder = wantsFolder ? String(body.folder === undefined || body.folder === null ? '' : body.folder).trim().slice(0, 80) : record.folder;
  const nextName = name || record.name || '';
  liteRoadmapWrite(record.key, { name: nextName, folder, updatedAt: new Date().toISOString() });
  res.json({ success: true, project: { projectId: record.id, name: nextName, folder } });
}));

/* One project, by its id: what the Projects bar opens. Reading by id rather than by track is the
   point of the id - a track can hold more than one project. */
router.get('/roadmap/projects/:id', requireAuth, asyncHandler(async (req, res) => {
  const record = liteRoadmapById(req.user.id, req.params.id);
  if (!record) throw new ApiError(404, 'That project is not on this account.');
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    project: {
      projectId: record.id,
      name: record.name || record.track,
      folder: record.folder || '',
      track: record.track,
      roadmap: record.roadmap,
      savedAt: record.createdAt,
      updatedAt: record.updatedAt,
      progress: roadmapProgress(record.roadmap),
    },
  });
}));

function checkLitePlanSize(plan) {
  if (Buffer.byteLength(JSON.stringify(plan), 'utf8') > ROADMAP_MAX_BYTES) {
    throw new ApiError(413, `roadmap must be ${ROADMAP_MAX_BYTES / 1024} KB or smaller.`);
  }
}

function liteRemoveRoadProofs(state, owner, ids) {
  if (!ids.length || !Array.isArray(state.media)) return;
  const removed = new Set(ids);
  state.media = state.media.filter((m) => m.kind !== roadProof.KIND || String(m.user_id) !== String(owner) || !removed.has(m.id));
}

function liteChangeRoadProof(req, res, image) {
  const accountId = req.user.id;
  const record = liteRoadmapById(accountId, req.params.id);
  if (!record) throw new ApiError(404, 'That project is not on this account.');
  const state = loadState();
  const plan = { ...record.roadmap };
  const mediaId = image ? newMediaId() : null;
  const previous = roadProof.changeProof(plan, req.params.step, mediaId);
  checkLitePlanSize(plan);
  if (image) {
    if (!Array.isArray(state.media)) state.media = [];
    state.media.push({ id: mediaId, user_id: accountId, kind: roadProof.KIND, mime: image.mime, size: image.bytes.length, data: image.bytes.toString('base64') });
  }
  liteRoadmapWrite(record.key, { roadmap: plan, updatedAt: new Date().toISOString() }, previous ? [previous] : [], accountId);
  res.json({ success: true, mediaId });
}

router.put('/roadmap/projects/:id/proof/:step', requireAuth, express.raw({ type: [...ALLOWED_MIME], limit: MAX_MEDIA_BYTES }),
  asyncHandler(async (req, res) => liteChangeRoadProof(req, res, roadProof.imageFrom(req))));
router.delete('/roadmap/projects/:id/proof/:step', requireAuth, asyncHandler(async (req, res) => liteChangeRoadProof(req, res, null)));
router.get('/roadmap/proof/:id', requireAuth, asyncHandler(async (req, res) => {
  const id = req.params.id;
  const state = loadState();
  const row = roadProof.MEDIA_ID.test(id) && Array.isArray(state.media) && state.media.find((m) => m.id === id && m.kind === roadProof.KIND && String(m.user_id) === String(req.user.id));
  if (!row) throw new ApiError(404, 'No such picture.');
  roadProof.sendProof(res, row.mime, Buffer.from(row.data, 'base64'));
}));
router.delete('/roadmap/projects/:id', requireAuth, asyncHandler(async (req, res) => {
  const record = liteRoadmapById(req.user.id, req.params.id);
  if (!record) throw new ApiError(404, 'That project is not on this account.');
  const state = loadState();
  liteRemoveRoadProofs(state, req.user.id, Object.values(roadProof.proofMap(record.roadmap)));
  delete state.roadmaps[record.key];
  saveState();
  res.json({ success: true, removed: record.id });
}));

/* Enrolling in a track from its card. Same path and same shape as
   backend/routes/tracks.api.routes.js in full mode, so a card that works on the SQL build works on
   the demo: the account keeps the track it is on, and the next page reads it back. */
router.post('/tracks/enroll', requireAuth, asyncHandler(async (req, res) => {
  const role = String(req.user.role || '').toLowerCase();
  if (role !== 'student') {
    /* The same sentence as full mode, and it never asks a signed-in account to sign in: that was
       the complaint this route answers. */
    const kind = role
      ? `${/^[aeiou]/i.test(role) ? 'an' : 'a'} ${role} account`
      : 'an account that is not a student';
    throw new ApiError(403, `Enrolling in a track belongs to a student account. This is ${kind}, so nothing was recorded.`);
  }
  const body = req.body || {};
  /* An empty track is a state on a plan, and only there. Enrolling is the account saying which track
     it is on, and "none" is not one of the answers - it would clear the account's track through a
     route that never meant to allow it. The guard is here rather than inside roadmapTrack, because
     that helper is shared with the plan's own read and write, where the empty value is the point. */
  if (!String(body.track === undefined || body.track === null ? '' : body.track).trim()) {
    throw new ApiError(400, 'track is required.');
  }
  const track = roadmapTrack(body.track);
  const previousTrack = String(req.user.career_track || '');
  req.user.career_track = track;
  /* The onboarding path is what makes the answers readable at all (lib/shapes.js: onboardingOf
     answers null without one). The SQL build's column defaults to 'beginner' for the same reason:
     the wizard's path and the student's track are two answers, and only the track was asked for. */
  if (!req.user.onboarding_path) req.user.onboarding_path = 'beginner';
  saveState();
  res.json({
    success: true,
    track,
    previousTrack,
    changed: previousTrack !== track,
    savedAt: new Date().toISOString(),
  });
}));

// ------------------------------------------------------------- applications
// Same paths and same shapes as backend/routes/opportunities.api.routes.js in
// full mode; the rows live in the same state file as roadmaps and saves, so the
// apply button works whichever data layer is serving.
const APPLICATION_TARGETS = new Set(['course', 'internship', 'job']);

/* Employer postings carry ids of this shape (postingsLib.newId), which is how a row whose posting
   no longer exists is told apart from a catalogue row the page simply did not load. */
const POSTING_ID = /^post-/;

function applicationTarget(body) {
  const targetType = String(body.targetType || '').toLowerCase();
  if (!APPLICATION_TARGETS.has(targetType)) {
    throw new ApiError(400, 'targetType must be course, internship or job.');
  }
  const id = body.id || body.targetId || body.courseId || body.internshipId || body.jobId;
  if (!id) throw new ApiError(400, 'id is required.');
  return { targetType, id: fieldText(id, 'id') };
}

/* Does the target this write names actually exist?
 *
 * This layer has no foreign keys, so nothing stopped a caller storing an application or a save
 * against an id that matches no row: the student's list then showed a row with no title, and the
 * employer's Hiring Hub listed a candidate for a seat that is not there. The lookups are the same
 * ones the read routes use, so a row a page can open is a row a write can name. An
 * 'internship' id may also be an approved employer posting, because the apply dialog posts the id
 * it was given from the merged opportunity list (backend/routes/opportunities.api.routes.js
 * resolveTarget does the same in full mode). */
function targetExists(targetType, rawId) {
  const s = store();
  const key = String(rawId);
  const numeric = Number(key);
  const inMap = (map) => map.has(key) || (Number.isFinite(numeric) && map.has(numeric));
  /* An Arabic edition is a course too. The catalogue keeps the 1,757 Arabic rows in their own
     list (localisationById) and the id a card carries is theirs - `ar-almentor-708` - so a save
     answered "Course not found" for every row on the Arabic catalogue while the card painted
     itself saved. Same rule as the full-mode router: an id in either list is a course. */
  if (targetType === 'course') return inMap(s.courseById) || s.localisationById.has(key);
  if (targetType === 'job') {
    if (inMap(s.jobById)) return true;
    /* the employer's own live posting is a job as well as an internship: this branch only checked
       the catalogue, so a student applying to an employer's Job was told "Job not found" while the
       posting was on the jobs board */
    return (loadState().postings || []).some((p) => String(p.posting_id) === key && postingsLib.LIVE.includes(p.status));
  }
  if (targetType === 'provider') return s.bySlug.has(key) || s.providers.some((p) => String(p.id) === key);
  if (targetType === 'internship') {
    if (inMap(s.internshipById)) return true;
    return (loadState().postings || []).some((p) => String(p.posting_id) === key && postingsLib.LIVE.includes(p.status));
  }
  return false;
}

function targetMissing(targetType) {
  return new ApiError(404, targetType === 'course' ? 'Course not found.'
    : targetType === 'job' ? 'Job not found.'
      : targetType === 'provider' ? 'Provider not found.'
        : 'Internship not found.');
}

router.post('/applications', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const { targetType, id } = applicationTarget(body);
  if (!targetExists(targetType, id)) throw targetMissing(targetType);
  const s = loadState();
  if (!s.applications) s.applications = [];
  /* One application per student per target: the rule MySQL enforces with
     uq_applications_user_target (database/sql/student/028_application_target_unique.sql). This layer
     has no keys, so the check lives here. Without it the same candidate appears twice in the
     employer's table. A second call answers with the row that already exists rather than an error,
     because the application is on the server and the dialog should say so. */
  const already = (s.applications || []).find((a) => String(a.user_id) === String(req.user.id)
    && String(a.target_type) === targetType && String(a.target_id) === id);
  if (already) {
    return res.status(200).json({
      success: true,
      alreadyApplied: true,
      application: { id: already.id, targetType, targetId: id, status: already.status },
    });
  }
  const application = {
    id: nextId(),
    user_id: req.user.id,
    target_type: targetType,
    target_id: id,
    status: 'submitted',
    cover_note: body.coverNote || null,
    submitted_at: new Date().toISOString(),
  };
  s.applications.push(application);
  saveState();
  res.status(201).json({
    success: true,
    application: { id: application.id, targetType, targetId: id, status: 'submitted' },
  });
}));

/* The withdraw button in frontend/js/server-mode.js sends PATCH /applications/:id/status, and this
   layer did not answer it: the student pressed Withdraw, the call 501'd, and the row stayed
   'submitted' on the screen and in the store. Same rule as full mode
   (backend/routes/opportunities.api.routes.js): the six statuses the enum holds, the row's owner or
   an administrator, and the same answer shape. */
const APPLICATION_STATUSES = ['draft', 'submitted', 'in_review', 'accepted', 'rejected', 'withdrawn'];

router.patch('/applications/:id/status', requireAuth, (req, res, next) => {
  const status = String((req.body || {}).status || '');
  if (!APPLICATION_STATUSES.includes(status)) {
    return next(new ApiError(400, `status must be one of ${APPLICATION_STATUSES.join(', ')}`));
  }
  const row = (loadState().applications || []).find((a) => String(a.id) === String(req.params.id));
  if (!row) return next(new ApiError(404, 'Application not found.'));
  if (req.user.role !== 'admin' && String(row.user_id) !== String(req.user.id)) {
    return next(new ApiError(403, 'Not your application.', { code: 'FORBIDDEN_OTHER_ACCOUNT' }));
  }
  row.status = status;
  saveState();
  res.json({ success: true, mode: 'lite', id: row.id, status });
});

router.get('/applications', requireAuth, asyncHandler(async (req, res) => {
  const s = store();
  const rows = (loadState().applications || [])
    .filter((a) => a.user_id === req.user.id)
    .slice()
    .reverse()
    // The title of what was applied to, under the same keys full mode returns, so
    // the student page renders the row without knowing which layer served it.
    .map((a) => {
      const key = String(a.target_id);
      const row = { ...a };
      if (a.target_type === 'internship') {
        const opp = s.internshipById.get(key);
        const posted = (loadState().postings || []).find((x) => x.posting_id === key);
        row.internship_external = key;
        row.internship_title = opp ? opp.title : (posted ? posted.title : null);
        /* the posting this application named is gone: say so rather than letting the page fall back
           to a word that reads like a title */
        row.postingRemoved = !opp && !posted && POSTING_ID.test(key);
      } else if (a.target_type === 'course') {
        const course = s.courseById.get(key);
        row.course_external = key;
        row.course_title = course ? course.title : null;
      } else if (a.target_type === 'job') {
        const job = s.jobById.get(key);
        const posted = (loadState().postings || []).find((x) => x.posting_id === key);
        row.job_external = key;
        row.job_title = job ? job.title : (posted ? posted.title : null);
        row.job_company = job ? job.company : (posted ? (posted.org || null) : null);
        row.postingRemoved = !job && !posted && POSTING_ID.test(key);
      } else if (a.target_type === 'posting') {
        /* The full stack files an application to an employer's Job as a 'posting' rather than a
           catalogue 'job' (resolveTarget returns the posting when the id is one). This layer files
           the same application as 'job', but a row written by the other layer can reach a read here,
           and a read that only knew 'job' would print the fallback word for it. */
        const posted = (loadState().postings || []).find((x) => x.posting_id === key);
        row.posting_external = key;
        row.posting_title = posted ? posted.title : null;
        row.postingRemoved = !posted && POSTING_ID.test(key);
      }
      return row;
    });
  res.json({ success: true, count: rows.length, applications: rows });
}));

router.get('/health', (req, res) => {
  const s = store();
  const resolved = modeInfo();
  res.set('Cache-Control', 'no-store, max-age=0');
  res.json({
    success: true,
    status: 'ok',
    ok: true,
    mode: 'lite',
    /* Whether this process chose the shipped dataset or fell back to it because the database did
       not answer. Both answer 200 here - lite mode is a supported way to run - but a deployment
       that ended up here by accident has to be able to see that it did. */
    fallback: resolved.fallback,
    fallbackReason: resolved.fallback ? resolved.reason : null,
    warning: resolved.fallback
      ? 'This process is serving the shipped dataset because the database did not answer; nothing written here reaches a database.'
      : null,
    service: 'HuntYourTrack API',
    version: '3.0.0',
    architecture: 'modular (routes/controllers/middleware)',
    engine: 'Express + file-backed dataset (no MySQL, no MongoDB)',
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    at: new Date().toISOString(),
    db: {
      mysql: { connected: false, mode: 'lite' },
      mongodb: { connected: false, mode: 'lite' },
    },
    databases: {
      mysql: { connected: false, mode: 'lite', note: 'not used in lite mode; the dataset is read from frontend/data' },
      mongodb: { connected: false, mode: 'lite', note: 'not used in lite mode' },
    },
    data: { source: 'frontend/data', loadedAt: s.loadedAt, loadMs: s.loadMs, counts: s.counts },
  });
});

// The public totals. Same body as the full stack, computed from the dataset.
router.get('/stats', (req, res) => {
  const s = store();
  res.set('Cache-Control', 'no-store, max-age=0');
  res.json({
    success: true,
    at: new Date().toISOString(),
    mode: 'lite',
    courses: { total: s.counts.catalogueCourses != null ? s.counts.catalogueCourses : s.counts.courses },
    providers: {
      total: s.counts.providers,
      verifiedProviders: s.counts.verifiedProviders,
      providersWithCourses: s.counts.providersWithCourses,
      providersWithoutCourses: s.counts.providers - s.counts.providersWithCourses,
    },
    internships: { total: s.counts.internships },
    jobs: { total: s.counts.jobs },
    totalCourseLocalizations: s.counts.localizations,
    pageChecked: s.counts.pageChecked,
    atsFeed: s.counts.atsFeed,
    verification: {
      pageChecked: s.counts.pageChecked,
      atsFeed: s.counts.atsFeed,
      either: s.counts.jobs,
      note: 'pageChecked and atsFeed overlap; a posting confirmed both ways counts in both',
    },
  });
});

// ---------------------------------------------------------------- auth
router.post('/auth/register', asyncHandler(async (req, res) => {
  const body = req.body || {};
  /* A request that asks for an administrator is refused, not quietly answered with a student
     account: a 201 to a request the server did not honour is a lie the caller can quote, and the
     account it got is one they did not ask for. An unknown role is refused for the same reason.

     The administrator refusal is the API router's, status and sentence both
     (backend/routes/auth.api.routes.js:82). The same request has to get the same answer whichever
     mode the client hit: lite used to answer 400 "cannot be self-registered" where the API answers
     403 "can only be provisioned by an existing admin", so the status alone told a caller which
     layer it was talking to, and a client that handled one got the other wrong. 403 is the right
     one: the request was understood and refused on authorization, not malformed. */
  const askedRole = body.role === undefined || body.role === null ? '' : String(body.role).trim().toLowerCase();
  if (askedRole === 'admin') throw new ApiError(403, 'Admin accounts can only be provisioned by an existing admin.');
  /* A provider seat is a claim about a company. Anyone could type "Coursera" into a public form,
     so the role is refused here exactly as an administrator is refused: a seat is provisioned by
     an existing administrator (POST /auth/admin/provision) or seeded, never self-registered. */
  if (askedRole === 'provider') throw new ApiError(403, 'Provider accounts can only be provisioned by an existing admin.');
  if (askedRole && askedRole !== 'student' && askedRole !== 'employer') throw new ApiError(400, 'Invalid role specified.');
  const user = createUser({
    email: body.email,
    password: body.password,
    name: body.name || body.fullName,
    role: askedRole === 'employer' ? 'employer' : 'student',
    faculty: body.faculty || null,
    department: body.department || null,
    country: body.country || null,
  });
  res.status(201).json({ success: true, ...issueSession(user, req, res), user: publicUser(user) });
}));

router.post('/auth/login', asyncHandler(async (req, res) => {
  const body = req.body || {};
  if (body.email === undefined || body.email === null || body.password === undefined || body.password === null) {
    throw new ApiError(400, 'Email and password are required.');
  }
  if (typeof body.email !== 'string' || typeof body.password !== 'string') {
    throw new ApiError(400, 'email and password must be text.');
  }
  const email = body.email.trim().toLowerCase();
  const password = body.password;
  if (!email || !password) throw new ApiError(400, 'Email and password are required.');
  const user = loadState().users.find((u) => u.email === email);
  /* Always one comparison: against the account's hash when there is one, otherwise against
     NO_ACCOUNT_HASH. Same 401 either way. */
  const ok = bcrypt.compareSync(password, user ? user.password_hash : NO_ACCOUNT_HASH);
  if (!ok || !user) {
    throw new ApiError(401, 'Invalid email or password.', { code: 'AUTH_BAD_CREDENTIALS' });
  }
  /* Checked after the password, so the answer cannot be used to discover which addresses
     exist. A suspended or removed account is refused here, and its old sessions are dead. */
  if (!isActive(user)) {
    throw new ApiError(403, user.status === 'deleted'
      ? 'This account was removed. Ask an administrator to restore it.'
      : 'This account is suspended. Ask an administrator to restore access.');
  }
  res.json({ success: true, ...issueSession(user, req, res), user: publicUser(user) });
}));

router.get('/auth/me', requireAuth, (req, res) => {
  res.json({ success: true, user: publicUser(req.user), cv: publicCv(req.user.cv) });
});

/* The same endpoint in this mode, answered from the lite session store. The reasoning is in
   backend/routes/auth.api.routes.js beside the SQL one: the cookie carries the session token, the
   front end can lose the copy it stores, and a browser that opened a page must not be told to sign
   in by every call it makes. Nothing is minted; the token returned is the one the cookie holds. */
router.get('/auth/session-token', (req, res) => {
  const fromCookie = readCookie(req);
  const found = fromCookie ? roleForToken(fromCookie) : null;
  if (!found) throw new ApiError(401, 'No live session behind this browser: the token this page holds is not one this build issued.', { code: 'AUTH_SESSION_UNKNOWN' });
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, token: fromCookie });
});

router.get('/auth/session', requireAuth, (req, res) => {
  const token = bearer(req);
  const session = loadState().sessions.find((s) => s.token === token) || null;
  res.json({
    success: true,
    user: publicUser(req.user),
    session: session
      ? { id: session.id, created_at: session.createdAt, expires_at: session.expiresAt, ip: session.ip, user_agent: session.userAgent }
      : null,
  });
});

/* The same avatar rule as the API router: a picture or a link to one, under a size the page
 * can keep. Without it the lite path would accept what MySQL refuses. */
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

router.patch('/auth/profile', requireAuth, (req, res, next) => {
  const body = req.body || {};
  const user = req.user;
  if (body.avatarUrl !== undefined) checkAvatar(body.avatarUrl);
  /* A name made of spaces is not a name: trimming it to nothing would leave an account with
     no name on every page that prints one. Refused here, not only in the form, with the same
     decision the API router makes (lib/validate.profileName) so the two layers cannot drift. */
  const askedName = body.name !== undefined ? body.name : body.fullName;
  const next_ = {};
  try {
    if (askedName !== undefined) next_.full_name = profileName(askedName);
    if (body.faculty !== undefined) next_.faculty = fieldText(body.faculty, 'faculty', { required: false });
    if (body.department !== undefined) next_.department = fieldText(body.department, 'department', { required: false });
    if (body.bio !== undefined) next_.bio = fieldText(body.bio, 'bio', { required: false });
    if (body.country !== undefined) next_.country = fieldText(body.country, 'country', { required: false });
  } catch (err) {
    return next(err);
  }
  if (body.avatarUrl !== undefined) next_.avatar_url = body.avatarUrl;
  for (const [key, value] of Object.entries(next_)) user[key] = value;
  saveState();
  res.json({ success: true, user: publicUser(user) });
});

/* The devices this account is signed in on, and ending one of them. Same shape as the
 * API router: one row per live session, and revoking a row removes it on the server. */
router.get('/auth/sessions', requireAuth, (req, res) => {
  const token = bearer(req);
  const rows = loadState().sessions
    .filter((s) => s.userId === req.user.id && (!s.expiresAt || new Date(s.expiresAt) > new Date()))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({
    success: true,
    sessions: rows.map((s) => ({
      id: s.id,
      current: s.token === token,
      ...devices.describe(s.userAgent),
      ip: s.ip || null,
      signedInAt: s.createdAt,
      expiresAt: s.expiresAt,
    })),
  });
});

router.post('/auth/sessions/revoke', requireAuth, (req, res) => {
  const id = String((req.body || {}).id || '');
  if (!id) throw new ApiError(400, 'A session id is required.');
  const st = loadState();
  const row = st.sessions.find((s) => s.id === id && s.userId === req.user.id);
  if (!row) throw new ApiError(404, 'That session is not one of yours, or it has already ended.');
  if (row.token === bearer(req)) throw new ApiError(400, 'That is this device. Sign out to end it.');
  st.sessions = st.sessions.filter((s) => s.id !== id);
  saveState();
  res.json({ success: true, revoked: id });
});

/* Change your own password. Same refusals, same shape, as the API router's route. */
router.post('/auth/password', requireAuth, (req, res) => {
  const body = req.body || {};
  const current = String(body.currentPassword || '');
  const next = String(body.newPassword || '');
  if (!current) throw new ApiError(400, 'Your current password is required.');
  if (next.length < 8) throw new ApiError(400, 'The new password must be at least 8 characters.');
  const user = req.user;
  if (!bcrypt.compareSync(current, user.password_hash)) throw new ApiError(400, 'That is not your current password.');
  if (bcrypt.compareSync(next, user.password_hash)) throw new ApiError(400, 'The new password must be different from the current one.');
  user.password_hash = bcrypt.hashSync(next, 10);
  /* Every other session ends with the change, the way /auth/reset ends them: a password changed
     because somebody else had it is not a change while their session keeps working. The token
     making this request is kept, so the tab in use stays signed in. */
  const state = loadState();
  const mine = bearer(req);
  state.sessions = state.sessions.filter((s) => s.userId !== user.id || s.token === mine);
  saveState();
  res.json({ success: true, changed: true });
});

/* The onboarding answers, on the account itself. The same three names the SQL build keeps on
   student_profiles, so publicUser answers the same shape in both modes and the pages read one
   field either way. Validated with the same rules as the API router. */
const ONBOARDING_PATHS = new Set(['beginner', 'experienced']);

router.put('/auth/onboarding', requireAuth, (req, res, next) => {
  const body = req.body || {};
  const path = String(body.path || '').trim();
  if (!ONBOARDING_PATHS.has(path)) {
    return next(new ApiError(400, 'The starting path must be beginner or experienced.'));
  }
  const user = req.user;
  const skills = [];
  const asked = Array.isArray(body.skills) ? body.skills : [];
  for (const raw of asked) {
    const skill = String(raw === undefined || raw === null ? '' : raw).trim().slice(0, 60);
    if (!skill || skills.includes(skill)) continue;
    skills.push(skill);
    if (skills.length >= 20) break;
  }
  user.onboarding_path = path;
  user.career_track = String(body.careerTrack || '').trim().slice(0, 100);
  user.detected_skills_json = skills;
  /* Who set the track, in the same vocabulary the full backend writes (backend/routes/
     auth.api.routes.js): the roadmap prints 'the track you chose' only for an answer that came
     from here or from an enrolment, so a lite account left this empty and the page could not say
     where its track came from. */
  user.career_track_source = 'onboarding';
  /* The wizard may fill a faculty and may never overwrite one (the owner's call, 2026-12-12): the
     field is also set by an administrator, so a student re-running the wizard must not undo that. */
  const askedFaculty = String(body.faculty || '').trim().slice(0, MAX.faculty);
  if (askedFaculty && !String(user.faculty || '').trim()) user.faculty = askedFaculty;
  saveState();
  res.json({ success: true, onboarding: { path, careerTrack: user.career_track, skills }, user: publicUser(user) });
});

/* The CV a reader checked, kept on the account instead of in the tab that read it.
 * The file is still read in the browser (js/cv-text.js) and the page posts the text it got back,
 * so this stores what the reader was shown rather than a document. Before this route existed a
 * check lived in exactly one page load: the dashboard's CV readiness card disappeared on a reload
 * and the card asked for the same file again, which is a promise the product could not keep.
 * The text is stored because a score with no CV behind it cannot be re-scored, recommended from,
 * or shown again after the tab is gone. */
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
  /* How many postings the check scored the CV against. Stored because the card draws it beside the
     skills: a card that is thinner after a reload than before it is the same small lie as a figure
     that is not there at all. */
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
  /* How many skills the check's vocabulary holds; see the SQL route for why it is stored. */
  const vocab = body.vocabSize === undefined || body.vocabSize === null || body.vocabSize === '' ? null : Number(body.vocabSize);
  if (vocab !== null && (!Number.isInteger(vocab) || vocab < 0 || vocab > 100000)) {
    throw new ApiError(400, 'The vocabulary size must be a whole number, 0 or more.');
  }
  return { text, fileName, score, max, skills, postings, gaps, vocab, checkedAt: new Date().toISOString() };
}

/* The uploaded file, read into text and kept, or null when the body carried the text itself. In
   this mode the bytes live in the state file as base64: the same record the SQL layer keeps in
   cv_files, so a page cannot tell which layer answered it. */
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
    kind: read.kind,
    base64: req.file.buffer.toString('base64'),
    text: read.text,
  };
}

/* What a page is told about a stored CV. The text stays on the account: no page needs to receive
 * a whole CV to draw a score, and shipping it to every surface would put it in more places than
 * the one that shows it. The shape is the SQL layer's publicCv, field for field. */
function publicCv(cv) {
  if (!cv || !cv.text) return null;
  const track = cv.track && cv.track.id
    ? {
      id: String(cv.track.id),
      name: cv.track.name ? String(cv.track.name) : String(cv.track.id),
      ladder: cv.track.ladder || null,
      named: Array.isArray(cv.track.named) ? cv.track.named : [],
      matched: cv.track.matched === undefined ? null : cv.track.matched,
      considered: cv.track.considered === undefined ? null : cv.track.considered,
    }
    : null;
  const file = cv.file && cv.file.name
    ? { name: String(cv.file.name), mime: String(cv.file.mime || ''), size: Number(cv.file.size) || 0, url: '/api/v1/auth/cv/file' }
    : null;
  const score = cv.score === undefined ? null : cv.score;
  return {
    fileName: cv.fileName || '',
    score,
    max: cv.max === undefined ? null : cv.max,
    skills: Array.isArray(cv.skills) ? cv.skills : [],
    postings: cv.postings === undefined ? 0 : cv.postings,
    gaps: cv.gaps === undefined ? null : cv.gaps,
    vocabSize: cv.vocab === undefined ? null : cv.vocab,
    checkedAt: cv.checkedAt || null,
    characters: String(cv.text || '').length,
    track,
    file,
    atsScore: score,
    profileUpdatedAt: cv.checkedAt || null,
  };
}

router.put('/auth/cv', requireAuth, receiveCvFile, async (req, res, next) => {
  let cv;
  try {
    const file = await cvFileFrom(req);
    const body = cvBodyOf(req);
    cv = cvFromBody(file ? Object.assign({}, body, { text: file.text, fileName: body.fileName || file.name }) : body);
    /* The track the skills point at, by the ladder rule in lib/cv-track.js: computed here, never
       accepted from the caller. */
    const track = cvTrack.trackForSkills(cv.skills);
    if (track) cv.track = { id: track.track, name: track.name, ladder: track.ladder, named: track.named, matched: track.matched, considered: track.considered };
    if (file) cv.file = { name: file.name, mime: file.mime, size: file.size, kind: file.kind, base64: file.base64 };
    else if (req.user.cv && req.user.cv.file && req.user.cv.file.name === cv.fileName) cv.file = req.user.cv.file;
  } catch (err) {
    return next(err);
  }
  req.user.cv = cv;
  /* The account's track follows the CV that is on it, every time: the document the student gave us
     decides the track, not whichever one arrived first. A CV that names no track leaves it alone. */
  if (cv.track && cv.track.id) {
    req.user.career_track = cv.track.id;
    req.user.career_track_source = 'cv';
  }
  saveState();
  res.json({ success: true, cv: publicCv(cv) });
});

router.get('/auth/cv', requireAuth, (req, res) => {
  res.json({ success: true, cv: publicCv(req.user.cv) });
});

/* The CV file itself, to its owner and nobody else. */
router.get('/auth/cv/file', requireAuth, (req, res, next) => {
  const file = req.user.cv && req.user.cv.file;
  if (!file || !file.base64) return next(new ApiError(404, 'No CV file is stored on this account.'));
  const bytes = Buffer.from(String(file.base64), 'base64');
  const name = String(file.name || 'cv').replace(/["\\\r\n]/g, '').slice(0, 160) || 'cv';
  res.set('Content-Type', String(file.mime || 'application/octet-stream'));
  res.set('Content-Length', String(bytes.length));
  res.set('Content-Disposition', `inline; filename="${name}"`);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'private, no-store');
  res.send(bytes);
});

/* Deleting your own account, against the JSON store. The same cascade the API router applies, for
 * the same reasons, written once here so the two layers cannot disagree:
 *   - the login is soft-deleted: the row survives with status 'deleted', an address nothing can
 *     sign in with and a password hash nothing can match;
 *   - personal content goes: the CV, the bio, the photo, the saved items, the follows, the roadmap
 *     and the notifications;
 *   - the applications stay, because they are also the employer's applicant list, and the name on
 *     them now reads "Deleted account" because it is read from this row;
 *   - every session is revoked, so the browser that asked is signed out and so is every other one.
 * Messages are left as sent: a message is a record the other side of the conversation holds. */
router.delete('/auth/account', requireAuth, (req, res, next) => {
  const body = req.body || {};
  const user = req.user;
  if (String(body.confirm || '').trim() !== 'DELETE') {
    return next(new ApiError(400, 'Type DELETE in the box to confirm: deleting an account cannot be undone.'));
  }
  const password = String(body.password || '');
  if (!password) return next(new ApiError(400, 'Your current password is required to delete the account.'));
  if (!bcrypt.compareSync(password, user.password_hash || '')) {
    return next(new ApiError(400, 'That is not your current password, so nothing was deleted.'));
  }
  const state = loadState();
  /* Every count reads the key its own writer writes, and the two map-shaped collections are walked
     instead of filtered. Lite rows are not uniform: applications are written with user_id (the
     column they map to) and everything else with userId, while profiles and roadmaps are objects
     keyed by link id and by `${userId}::${track}`. A counter that guessed reported 0 applications
     for an account that had one, and a filter over an object removed nothing at all, which left a
     deleted account's published profile still published. */
  const mine = (row, keys) => !!row && keys.some((k) => String(row[k]) === String(user.id));
  const removed = { saves: 0, follows: 0, sessions: 0, notifications: 0, profiles: 0, roadmaps: 0, achievements: 0, media: 0 };
  const sweep = (list, counter, field) => (Array.isArray(list) ? list.filter((r) => {
    if (!mine(r, [field])) return true;
    removed[counter] += 1;
    return false;
  }) : []);
  state.saves = sweep(state.saves, 'saves', 'userId');
  state.follows = sweep(state.follows, 'follows', 'userId');
  state.sessions = sweep(state.sessions, 'sessions', 'userId');
  state.notifications = sweep(state.notifications, 'notifications', 'userId');
  /* Achievements are written with user_id, the column they map to, and they are the student's own
     record of what they did - the same rule that clears the CV and the saved items. */
  state.achievements = sweep(state.achievements, 'achievements', 'user_id');
  /* And the pictures those rows carried: an image that outlives its account is still served at its
     own address, which is exactly the thing a deletion is supposed to end. */
  state.media = sweep(state.media, 'media', 'user_id');
  for (const id of Object.keys(state.profiles || {})) {
    if (mine(state.profiles[id], ['userId', 'user_id'])) { delete state.profiles[id]; removed.profiles += 1; }
  }
  for (const key of Object.keys(state.roadmaps || {})) {
    if (String(key).startsWith(String(user.id) + '::')) { delete state.roadmaps[key]; removed.roadmaps += 1; }
  }
  /* The applications stay: they are the employer's applicant list as much as this person's record.
     Counted with the key their writer uses, so the answer matches the rows it is describing. */
  const kept = { applications: (state.applications || []).filter((r) => mine(r, ['user_id', 'userId'])).length };
  user.status = 'deleted';
  /* Lite has no dedicated deleted_at field either. Record the tombstone time in updated_at, matching
     the account row's MySQL timestamp used by the employer applicant read. */
  user.updated_at = new Date().toISOString();
  /* The seat this row was created for, kept so a restart cannot re-create it (ensureDemoAccounts). */
  user.demo_seat = user.demo_seat || user.email;
  user.email = 'deleted+' + user.id + '@deleted.invalid';
  user.password_hash = bcrypt.hashSync(require('crypto').randomUUID(), 10);
  user.full_name = 'Deleted account';
  user.avatar_url = null;
  user.bio = null;
  user.faculty = null;
  user.department = null;
  delete user.cv;
  delete user.detected_skills_json;
  saveState();
  res.json({ success: true, deleted: true, mode: 'lite', removed, kept });
});

/* Forgot and reset by email, against the JSON store. Same answers, same single use, same
 * "end every session" step as the API router - including the development-transport branch, which
 * hands the link back so a demo build with no inbox can still be completed. */
router.post('/auth/forgot', asyncHandler(async (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const developmentTransport = mail.mode() !== 'http';
  const answer = { success: true, sent: !developmentTransport, emailConfigured: !developmentTransport };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { res.json(answer); return; }
  if (!reset.allow(`${req.ip || ''}|${email}`)) { res.json(answer); return; }

  if (!reset.configuredOrigin()) {
    console.error('[reset] PUBLIC_ORIGIN is not set: no reset link can be built, so none is sent. '
      + 'Set it to the origin people reach this site on, for example https://your.host');
    if (developmentTransport) answer.linkUnavailable = true;
    res.json(answer);
    return;
  }

  const user = loadState().users.find((u) => u.email === email);
  if (user) {
    const token = reset.mintToken();
    const link = reset.link(token);
    const st = loadState();
    st.passwordResets = (st.passwordResets || []).filter((r) => !r.usedAt);
    st.passwordResets.push({
      id: crypto.randomUUID(),
      userId: user.id,
      tokenHash: reset.hashToken(token),
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + reset.TTL_MINUTES * 60000).toISOString(),
      usedAt: null,
      ip: req.ip || null,
    });
    saveState();
    await mail.send({ to: email, subject: 'Reset your HuntYourTrack password', text: reset.text(link) });
    if (developmentTransport) answer.devResetUrl = link;
  }
  res.json(answer);
}));

router.post('/auth/reset', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const token = String(body.token || '');
  const next = String(body.newPassword || '');
  if (!token) throw new ApiError(400, 'This reset link is incomplete. Ask for a new one.');
  if (next.length < 8) throw new ApiError(400, 'The new password must be at least 8 characters.');

  const st = loadState();
  const row = (st.passwordResets || []).find(
    (r) => r.tokenHash === reset.hashToken(token) && !r.usedAt && new Date(r.expiresAt).getTime() > Date.now()
  );
  if (!row) throw new ApiError(400, 'This reset link has expired or has already been used. Ask for a new one.');

  const user = st.users.find((u) => u.id === row.userId);
  if (!user) throw new ApiError(400, 'This reset link has expired or has already been used. Ask for a new one.');
  user.password_hash = bcrypt.hashSync(next, 10);
  row.usedAt = new Date().toISOString();
  st.sessions = st.sessions.filter((s) => s.userId !== user.id);
  saveState();
  res.json({ success: true, reset: true });
}));

/* Whether a message can leave this build, in the same words the API router uses. The sign-in page
   asks this before it writes the sentence above its address field, so that sentence describes the
   transport this build is running instead of the site it is not. */
router.get('/auth/mail-status', (req, res) => {
  const configured = mail.mode() === 'http';
  res.json({ success: true, configured, transport: configured ? 'http' : 'development' });
});

router.get('/auth/dev-mailbox', adminOnly, adminScope('manage_settings'), (req, res) => {
  res.json({ success: true, transport: mail.describe(), messages: mail.recent() });
});

async function logoutHandler(req, res) {
  const token = bearer(req);
  const st = loadState();
  st.sessions = st.sessions.filter((s) => s.token !== token);
  saveState();
  clearSessionCookie(req, res);
  res.json({ success: true, loggedOut: true });
}

router.post('/auth/logout', requireAuth, logoutHandler);
router.get('/auth/logout', requireAuth, logoutHandler);

router.post('/auth/admin/provision', adminOnly, adminScope('manage_users'), asyncHandler(async (req, res) => {
  const body = req.body || {};
  // validated before the account exists, so a bad scope cannot leave a half-created admin
  const scopes = adminScopesFrom(body);
  /* Two seats come out of this route now: an administrator, and a provider. A provider seat is
     bound to one provider of the directory, and the binding is checked here rather than accepted
     as typed: a seat pointing at a slug no page answers would be an account that signs in to
     nothing. */
  const askedRole = String(body.role === undefined || body.role === null ? 'admin' : body.role).trim().toLowerCase();
  if (askedRole !== 'admin' && askedRole !== 'provider') {
    throw new ApiError(400, 'An administrator can provision an admin account or a provider account.');
  }
  /* Being an administrator is not the permission to make more of them. The head administrator
     hands out the supervision; a sub-admin works inside what it was given and cannot mint a peer
     of the account it answers to. */
  if (askedRole === 'admin' && !hierarchy.isRootAdmin(loadState().users, req.user.id)) {
    throw new ApiError(403, 'Only the head administrator can provision another administrator.');
  }
  let providerSlug = null;
  if (askedRole === 'provider') {
    providerSlug = String(body.providerSlug === undefined || body.providerSlug === null ? '' : body.providerSlug).trim().toLowerCase();
    if (!providerSlug) throw new ApiError(400, 'A provider account needs the provider it belongs to (providerSlug).');
    const known = store().bySlug.get(providerSlug);
    if (!known) throw new ApiError(404, `No provider in the directory has the slug "${providerSlug}".`);
  }
  const user = createUser({
    email: body.email,
    password: body.password,
    name: body.name,
    role: askedRole,
    faculty: body.faculty || null,
    department: body.department || null,
    providerSlug,
    scopes: askedRole === 'admin' ? scopes : [],
    /* An administrator provisioned here answers to the administrator that provisioned it, which
       is what makes "one head admin and four sub-admins under it" a fact this layer can check
       rather than a description of the demo. A provider seat is not part of the admin team. */
    adminHeadId: askedRole === 'admin' ? req.user.id : null,
  });
  res.status(201).json({ success: true, user: publicUser(user) });
}));

// ---------------------------------------------------------------- a provider's own page
/* A provider account is provisioned (an administrator sets provider_slug on it) and signs in like
   any other account. What it may read is decided by lib/provider-scope.js and by nothing the
   request carries: its own provider row and its own courses. A request that names another
   provider is refused with a 403 that says which provider the account is actually signed in as,
   because the page, the API and a hand-written request all have to get the same answer.

   Read-only on purpose: this is the seat that lets a provider see what the catalog holds of
   theirs, and there is no management verb here yet. */
router.get('/provider/me', requireAuth, (req, res, next) => {
  try {
    const own = providerScope.scopeFor(req.user, null);
    const s = store();
    const provider = s.bySlug.get(own) || null;
    if (!provider) {
      throw new ApiError(404, `This account is bound to "${own}", and no provider in the directory has that slug.`);
    }
    const courses = s.byProvider.get(provider.id) || [];
    const internships = s.internships.filter((i) => i.provider_id === provider.id);
    res.json({
      success: true,
      account: { name: req.user.full_name, email: req.user.email, providerSlug: own },
      provider: providerOut(provider),
      // the numbers the page shows: what the catalog holds of theirs, not what it holds in total
      stats: {
        courses: courses.length,
        freeCourses: courses.filter((c) => c.is_free).length,
        internships: internships.length,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/provider/courses', requireAuth, (req, res, next) => {
  try {
    const own = providerScope.scopeFor(req.user, req.query.provider);
    const s = store();
    const provider = s.bySlug.get(own) || null;
    if (!provider) {
      throw new ApiError(404, `This account is bound to "${own}", and no provider in the directory has that slug.`);
    }
    const rows = s.byProvider.get(provider.id) || [];
    const { page, limit } = pagination(req.query);
    const start = (page - 1) * limit;
    const items = rows.slice(start, start + limit).map((c) => courseOut(c, c.skills, provider));
    res.json(Object.assign(paged(items, rows.length, page, limit, 'courses'), {
      provider: providerOut(provider),
      // which provider these rows belong to, read back from the session and not from the request
      scope: { providerSlug: own, readOnly: true },
    }));
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------- catalogue
/* What learners may see. The shipped catalogue file is read-only, so an administrator's decision
   to take a course out lives in the state file; a course with no decision is visible. */
function courseVisibility(state, row) {
  const rec = state.courseVisibility[String(row.external_id || row.id)];
  return rec && rec.visibility ? rec.visibility : 'visible';
}

/* The same decision for the other two catalogue tables. The shipped files are read-only, so the
   administrator's decision lives in the state file here as it does for a course; a row with no
   decision is visible, which is what the file holds. */
function internshipVisibility(state, row) {
  const rec = state.internshipVisibility[String(row.external_id || row.id)];
  return rec && rec.visibility ? rec.visibility : 'visible';
}
function jobVisibility(state, row) {
  const rec = state.jobVisibility[String(row.external_id || row.id)];
  return rec && rec.visibility ? rec.visibility : 'visible';
}

router.get('/courses', (req, res) => {
  const s = store();
  const q = req.query;
  let rows = s.courses.filter((c) => courseVisibility(loadState(), c) === 'visible');
  if (q.q) rows = rows.filter((c) => arabicMatches(c.title, q.q) || arabicMatches(c.provider_name, q.q) || arabicMatches(c.description, q.q) || arabicMatches(c.track, q.q));
  if (q.track && q.track !== 'all') rows = rows.filter((c) => lower(c.track) === lower(q.track));
  if (q.faculty && q.faculty !== 'all') rows = rows.filter((c) => lower(c.faculty) === lower(q.faculty));
  if (q.level && q.level !== 'all') rows = rows.filter((c) => lower(c.level) === lower(q.level));
  if (q.language && q.language !== 'all') rows = rows.filter((c) => lower(c.language) === lower(q.language));
  if (q.region && q.region !== 'all') rows = rows.filter((c) => lower(c.region) === lower(q.region));
  if (q.platform && q.platform !== 'all') rows = rows.filter((c) => lower(c.platform) === lower(q.platform));
  if (q.provider) rows = rows.filter((c) => lower(c.provider_slug) === lower(q.provider) || lower(c.provider_name) === lower(q.provider));
  if (q.free === '1' || q.free === 'true') rows = rows.filter((c) => c.is_free);
  rows = sortRows(rows, checkSort(q.sort, COURSE_SORT_KEYS, 'GET /api/v1/courses', 'rating') || 'rating');
  const { page, limit, items } = slice(rows, req);
  res.json(paged(items.map((c) => courseOut(c, c.skills, providerFor(c))), rows.length, page, limit, 'courses'));
});

router.get('/courses/:id', (req, res, next) => {
  const s = store();
  const key = String(req.params.id);
  const row = s.courseById.get(key) || s.courseById.get(Number(key));
  if (!row) return next(new ApiError(404, 'Course not found.'));
  if (courseVisibility(loadState(), row) !== 'visible') {
    /* A bookmark to a course that was taken out is not a broken link: the record exists and the
       decision was deliberate, so the answer says which. */
    return next(new ApiError(404, 'This course was taken out of the catalogue by an administrator.'));
  }
  const provider = providerFor(row);
  const localisation = s.localisationById.get(row.external_id) || null;
  const related = s.courses.filter((c) => c.id !== row.id && c.track && lower(c.track) === lower(row.track)).slice(0, 6);
  res.json({
    success: true,
    course: courseOut(row, row.skills, provider),
    provider: provider ? providerOut(provider) : null,
    detail: null,
    localisation,
    related: related.map((c) => courseOut(c, c.skills, providerFor(c))),
    mode: 'lite',
  });
});

router.get('/providers', (req, res) => {
  const s = store();
  const q = req.query;
  let rows = s.providers;
  if (q.q) rows = rows.filter((p) => has(p.name, q.q) || has(p.country, q.q));
  if (q.type && q.type !== 'all') rows = rows.filter((p) => lower(p.type) === lower(q.type));
  if (q.country && q.country !== 'all') rows = rows.filter((p) => lower(p.country) === lower(q.country));
  if (q.region && q.region !== 'all') rows = rows.filter((p) => lower(p.region) === lower(q.region));
  if (q.hasCourses === '1' || q.hasCourses === 'true') rows = rows.filter((p) => p.has_courses);
  // the console's status filter: without this the answer ignored the filter it was given
  if (q.status && q.status !== 'all') rows = rows.filter((p) => lower(p.status || 'active') === lower(q.status));
  rows = sortRows(rows, q.sort || 'name');
  const { page, limit, items } = slice(rows, req);
  res.json(paged(items.map(providerOut), rows.length, page, limit, 'providers'));
});

router.get('/providers/:slug', (req, res, next) => {
  const s = store();
  const key = String(req.params.slug);
  const provider = s.bySlug.get(key) || s.providers.find((p) => String(p.id) === key) || null;
  if (!provider) return next(new ApiError(404, 'Provider not found.'));
  const courses = s.byProvider.get(provider.id) || [];
  const internships = s.internships.filter((i) => i.provider_id === provider.id);
  const { page, limit } = pagination(req.query);
  res.json({
    success: true,
    provider: providerOut(provider),
    courseCount: courses.length,
    courses: courses.slice(0, limit).map((c) => courseOut(c, c.skills, provider)),
    internships: internships.map((i) => internshipOut(i, i.skills)),
    page,
    limit,
  });
});

router.get('/tracks', (req, res) => {
  const s = store();
  const counts = new Map();
  for (const c of s.courses) {
    const key = c.track || 'Other';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const tracks = [...counts.entries()]
    .map(([track, count]) => ({ track, count }))
    .sort((a, b) => b.count - a.count);
  res.json({ success: true, mode: 'lite', source: 'dataset', hierarchy: s.tracks, tracks });
});

router.get('/meta/facets', (req, res) => {
  const s = store();
  const distinct = (rows, key) => [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort();
  res.json({
    success: true,
    facets: {
      tracks: distinct(s.courses, 'track'),
      faculties: distinct(s.courses, 'faculty'),
      levels: distinct(s.courses, 'level'),
      languages: distinct(s.courses, 'language'),
      regions: distinct(s.courses, 'region'),
      platforms: distinct(s.courses, 'platform'),
      providerTypes: distinct(s.providers, 'type'),
      countries: distinct(s.providers, 'country'),
      disciplines: distinct(s.internships, 'discipline'),
    },
  });
});

router.get('/search', (req, res) => {
  const s = store();
  const q = String(req.query.q || req.query.query || '').trim();
  if (!q) throw new ApiError(400, 'A search query is required.');
  // One page of each kind, and the match count over all of them. These used to be one field: the
  // route sliced the list and then reported the slice, so q=python answered counts.courses = 20
  // against 192 matching rows, and the same field meant 10 in full mode because that page is
  // smaller. counts is now the number of rows that matched; returned is the size of this page.
  const PAGE = 20;
  const st = loadState();
  const matchedCourses = s.courses.filter((c) => courseVisibility(st, c) === 'visible'
    && (arabicMatches(c.title, q) || arabicMatches(c.provider_name, q) || arabicMatches(c.track, q)));
  const matchedProviders = s.providers.filter((p) => has(p.name, q));
  const matchedInternships = s.internships.filter((i) => internshipVisibility(st, i) === 'visible'
    && (has(i.title, q) || has(i.org_name, q)));
  const matchedJobs = s.jobs.filter((j) => jobVisibility(st, j) === 'visible'
    && (has(j.title, q) || has(j.company, q)));
  const courses = matchedCourses.slice(0, PAGE);
  const providers = matchedProviders.slice(0, PAGE);
  const internships = matchedInternships.slice(0, PAGE);
  const jobs = matchedJobs.slice(0, PAGE);
  res.json({
    success: true,
    query: q,
    counts: {
      courses: matchedCourses.length,
      providers: matchedProviders.length,
      internships: matchedInternships.length,
      jobs: matchedJobs.length,
    },
    returned: { courses: courses.length, providers: providers.length, internships: internships.length, jobs: jobs.length },
    pageSize: PAGE,
    courses: courses.map((c) => courseOut(c, c.skills, providerFor(c))),
    providers: providers.map(providerOut),
    internships: internships.map((i) => internshipOut(i, i.skills)),
    jobs: jobs.map((j) => jobOut(j, j.skills)),
  });
});

// ---------------------------------------------------------------- opportunities
router.get(['/internships', '/opportunities'], (req, res) => {
  const s = store();
  const q = req.query;
  const st = loadState();
  let rows = s.internships.filter((i) => internshipVisibility(st, i) === 'visible');
  if (q.q) rows = rows.filter((i) => has(i.title, q.q) || has(i.org_name, q.q) || has(i.description, q.q));
  if (q.discipline && q.discipline !== 'all') rows = rows.filter((i) => lower(i.discipline) === lower(q.discipline));
  if (q.type && q.type !== 'all') rows = rows.filter((i) => lower(i.type) === lower(q.type));
  if (q.location && q.location !== 'all') rows = rows.filter((i) => has(i.location, q.location));
  if (q.region && q.region !== 'all') rows = rows.filter((i) => lower(i.region) === lower(q.region));
  if (q.paid === '1' || q.paid === 'true') rows = rows.filter((i) => !!i.stipend);
  rows = sortRows(rows, q.sort || 'deadline');
  // Approved employer postings join the same list, so a posting an admin approved is reachable
  // through the one read path the page already uses. They are merged in BEFORE the slice, not
  // appended to each page after it: appending meant every approved posting came back once per
  // page, so a row landed twice across a boundary and any count summed from the pages was too
  // high (measured: 311 rows for 310 ids at limit=200, and one posting three times at limit=100).
  const extra = approvedPostings();
  // Approved postings come first: an employer's posting is the freshest thing in the list and an
  // admin has just looked at it, so it belongs on the first page rather than behind 300 internships
  // sorted by a deadline it may not share. Order aside, they are ordinary rows now - paged once.
  const combined = extra.map((posted) => ({ posted })).concat(rows.map((row) => ({ row })));
  const { page, limit, items } = slice(combined, req);
  const out = items.map((it) => (it.posted ? it.posted : internshipOut(it.row, it.row.skills)));
  res.json(paged(out, combined.length, page, limit, 'opportunities'));
});

router.get('/internships/:id', (req, res, next) => {
  const s = store();
  const key = String(req.params.id);
  const row = s.internshipById.get(key) || s.internshipById.get(Number(key));
  /* The same answer a hidden course gives: not found. A row an administrator took out of the
     catalogue is out of the site, not only out of its lists. */
  if (!row || internshipVisibility(loadState(), row) !== 'visible') return next(new ApiError(404, 'Internship not found.'));
  const similar = s.internships
    .filter((i) => i.id !== row.id && i.discipline && lower(i.discipline) === lower(row.discipline))
    .sort((a, b) => String(a.deadline || '').localeCompare(String(b.deadline || '')))
    .slice(0, 5)
    .map((i) => ({ external_id: i.external_id, title: i.title, org_name: i.org_name, deadline: i.deadline, location: i.location }));
  res.json({ success: true, opportunity: internshipOut(row, row.skills), similar });
});

router.get('/jobs', (req, res) => {
  const s = store();
  const q = req.query;
  const st = loadState();
  let rows = s.jobs.filter((j) => jobVisibility(st, j) === 'visible');
  if (q.q) rows = rows.filter((j) => has(j.title, q.q) || has(j.company, q.q) || has(j.description, q.q));
  if (q.country && q.country !== 'all') rows = rows.filter((j) => lower(j.country) === lower(q.country));
  if (q.location && q.location !== 'all') rows = rows.filter((j) => has(j.location, q.location));
  if (q.source && q.source !== 'all') rows = rows.filter((j) => lower(j.source) === lower(q.source));
  if (q.remote === '1' || q.remote === 'true') rows = rows.filter((j) => j.remote);
  rows = sortRows(rows, q.sort || 'posted');
  const { page, limit, items } = slice(rows, req);
  res.json(paged(items.map((j) => jobOut(j, j.skills)), rows.length, page, limit, 'jobs'));
});

router.get('/jobs/:id', (req, res, next) => {
  const s = store();
  const key = String(req.params.id);
  const row = s.jobById.get(key) || s.jobById.get(Number(key));
  if (!row || jobVisibility(loadState(), row) !== 'visible') return next(new ApiError(404, 'Job not found.'));
  res.json({ success: true, job: jobOut(row, row.skills) });
});

// ---------------------------------------------------------------- social
function listFor(kind, userId) {
  return loadState()[kind].filter((r) => r.userId === userId);
}

function visibleFollowPerson(users, uuid, viewerId) {
  /* Either identifier, because a search row is what a follow starts from and the row's id is
     whatever this layer handed out: the uuid the full stack answers with, or the internal number a
     store written before uuids carries. Matching only `u.uuid || u.id` meant a store where the uuid
     existed refused the number - the search handed back an id the follow route could not resolve, so
     a student found somebody and pressing Follow answered 404 "No person to follow with that id".
     GET /people/:id has always accepted both; this is the same rule, in the same order. */
  return users.find((u) => (String(u.uuid || '') === uuid || String(u.id) === uuid)
    && String(u.id) !== String(viewerId)
    && String(u.role || 'student') !== 'admin' && String(u.status || 'active') === 'active');
}

/* The live course postings a company published, by the name its follow carries. Read here so the
   list and the press that writes a row answer the same shape: the press answered the stored row
   alone, and a company row with no courses field reads, on the page, as a row that could not be
   checked - which is a red line about a fault that has not happened. */
function companyPublishedCourses(state, name) {
  const wanted = lower(String(name || '').trim());
  if (!wanted) return [];
  const today = new Date().toISOString().slice(0, 10);
  return (state.postings || []).filter((p) => postingsLib.onBoard(p) && p.kind === 'course'
    && (!p.deadline || String(p.deadline).slice(0, 10) >= today)
    && lower(String(p.org || p.employer_name || '').trim()) === wanted)
    .map((p) => ({ id: p.posting_id, title: p.title }));
}

router.get('/follows', requireAuth, (req, res) => {
  const state = loadState();
  const follows = listFor('follows', req.user.id).map((row) => {
    if (row.targetType === 'company') {
      return { ...row, publishedCourses: companyPublishedCourses(state, row.targetId) };
    }
    if (row.targetType === 'provider') {
      const dir = store();
      const provider = dir.bySlug.get(row.targetId) || dir.providers.find((p) => String(p.id) === row.targetId);
      if (provider) return { ...row, target: provider.name, provider_slug: provider.slug };
    }
    if (row.targetType !== 'person') return row;
    const person = visibleFollowPerson(state.users || [], row.targetId, req.user.id);
    return { ...row, target: person ? person.full_name : null, available: Boolean(person) };
  });
  res.json({ success: true, count: follows.length, follows });
});

router.post('/follows', requireAuth, (req, res) => {
  const body = req.body || {};
  /* One vocabulary in both layers: the follow button sends targetType and entityType, and
     `employer` and `company` are the same target (backend/lib/follows.js). */
  const targetType = normalizeFollowType(body);
  if (!isFollowType(targetType)) throw new ApiError(400, `targetType must be ${FOLLOW_TYPES.join(', ')}.`);
  /* A company follow is a name, and `name` is one of the names a caller may send (lib/follows.js
     followTargetId). A company with no identity is refused here rather than stored: the full-mode
     route used to store it as a provider called "provider" because slugify('') answers that word,
     and both layers answer this refusal with the same sentence. */
  const rawTarget = body.targetId || body.id || body.target || body.providerId || body.providerSlug
    || body.providerName || body.trackSlug || body.track || body.name || '';
  if (targetType === 'company' && !String(rawTarget || '').trim()) {
    throw new ApiError(400, 'A company follow needs the company it follows: send name with the '
      + 'company, or targetId, id, providerId or providerSlug. Nothing was stored.');
  }
  const asked = fieldText(rawTarget, 'targetId');
  /* A provider is followed by id, slug or the name the catalogue spells it with - the same three
     things full mode's sentence names, and it reads all three now. The name is matched here rather
     than inside targetExists, because that function is shared with /saves and a save that resolved
     to a different provider would be the worse bug. */
  let targetId = asked;
  const person = targetType === 'person' ? visibleFollowPerson(loadState().users || [], asked, req.user.id) : null;
  if (targetType === 'person' && !person) throw new ApiError(404, 'No person to follow with that id.');
  if (targetType === 'provider' && !targetExists('provider', asked)) {
    const named = store().providers.find((p) => String(p.name || '').toLowerCase() === String(asked).toLowerCase());
    if (!named) {
      throw new ApiError(404, 'Provider not found: send providerId, providerSlug or name of a provider in the catalogue.');
    }
    targetId = String(named.slug || named.id);
  }
  loadState();
  const existing = loadState().follows.find((f) => f.userId === req.user.id && f.targetType === targetType && f.targetId === targetId);
  const out = (row) => {
    if (person) return { ...row, target: person.full_name, available: true };
    /* A company row answers with the courses it published, the way GET /follows answers it: the
       page reads this answer into its own copy of the follow, so a row written without the field is
       a row whose courses group has nothing to read until the next full read of the list. */
    if (row.targetType === 'company') return { ...row, publishedCourses: companyPublishedCourses(loadState(), row.targetId) };
    return row;
  };
  if (existing) return res.json({ success: true, follow: out(existing), alreadyFollowing: true });
  const follow = { id: nextId(), userId: req.user.id, targetType, targetId, createdAt: new Date().toISOString() };
  loadState().follows.push(follow);
  saveState();
  res.status(201).json({ success: true, follow: out(follow) });
});

/* The same read as GET /employers/me/followers in full mode: a company follow stores the name the
   button sent, so the count matches the same names, and counts people rather than rows. */
router.get('/employers/me/followers', requireAuth, (req, res, next) => {
  if (!req.user || (req.user.role !== 'employer' && req.user.role !== 'admin')) {
    return next(new ApiError(403, 'Requires role: employer or admin'));
  }
  const s = loadState();
  /* The names as they are written, and the same names lowered for matching: matchedOn answers the
     question "what did you count against", and a lowercased list answers it less well. */
  const names = new Set();
  const lowered = new Set();
  const add = (value) => {
    const written = String(value || '').trim();
    if (!written) return;
    names.add(written);
    lowered.add(written.toLowerCase());
  };
  add(req.user.full_name);
  add(req.user.name);
  (s.postings || [])
    .filter((p) => String(p.employer_user_id) === String(req.user.id))
    .forEach((p) => { add(p.org); add(p.employer_name); });
  const people = new Set(
    (s.follows || [])
      .filter((f) => String(f.targetType) === 'company' && lowered.has(String(f.targetId || '').trim().toLowerCase()))
      .map((f) => String(f.userId))
  );
  res.json({
    success: true,
    mode: 'lite',
    count: people.size,
    matchedOn: [...names],
    rule: 'counted from company follows that name your organisation, one person once',
  });
});

router.delete('/follows/:targetType/:targetId', requireAuth, (req, res) => {
  loadState();
  /* The same aliasing as the POST, so unfollowing an employer removes the company row it made. */
  const targetType = normalizeFollowType({ targetType: req.params.targetType });
  const before = loadState().follows.length;
  loadState().follows = loadState().follows.filter(
    (f) => !(f.userId === req.user.id && f.targetType === targetType && f.targetId === req.params.targetId)
  );
  saveState();
  res.json({ success: true, removed: before !== loadState().follows.length });
});

// Same shape as GET /saves in full mode: one row per save, the saved item's own id
// in the column for its type, so a page can read either data layer the same way.
//
// The titles are the join full mode gets from its LEFT JOIN. Without them a saved row on the
// dashboard's saved grid read as a blank line in lite mode while the same row had a name against
// a real database: two data layers answering the same request with different information. The
// store already holds the rows the ids name, so the join is a lookup here, not a column on the
// save: nothing about the save changes, and an id the store no longer holds still answers null
// rather than pretending.
function saveOut(row) {
  const itemType = row.item_type || row.targetType || 'course';
  const id = String(row.targetId || '');
  const s = store();
  const course = itemType === 'course' ? s.courseById.get(id) || s.localisationById.get(id) || null : null;
  const internship = itemType === 'internship' ? s.internshipById.get(id) || null : null;
  const job = itemType === 'job' ? s.jobById.get(id) || null : null;
  const provider = itemType === 'provider' ? s.bySlug.get(id) || s.providers.find((p) => String(p.id) === id) || null : null;
  return {
    id: row.id,
    item_type: itemType,
    itemType,
    note: row.note || null,
    created_at: row.createdAt || row.created_at || null,
    course_external: itemType === 'course' ? id : null,
    internship_external: itemType === 'internship' ? id : null,
    job_external: itemType === 'job' ? id : null,
    provider_external: itemType === 'provider' ? id : null,
    course_title: course ? course.title : null,
    internship_title: internship ? internship.title : null,
    job_title: job ? job.title : null,
    job_company: job ? job.company : null,
    provider_name: provider ? provider.name : null,
    provider_slug: provider ? provider.slug : null,
    targetType: row.targetType || itemType,
    targetId: row.targetId || null,
  };
}

router.get('/saves', requireAuth, (req, res) => {
  const type = String(req.query.type || '').toLowerCase();
  let saves = listFor('saves', req.user.id);
  if (type && type !== 'all') saves = saves.filter((row) => (row.item_type || row.targetType) === type);
  const rows = saves.map(saveOut);
  res.json({ success: true, count: rows.length, saved: rows, saves: rows });
});

/* Saved items by type, with a count for each of the four types saved_items can hold. Same shape
   as backend/routes/social.api.routes.js answers in full mode, counted from the same rows
   GET /saves reads, so the Saved page draws its three headings from the store rather than from
   whatever the browser happened to have loaded. */
router.get('/saves/summary', requireAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const saves = listFor('saves', req.user.id);
  const types = ['course', 'internship', 'job', 'provider'].map((type) => {
    const rows = saves.filter((row) => (row.item_type || row.targetType) === type);
    const dates = rows.map((row) => row.createdAt || row.created_at).filter(Boolean).sort();
    return { type, count: rows.length, lastSavedAt: dates.length ? dates[dates.length - 1] : null };
  });
  const counts = {};
  for (const entry of types) counts[entry.type] = entry.count;
  res.json({ success: true, mode: 'lite', total: types.reduce((sum, entry) => sum + entry.count, 0), counts, types });
});

router.post('/saves', requireAuth, (req, res, next) => {
  const body = req.body || {};
  const itemType = String(body.itemType || body.item_type || body.type || body.targetType || 'course').toLowerCase();
  if (!['course', 'internship', 'job', 'provider'].includes(itemType)) {
    return next(new ApiError(400, 'itemType must be course, internship, job or provider.'));
  }
  let targetId;
  try {
    targetId = fieldText(body.id || body.itemId || body.targetId || body.externalId || '', 'id');
  } catch (err) {
    return next(err);
  }
  if (!targetExists(itemType, targetId)) return next(targetMissing(itemType));
  const existing = loadState().saves.find(
    (s) => s.userId === req.user.id && (s.item_type || s.targetType) === itemType && String(s.targetId) === targetId
  );
  if (existing) return res.json({ success: true, saved: saveOut(existing), alreadySaved: true });
  const row = {
    id: nextId(),
    userId: req.user.id,
    item_type: itemType,
    targetType: itemType,
    targetId,
    createdAt: new Date().toISOString(),
  };
  loadState().saves.push(row);
  saveState();
  res.status(201).json({ success: true, saved: saveOut(row) });
});

// By save id, the way full mode deletes.
router.delete('/saves/:id', requireAuth, (req, res, next) => {
  const key = String(req.params.id);
  const rows = loadState().saves;
  const idx = rows.findIndex((s) => s.userId === req.user.id && String(s.id) === key);
  if (idx < 0) return next(new ApiError(404, 'Saved item not found.'));
  rows.splice(idx, 1);
  saveState();
  res.json({ success: true, deleted: key });
});

router.delete('/saves/:targetType/:targetId', requireAuth, (req, res) => {
  loadState();
  const before = loadState().saves.length;
  loadState().saves = loadState().saves.filter(
    (s) => !(s.userId === req.user.id && s.targetType === req.params.targetType && s.targetId === req.params.targetId)
  );
  saveState();
  res.json({ success: true, removed: before !== loadState().saves.length });
});

/* People: the same route as the full stack's, over the lite state file. Same rules, and the same
 * three refusals: no administrator, never the viewer, no email address in the response. Every other
 * kind of account is a result - a student, an employer, a provider - each carrying its role, and a
 * provider also carrying the provider it holds a seat at. A suspended or removed account is not a
 * result. The role test is here in the query because this is the only server this demo runs on. */
router.get('/people', requireAuth, (req, res) => {
  const term = String(req.query.q || '').trim();
  if (term.length < 2) return res.json({ success: true, people: [] });
  const needle = term.toLowerCase();
  /* The Arabic name is matched on its folded form, the same folding the full stack applies in SQL
     (lib/arabic-names.js, and the generated column behind it). A build where the same box answers
     Arabic on one data layer and not on the other is a bug report with no answer, so both layers
     fold the term the same way. A term in one script cannot match a name in the other: an Arabic
     query answers Arabic names or nothing, never a Latin row standing in for a match. */
  const arabicNeedle = normaliseArabicName(term);
  const me = String(req.user.id);
  const providers = store().providers || [];
  const providerName = (slug) => {
    const key = String(slug || '').toLowerCase();
    if (!key) return '';
    const hit = providers.find((p) => String(p.slug || '').toLowerCase() === key);
    return hit ? hit.name : '';
  };
  const people = (loadState().users || [])
    .filter((u) => String(u.role || 'student').toLowerCase() !== 'admin')
    .filter((u) => String(u.status || 'active') === 'active')
    .filter((u) => String(u.id) !== me)
    .filter((u) => String(u.full_name || '').toLowerCase().indexOf(needle) !== -1
      || (arabicNeedle !== '' && normaliseArabicName(u.full_name_ar).indexOf(arabicNeedle) !== -1))
    .sort((a, b) => {
      const an = String(a.full_name || '').toLowerCase();
      const bn = String(b.full_name || '').toLowerCase();
      const rank = (n) => (n === needle ? 0 : n.indexOf(needle) === 0 ? 1 : 2);
      return rank(an) - rank(bn) || an.localeCompare(bn);
    })
    .slice(0, 10)
    .map((u) => ({
      /* The identifier the rest of the people routes key on: the uuid when the account has one, and
         the internal number only for a store written before uuids. This used to answer the internal
         number always, while GET /people/:id and POST /follows resolved `u.uuid || u.id` - so on a
         store with uuids the row handed back an id the follow route refused, and the one action a
         directory exists for answered 404. The full stack's /people answers the uuid; this is the
         same field, spelled the same way. */
      id: String(u.uuid || u.id),
      name: u.full_name,
      /* The name as the person writes it in Arabic, empty when nobody has filled it. Additive, the
         same field the full stack returns. */
      nameAr: u.full_name_ar || '',
      role: u.role || 'student',
      faculty: u.faculty || '',
      department: u.department || '',
      /* Only a provider seat has one; the field is absent on every other account. */
      provider: providerName(u.provider_slug),
      /* The photo the account set for itself, read from the account on every search: the same
         column the profile page and the workspace dock read, so there is no second copy to drift. */
      avatar: u.avatar_url || '',
    }));
  res.json({ success: true, people });
});

/* One person, opened from a search result: the lite twin of the full stack's GET /people/:id.
 * Same fields as /people plus, while the account has a published profile, the two the person filled
 * in about themselves (bio, country - the same two that profile prints to strangers); the same two
 * exclusions (no administrator, no suspended account), no email, and the profile they published
 * beside them rather than inside them. The id
 * search sends is the account's uuid; the number this store uses internally is accepted too,
 * because that is what a row written before uuids looks like. */
router.get('/people/:id', requireAuth, (req, res) => {
  const id = String(req.params.id || '').trim();
  const state = loadState();
  const found = (state.users || []).find((u) => String(u.uuid) === id || String(u.id) === id) || null;
  const person = found
    && String(found.role || 'student').toLowerCase() !== 'admin'
    && String(found.status || 'active') === 'active'
    ? found
    : null;
  /* One sentence for an administrator, a suspended account and an id that never existed. */
  if (!person) return refuse(res, 404, 'NOT_FOUND', 'No account in this directory has that id.');
  const providers = store().providers || [];
  const slug = String(person.provider_slug || '').toLowerCase();
  const provider = slug ? providers.find((p) => String(p.slug || '').toLowerCase() === slug) : null;
  const live = liveLinkFor(state, String(person.id));
  /* The same number the MySQL route counts, from this store's own rows: a lite follow keeps
     { userId, targetType, targetId } (POST /follows below), and a person is followed by whichever id
     the caller sent - the uuid the directory shows or the internal number a row written before uuids
     carries - so both are accepted here, the same way the lookup above accepts them. Distinct
     userIds, because the question is how many people follow this account, not how many rows exist. */
  const personIds = [String(person.uuid || ''), String(person.id || '')].filter(Boolean);
  const followers = new Set(
    (state.follows || [])
      .filter((f) => String(f.targetType || '') === 'person' && personIds.indexOf(String(f.targetId || '')) >= 0)
      .map((f) => String(f.userId || ''))
      .filter(Boolean)
  ).size;
  res.json({
    success: true,
    person: {
      id: String(person.uuid || person.id),
      name: person.full_name,
      role: person.role || 'student',
      faculty: person.faculty || '',
      department: person.department || '',
      provider: provider ? provider.name : '',
      avatar: person.avatar_url || '',
      /* The account's own words only while it is published: an account that never switched a
         profile on did not choose this audience for them. */
      bio: live ? (person.bio || '') : '',
      country: live ? (person.country || '') : '',
      /* The lite twin of the full route's COUNT(DISTINCT user_id); zero is an answer and the page
         keeps silence at zero. */
      followers: followers
    },
    published: live ? { id: live.id, payload: live.row.payload, publishedAt: live.row.publishedAt } : null,
    /* The same rows the public read answers below, so a signed-in reader and a signed-out one cannot
       be shown two different pictures of the same person's skills - and none at all until the person
       switched their profile on, because skills follow that switch (readForPerson, SQL build). */
    skills: live ? liteSkillList(person.id, { everyoneOnly: true }) : []
  });
});

/* The published profile behind one account, for a reader with no account: the lite twin of
   GET /people/:id/public in backend/routes/social.api.routes.js.
 *
 * Same gate as the MySQL route - a live link for the account, never a revoked one, never an
 * administrator - and the same body GET /profiles/:id answers, so a page cannot tell which layer
 * it reached. An account that never published and an id that is not an account answer the same 404
 * with the same sentence, because telling them apart is exactly what the switch takes back. */
router.get('/people/:id/public', (req, res) => {
  const id = String(req.params.id || '').trim();
  const state = loadState();
  const found = (state.users || []).find((u) => String(u.uuid) === id || String(u.id) === id) || null;
  const live = found
    && String(found.role || 'student').toLowerCase() !== 'admin'
    && String(found.status || 'active') === 'active'
    ? liveLinkFor(state, String(found.id))
    : null;
  if (!live) return refuse(res, 404, 'NOT_FOUND', 'This link does not open a profile.');
  res.json({
    success: true,
    published: { id: live.id, payload: live.row.payload, publishedAt: live.row.publishedAt },
    /* Read live through the visibility filter rather than copied into the snapshot: a skill is a
       record on the account that the audience switch can narrow, not part of what they sent. */
    skills: liteSkillList(found.id, { everyoneOnly: true })
  });
});

/* The short profile link: the lite twin of backend/routes/profiles.api.routes.js.
 *
 * `state.profiles` is keyed by the link id, not by the account: the id is 22 random characters and
 * is the only thing the URL carries. `payload` is the string the page built with the same codec the
 * fragment link uses (frontend/js/profile-share.js), and it is decoded here before it is stored, so
 * a row this server could not draw is never written. Revoking keeps the row with revokedAt set, so
 * a switched-off id can never be minted again for someone else.
 */
const SHARE = require('../../frontend/js/profile-share');

function newLinkId() {
  return crypto.randomBytes(16).toString('base64url').slice(0, 22);
}

function acceptedPayload(payload) {
  const text = typeof payload === 'string' ? payload.trim() : '';
  if (!text || text.length > SHARE.MAX_PAYLOAD) return null;
  const decoded = SHARE.decode(text);
  if (!decoded || !decoded.ok || !decoded.profile || !decoded.profile.name) return null;
  return text;
}

function liveLinkFor(state, userId) {
  const rows = state.profiles || {};
  const ids = Object.keys(rows);
  for (let i = 0; i < ids.length; i++) {
    const row = rows[ids[i]];
    if (row && !row.revokedAt && String(row.userId) === String(userId)) return { id: ids[i], row };
  }
  return null;
}

/* Publishing again rotates: the account keeps one live link and the old id stops resolving. */
/* The For you profile on the account, in the lite stack too.
 *
 * The full-mode route keeps it in student_profiles (062_for_you_profile.sql); this one keeps the
 * same six fields on the account row the state file holds, in the same shape, so `forYouOut` reads
 * both and the two layers cannot answer differently. Without this the local demo - which is what the
 * product is shown from - asks for a profile that no route answers, and the page falls back to its
 * browser copy: the feature would exist only on a full stack.
 *
 * The vocabulary is the shared normaliser's, not a second one here: an empty profile is refused the
 * same way, and the field names are the matcher's. */
router.get('/profile/for-you', requireAuth, (req, res) => {
  res.json({ success: true, profile: forYouOut((req.user && req.user.for_you) || null) });
});

router.put('/profile/for-you', requireAuth, (req, res, next) => {
  let profile;
  try {
    profile = normaliseForYou(req.body || {});
  } catch (err) {
    return next(err);
  }
  const savedAt = new Date();
  req.user.for_you = {
    for_you_target_role: profile.targetRole,
    for_you_skills_json: JSON.stringify(profile.skills),
    for_you_country: profile.country,
    for_you_city: profile.city,
    for_you_remote_ok: profile.remoteOk ? 1 : 0,
    for_you_updated_at: savedAt.toISOString(),
  };
  saveState();
  res.json({ success: true, profile: { v: 1, ...profile, updatedAt: savedAt.toISOString() } });
});

/* A rendered For you list with the profile that produced it, in the lite stack too.
 *
 * The full-mode route keeps these in for_you_renders (068); this keeps the same records on the
 * account row the state file holds, in the same shape, so `renderOut` reads both and the demo cannot
 * answer differently from a full stack. The cap is the one thing that differs: a state file is a
 * single JSON document, so the last fifty renders per account are kept and older ones fall off. */
const MAX_LITE_RENDERS = 50;

router.post('/profile/for-you/render', requireAuth, (req, res, next) => {
  let render;
  try {
    render = normaliseRender(req.body || {});
  } catch (err) {
    return next(err);
  }
  const record = {
    id: require('crypto').randomUUID().replace(/-/g, '').slice(0, 32),
    tab: render.tab,
    profile: render.profile,
    fingerprint: render.fingerprint,
    items: render.items,
    createdAt: new Date().toISOString(),
  };
  const list = Array.isArray(req.user.for_you_renders) ? req.user.for_you_renders : [];
  req.user.for_you_renders = [record].concat(list).slice(0, MAX_LITE_RENDERS);
  saveState();
  res.status(201).json({
    success: true,
    render: { id: record.id, tab: record.tab, fingerprint: record.fingerprint, itemCount: record.items.length, createdAt: record.createdAt },
  });
});

router.get('/profile/for-you/render/:id', requireAuth, (req, res, next) => {
  const list = Array.isArray(req.user.for_you_renders) ? req.user.for_you_renders : [];
  const row = list.find((r) => r && r.id === String(req.params.id || ''));
  if (!row) return next(new ApiError(404, 'No rendered list with that id.'));
  res.json({ success: true, render: renderOut({ id: row.id, tab: row.tab, profile_json: row.profile, profile_fingerprint: row.fingerprint, items_json: row.items, created_at: row.createdAt }) });
});

router.get('/profile/for-you/renders', requireAuth, (req, res) => {
  const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 5));
  const list = (Array.isArray(req.user.for_you_renders) ? req.user.for_you_renders : []).slice(0, limit);
  res.json({ success: true, renders: list.map((row) => renderOut({ id: row.id, tab: row.tab, profile_json: row.profile, profile_fingerprint: row.fingerprint, items_json: row.items, created_at: row.createdAt })) });
});

router.post('/profile/publish', requireAuth, (req, res) => {
  /* An administrator is never a student in the directory: refused at the door, so the list needs
     no join to the accounts to keep them out. */
  if (String(req.user.role || '').toLowerCase() === 'admin') {
    return refuse(res, 403, 'FORBIDDEN_ROLE', 'An administrator account is not a student in this directory, so it cannot publish a profile.');
  }
  const payload = acceptedPayload(req.body && req.body.payload);
  if (!payload) {
    return refuse(res, 400, 'VALIDATION_FAILED', 'A published profile needs a name, and has to be one the page can read back.');
  }
  const state = loadState();
  if (!state.profiles) state.profiles = {};
  const userId = String(req.user.id);
  /* A republish keeps the id the account is already handing out; only a link that was switched off
     and published again is a new one. Same rule as the MySQL route. */
  const previous = liveLinkFor(state, userId);
  const id = previous ? previous.id : newLinkId();
  state.profiles[id] = { userId, payload, publishedAt: new Date().toISOString(), revokedAt: null };
  saveState();
  res.status(201).json({ success: true, id, publishedAt: state.profiles[id].publishedAt });
});

router.get('/profile/publish', requireAuth, (req, res) => {
  const live = liveLinkFor(loadState(), String(req.user.id));
  res.json({ success: true, id: live ? live.id : null, publishedAt: live ? live.row.publishedAt : null });
});

router.delete('/profile/publish', requireAuth, (req, res) => {
  const state = loadState();
  const live = liveLinkFor(state, String(req.user.id));
  if (live) {
    state.profiles[live.id].revokedAt = new Date().toISOString();
    saveState();
  }
  res.json({ success: true, unpublished: !!live });
});

/* The directory: the profiles students chose to publish, and how many there are. The count reads
   the same rows the list reads, so the sentence and the list cannot disagree. */
function directoryRow(id, row) {
  const decoded = SHARE.decode(String(row.payload || ''));
  if (!decoded || !decoded.ok || !decoded.profile) return null;
  const profile = decoded.profile;
  const count = (key) => (Array.isArray(profile[key]) ? profile[key].length : 0);
  return {
    id,
    name: profile.name || '',
    department: profile.department || '',
    faculty: profile.faculty || '',
    country: profile.country || '',
    track: profile.track || '',
    steps: Number(profile.steps) || 0,
    done: Number(profile.done) || 0,
    achievements: count('achievements'),
    certificates: count('certificates'),
    courses: count('courses'),
    links: count('links'),
    photo: /^https:\/\//i.test(String(profile.photo || '')) ? profile.photo : (String(profile.photo || '').slice(0, 24) === 'data:image/' ? profile.photo : ''),
    publishedAt: row.publishedAt
  };
}

router.get('/profiles', (req, res) => {
  const rows = loadState().profiles || {};
  const live = Object.keys(rows).filter((id) => rows[id] && !rows[id].revokedAt);
  const profiles = live.map((id) => directoryRow(id, rows[id])).filter(Boolean);
  profiles.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
  res.json({ success: true, published: profiles.length, count: profiles.length, profiles });
});

/* No requireAuth on purpose: this is the link a company opens, and a company has no account.
   A revoked id and an id that never existed answer with the same 404 and the same sentence. */
router.get('/profiles/:id', (req, res) => {
  const id = String(req.params.id || '');
  const state = loadState();
  const row = /^[A-Za-z0-9_-]{22}$/.test(id) ? (state.profiles || {})[id] : null;
  if (!row || row.revokedAt) {
    return refuse(res, 404, 'NOT_FOUND', 'This link does not open a profile.');
  }
  /* The achievements a stranger is shown come from the account, not from a list typed into a
     payload, and they arrive stripped: a title, who issued it, the month, and whether anything
     backs it. Never the file, never the link - the person who receives this link has no account
     and no business holding the document or an identifier that opens it. */
  const achievements = (state.achievements || [])
    .filter((r) => !r.profile_kind && String(r.user_id) === String(row.userId))
    .map((r) => ({
      title: r.title,
      issuer: r.issuer || '',
      finished: r.finished || '',
      proven: r.evidence_type === 'file' || r.evidence_type === 'link',
      evidence: r.evidence_type === 'file' ? 'certificate on file' : (r.evidence_type === 'link' ? 'issuer address checked' : 'your word only'),
    }));
  res.json({ success: true, payload: row.payload, publishedAt: row.publishedAt, achievements });
});

router.get('/notifications', requireAuth, (req, res) => {
  const rows = loadState().notifications.filter((n) => n.userId === req.user.id);
  res.json({ success: true, count: rows.length, unread: rows.filter((n) => !n.readAt).length, notifications: rows });
});

router.post('/notifications/read-all', requireAuth, (req, res) => {
  loadState();
  let updated = 0;
  for (const n of loadState().notifications) {
    if (n.userId === req.user.id && !n.readAt) {
      n.readAt = new Date().toISOString();
      updated += 1;
    }
  }
  saveState();
  res.json({ success: true, updated });
});

/* One row, read - the same rule the MySQL route keeps: the bell marks the notification that was
   opened, and read-all stays the only control that clears everything. */
router.post('/notifications/:id/read', requireAuth, (req, res) => {
  const id = String(req.params.id || '');
  loadState();
  let updated = 0;
  for (const n of loadState().notifications) {
    if (n.userId === req.user.id && !n.readAt && String(n.id) === id) {
      n.readAt = new Date().toISOString();
      updated += 1;
    }
  }
  saveState();
  res.json({ success: true, updated });
});

/* An admin ping is a notification row like any other, stored against each recipient and read back
   by that recipient's bell through GET /notifications. It is deliberately not a message the admin
   page writes into the browser: that would only reach the same browser, look right in a frame and
   be gone on any other machine. */
router.post('/admin/notifications', adminOnly, adminScope('answer_support'), (req, res, next) => {
  const body = req.body || {};
  const title = String(body.title || '').trim();
  const text = String(body.body || '').trim();
  const recipient = String(body.recipient || 'all').trim();
  if (!title) return next(new ApiError(400, 'A title is required.'));
  if (title.length > 120) return next(new ApiError(400, 'Keep the title under 120 characters.'));
  if (!text) return next(new ApiError(400, 'A message is required.'));
  if (text.length > 500) return next(new ApiError(400, 'Keep the message under 500 characters.'));

  loadState();
  const users = loadState().users || [];
  const targets = recipient.toLowerCase() === 'all'
    ? users.filter((u) => u.role === 'student' && !u.deleted)
    : users.filter((u) => String(u.email || '').toLowerCase() === recipient.toLowerCase() && !u.deleted);
  if (!targets.length) {
    return next(new ApiError(404, recipient.toLowerCase() === 'all'
      ? 'There is no student account to notify yet.'
      : 'No account with the email ' + recipient + '.'));
  }
  const createdAt = new Date().toISOString();
  const stored = targets.map((u) => ({
    id: nextId(),
    userId: u.id,
    kind: 'admin_ping',
    title: title.slice(0, 120),
    body: text.slice(0, 500),
    link: '',
    readAt: null,
    createdAt,
    createdBy: req.user.id,
  }));
  loadState().notifications.unshift(...stored);
  saveState();
  res.status(201).json({
    success: true,
    stored: stored.length,
    ids: stored.map((s) => s.id),
    recipients: targets.map((u) => u.email),
    title: title.slice(0, 120),
    createdAt,
  });
});

router.get('/saved-searches', requireAuth, (req, res) => res.json({ success: true, count: 0, savedSearches: [] }));

// Same body and the same answer as the MySQL router: entityType, entityId,
// reason, details. The page used to post its own shape (itemType, courseId) and
// neither mode accepted it.
const REPORT_ENTITY_TYPES = ['course', 'provider', 'internship', 'job', 'message', 'user'];

router.post('/reports', requireAuth, (req, res, next) => {
  const body = req.body || {};
  const entityType = String(body.entityType || body.type || body.itemType || '').toLowerCase();
  let entityId;
  let reason;
  let details;
  try {
    entityId = fieldText(body.entityId || body.targetId || body.courseId || body.id || '', 'entityId', { max: MAX.targetId });
    reason = fieldText(body.reason === undefined || body.reason === null || body.reason === '' ? 'other' : body.reason, 'reason');
    details = fieldText(body.details !== undefined ? body.details : (body.message !== undefined ? body.message : ''), 'details', { required: false });
  } catch (err) {
    return next(err);
  }
  if (!REPORT_ENTITY_TYPES.includes(entityType)) {
    return next(new ApiError(400, `entityType must be one of ${REPORT_ENTITY_TYPES.join(', ')}`));
  }
  if (!entityId) return next(new ApiError(400, 'entityId is required.'));

  loadState();
  const report = {
    id: nextId(),
    userId: req.user.id,
    targetType: entityType,
    targetId: entityId.slice(0, 140),
    reason: reason.slice(0, 120),
    details: details || null,
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  const state = loadState();
  state.reports.push(report);
  /* The report opens its own thread here, in the same call. Support promises "your reported
     course issues", so the report is in that list the moment it is filed, with its status, and
     the admin's reply lands in a conversation that already exists rather than one created by
     the first reply. The student's own words are the first message in it. */
  const reportCourse = store().courseById.get(String(report.targetId)) || null;
  const reporterRow = state.users.find((u) => String(u.id) === String(req.user.id)) || {};
  const reportThread = {
    id: nextId(),
    subject: 'Report: ' + ((reportCourse && reportCourse.title) || report.targetId || 'a catalogue record'),
    category: 'student_admin',
    status: 'open',
    userId: req.user.id,
    userName: reporterRow.full_name || req.user.full_name,
    userEmail: reporterRow.email || req.user.email,
    reportId: String(report.id),
    courseExternal: String(report.targetId),
    pairKey: threadPairKey({ reportId: report.id }),
    createdAt: report.createdAt,
  };
  /* The admins hear about the report the way they hear about everything else: a notification row
     their own bell reads. Nobody is told about their own action, so the student gets nothing here. */
  const reportTitle = (reportCourse && reportCourse.title) || report.targetId;
  for (const admin of state.users.filter((u) => u.role === 'admin' && !u.deleted)) {
    state.notifications.unshift({
      id: nextId(),
      userId: admin.id,
      kind: 'report_filed',
      title: 'New report: ' + String(reportTitle).slice(0, 90),
      body: (reporterRow.full_name || req.user.full_name || 'A student') + ' reported ' + report.reason
        + (report.details ? ': ' + String(report.details).slice(0, 160) : ''),
      link: 'admin.html#reports',
      readAt: null,
      createdAt: report.createdAt,
      createdBy: req.user.id,
    });
  }
  state.threads.push(reportThread);
  state.messages.push({
    id: nextId(),
    threadId: reportThread.id,
    senderId: req.user.id,
    senderRole: 'student',
    senderName: reportThread.userName,
    body: report.reason + (report.details ? ': ' + report.details : ''),
    createdAt: report.createdAt,
    readAt: null,
  });
  saveState();
  res.status(201).json({
    success: true,
    mode: 'lite',
    report: { id: report.id, entityType, entityId: report.targetId, reason: report.reason, status: report.status },
    /* The queue item's id, the way full mode answers it (trust.api.routes.js returns the
       moderation_queue row's id): the console uses it to decide the report it just filed, and a
       null here read as "there is nothing to decide". */
    moderationItemId: 'mod-' + String(report.id),
  });
});

/* Threads and messages, in the shapes backend/routes/messages.api.routes.js answers, so the
   support panel is one panel in both modes: a student's message is a row the admin reads, on
   another machine and after a reload, and a reply comes back to the student. Everything lives
   in the state file, so a restart keeps the conversation. */
const THREAD_CATEGORIES = new Set(['student_employer', 'student_admin', 'employer_admin', 'provider_admin', 'support', 'student_peer']);

function threadMessages(threadId) {
  return loadState().messages.filter((m) => String(m.threadId) === String(threadId));
}

/* A reaction is a row of its own, not a property of the message: several people react to the same
   message, and one person has at most one reaction on it (the unique key on message_reactions).
   `mine` is decided here, on the server, because the panel does not know the reader's account id -
   and a chip that cannot say whether it is yours is a chip that cannot be un-pressed. */
function messageReactions(messageId, viewerId) {
  return (loadState().reactions || [])
    .filter((r) => String(r.messageId) === String(messageId))
    .map((r) => ({
      reactor_id: r.reactorId === undefined ? null : r.reactorId,
      reactor_name: r.reactorName || null,
      emoji: r.emoji,
      mine: viewerId !== undefined && viewerId !== null && String(r.reactorId) === String(viewerId),
    }));
}

/* The state file keeps the rows the way they were first written (threadId, text, createdAt).
   The API answers the field names the MySQL router answers, because the panel reads one shape. */
function threadMessageRow(m, viewerId) {
  const reply = m.replyToId
    ? loadState().messages.find((x) => String(x.id) === String(m.replyToId))
    : null;
  return {
    id: m.id,
    thread_id: m.threadId,
    sender_id: m.senderId,
    sender_role: m.senderRole || 'student',
    sender_name: m.senderName || null,
    body: m.body != null ? m.body : m.text,
    created_at: m.createdAt,
    read_at: m.readAt || null,
    /* the message this one answers, with the words that were quoted, so the panel can draw the
       quote without a second read of the thread */
    reply_to_id: m.replyToId || null,
    reply_to: reply ? { id: reply.id, sender_name: reply.senderName || null, body: reply.body != null ? reply.body : reply.text } : null,
    reactions: messageReactions(m.id, viewerId),
  };
}

/* What makes two conversations the same conversation, decided in one place. message_threads
   .pair_key carries a unique index (033_thread_pair.sql, 034_platform_thread_key.sql), so this
   function is the definition the database enforces:
     report:<report_id>  one report is one conversation, open from the moment it is filed;
     <low>:<high>        one conversation per pair of accounts, whichever of them starts it;
     platform:<user_id>  a conversation with the platform itself, when there is no second account.
   Callers ask this function instead of building a key of their own, so a new kind of thread is a
   new case here and not a fourth branch beside the other three. */
function threadPairKey({ userId, participantId, reportId } = {}) {
  if (reportId !== undefined && reportId !== null && String(reportId) !== '') return 'report:' + String(reportId);
  if (participantId !== undefined && participantId !== null && String(participantId) !== '') {
    const low = Math.min(Number(userId), Number(participantId));
    const high = Math.max(Number(userId), Number(participantId));
    return low + ':' + high;
  }
  return userId === undefined || userId === null ? null : 'platform:' + userId;
}

function threadRow(t) {
  const messages = threadMessages(t.id);
  const last = messages.length ? messages[messages.length - 1].createdAt : t.createdAt;
  return {
    id: t.id,
    subject: t.subject,
    category: t.category || 'support',
    routed_to: 'admin',
    /* A report thread answers with the report's own status: the admin decides the report, and the
       student reads that decision on the thread, so the two cannot drift apart.
     *
     * The chain that used to sit here - report, then the thread's own status, then the word 'open' -
     * is gone. It meant that a thread whose report row could not be found, or whose own status was
     * missing, answered 'open': the page then told a student their resolved report was open again,
     * which is the fault this row exists to prevent. A thread with no readable status answers
     * 'unknown', and the pill says so. */
    status: t.reportId
      ? (((loadState().reports || []).find((r) => String(r.id) === String(t.reportId)) || {}).status || 'unknown')
      : (t.status || 'unknown'),
    participant_a: t.userId,
    participant_b: t.participantId || null,
    participant_a_name: t.userName || null,
    participant_b_name: t.participantName || null,
    participant_a_email: t.userEmail || null,
    participant_b_email: t.participantEmail || null,
    message_count: messages.length,
    last_message_at: last,
    created_at: t.createdAt,
    report_id: t.reportId || null,
    course_external: t.courseExternal || null,
  };
}

/* A conversation belongs to the two people in it, and to an administrator, which is who every
   category is routed to. Nothing else can read or write it. */
function canSeeThread(user, t) {
  /* A participant always sees their own conversation. An administrator sees the rest, except a
     conversation between two students: that one is not the platform's business, and the same rule
     is a predicate in the SQL list (backend/routes/messages.api.routes.js). A thread carrying a
     report comes back, because a report is what makes it the platform's business. */
  if (t.userId === user.id || (t.participantId && t.participantId === user.id)) return true;
  if (user.role !== 'admin') return false;
  if (String(t.category || '') === 'student_peer' && !t.reportId) return false;
  return true;
}

router.get('/threads', requireAuth, (req, res) => {
  const rows = loadState().threads
    .filter((t) => canSeeThread(req.user, t))
    .map(threadRow)
    .sort((a, b) => String(b.last_message_at || b.created_at).localeCompare(String(a.last_message_at || a.created_at)));
  res.json({ success: true, count: rows.length, threads: rows });
});

router.post('/threads', requireAuth, (req, res, next) => {
  const body = req.body || {};
  let text;
  try {
    const rawText = body.message !== undefined ? body.message : (body.text !== undefined ? body.text : '');
    text = rawText === '' ? '' : fieldText(rawText, 'message');
  } catch (err) {
    return next(err);
  }
  const category = THREAD_CATEGORIES.has(body.category) ? body.category : 'support';
  const state = loadState();
  let participant = null;
  if (body.participantEmail) {
    participant = state.users.find((u) => String(u.email || '').toLowerCase() === String(body.participantEmail).toLowerCase()) || null;
    if (!participant) return next(new ApiError(404, 'That participant has no account.'));
  } else if (body.participantId) {
    /* the full stack takes participantId, and people search returns an id rather than an email -
       so this stack has to take one too, or the one action a person search offers cannot be
       completed on the only server the demo runs on. The id search sends is the account's uuid;
       the number is what this store uses internally, so both are accepted here. */
    participant = state.users.find((u) => String(u.uuid) === String(body.participantId) || String(u.id) === String(body.participantId)) || null;
    if (!participant) return next(new ApiError(404, 'That participant has no account.'));
  }
  /* One conversation per pair of accounts, the same rule the SQL layer applies with a unique key
     on message_threads.pair_key (033_thread_pair.sql). Two people starting a conversation with
     each other at the same instant used to get two conversations; the second press now lands in
     the one that exists. This layer is a single process, so the lookup cannot race with itself -
     the key is what makes the rule hold on the database stack. */
  /* A support thread has no second account - the other side is the platform - so its key names the
     person and the platform. Without it, a student pressing Send twice got two conversations with
     Platform Admin: the same defect the account-to-account key fixes, on the surface a person
     actually opens. */
  /* No participant means the other side is the platform, whatever the category says: the student's
     support form sends 'student_admin', not 'support', so keying on the category name would have
     missed the one surface a person presses Send on twice. */
  const pairKey = threadPairKey({
    userId: req.user.id,
    participantId: participant ? participant.id : null,
    reportId: body.reportId,
  });
  if (pairKey) {
    const existing = state.threads.find((t) => t.pairKey === pairKey);
    if (existing) {
      if (text) {
        state.messages.push({
          id: nextId(), threadId: existing.id, senderId: req.user.id, senderRole: req.user.role,
          senderName: req.user.full_name, body: text.slice(0, 8000), createdAt: new Date().toISOString(), readAt: null,
        });
      }
      existing.status = 'open';
      saveState();
      return res.status(200).json({ success: true, reused: true, thread: threadRow(existing) });
    }
  }
  const thread = {
    id: nextId(),
    subject: fieldText(body.subject === undefined || body.subject === null || body.subject === '' ? 'New conversation' : body.subject, 'subject'),
    category,
    status: 'open',
    userId: req.user.id,
    userName: req.user.full_name,
    userEmail: req.user.email,
    participantId: participant ? participant.id : null,
    participantName: participant ? participant.full_name : null,
    participantEmail: participant ? participant.email : null,
    pairKey: pairKey || null,
    /* A thread opened about a report carries the report and the record it is about, so the
       Support Chat can say what the conversation is and the queue can find it again. */
    reportId: body.reportId ? String(body.reportId) : null,
    courseExternal: body.courseExternal ? String(body.courseExternal) : null,
    createdAt: new Date().toISOString(),
  };
  state.threads.push(thread);
  if (text) {
    state.messages.push({
      id: nextId(),
      threadId: thread.id,
      senderId: req.user.id,
      senderRole: req.user.role,
      senderName: req.user.full_name,
      body: text.slice(0, 8000),
      createdAt: new Date().toISOString(),
      readAt: null,
    });
  }
  saveState();
  res.status(201).json({ success: true, thread: threadRow(thread) });
});

router.get('/threads/:id', requireAuth, (req, res, next) => {
  const thread = loadState().threads.find((t) => String(t.id) === String(req.params.id));
  if (!thread) return next(new ApiError(404, 'Thread not found.'));
  if (!canSeeThread(req.user, thread)) return next(new ApiError(403, 'Not your conversation.', { code: 'FORBIDDEN_OTHER_ACCOUNT' }));
  res.json({
    success: true,
    thread: threadRow(thread),
    messages: threadMessages(thread.id).map((m) => threadMessageRow(m, req.user.id)),
  });
});

router.get('/threads/:id/messages', requireAuth, (req, res, next) => {
  const thread = loadState().threads.find((t) => String(t.id) === String(req.params.id));
  /* A thread that does not exist is a 404, like GET /threads/:id: answering 200 with an empty
     list made "this thread has no messages" and "there is no such thread" the same answer. */
  if (!thread) return next(new ApiError(404, 'Thread not found.'));
  if (!canSeeThread(req.user, thread)) return next(new ApiError(403, 'Not your conversation.', { code: 'FORBIDDEN_OTHER_ACCOUNT' }));
  const rows = threadMessages(req.params.id).map((m) => threadMessageRow(m, req.user.id));
  res.json({ success: true, count: rows.length, messages: rows });
});

/* A report gets a thread in the store the Support Chat already reads, and the administrator's
   reply goes into it. One conversation per report: the thread is found by report_id and created
   the first time somebody answers, so a decision with words and a decision without them land in
   the same place instead of two. */
router.post('/reports/:id/reply', adminOnly, adminScope('moderate_reports'), (req, res, next) => {
  const body = req.body || {};
  const text = String(body.message === undefined || body.message === null ? '' : body.message).trim().slice(0, 8000);
  if (!text) return next(new ApiError(400, 'A reply needs a message.'));
  const state = loadState();
  const report = state.reports.find((r) => String(r.id) === String(req.params.id));
  if (!report) return next(new ApiError(404, 'Report not found.'));
  /* The lite row names the reporter as userId; the full-mode row names it reporter_id. */
  const reporterId = report.reporterId !== undefined && report.reporterId !== null ? report.reporterId : report.userId;
  const reporter = state.users.find((u) => String(u.id) === String(reporterId)) || null;
  if (!reporter) return next(new ApiError(409, 'The account that filed this report is no longer here, so there is nobody to reply to.'));
  const reportId = String(report.id);
  const courseExternal = String(report.entityId || '');
  let thread = state.threads.find((t) => String(t.reportId || '') === reportId);
  let created = false;
  if (!thread) {
    thread = {
      id: nextId(),
      subject: 'Report: ' + (body.subject || report.entityTitle
        || ((store().courseById.get(courseExternal) || {}).title)
        || courseExternal || 'a catalogue record'),
      category: 'student_admin',
      status: 'open',
      userId: reporter.id,
      userName: reporter.full_name,
      userEmail: reporter.email,
      participantId: req.user.id,
      participantName: req.user.full_name,
      participantEmail: req.user.email,
      reportId,
      courseExternal,
      pairKey: threadPairKey({ reportId }),
      createdAt: new Date().toISOString(),
    };
    state.threads.push(thread);
    created = true;
  }
  /* The thread now opens with the report, so the first admin reply joins the conversation
     instead of naming the admin as the person on the other side of it. */
  if (!thread.participantId) {
    thread.participantId = req.user.id;
    thread.participantName = req.user.full_name;
    thread.participantEmail = req.user.email;
  }
  const message = {
    id: nextId(),
    threadId: thread.id,
    senderId: req.user.id,
    senderRole: req.user.role,
    senderName: req.user.full_name,
    body: text,
    createdAt: new Date().toISOString(),
    readAt: null,
  };
  state.messages.push(message);
  thread.lastMessageAt = message.createdAt;
  /* The student's bell stops saying they are caught up: the reply is one row, pointing at the
     Support panel that now holds it. Reading the bell clears it, like every other row.
     A reply sent as part of a decision does not ring twice: the decision already wrote its own row
     carrying the same words, and two rows saying one thing is how a bell stops being read. */
  if (body.notify !== false) state.notifications.unshift({
    id: nextId(),
    userId: reporter.id,
    kind: 'report_reply',
    title: 'Reply on your report',
    body: String(text).slice(0, 180),
    link: 'student.html#support',
    readAt: null,
    createdAt: message.createdAt,
    createdBy: req.user.id,
  });
  saveState();
  res.status(created ? 201 : 200).json({ success: true, thread: threadRow(thread), message: threadMessageRow(message), created });
});

router.post('/messages', requireAuth, (req, res, next) => {
  const body = req.body || {};
  let threadId;
  let text;
  try {
    threadId = fieldText(body.threadId !== undefined ? body.threadId : (body.thread_id !== undefined ? body.thread_id : ''), 'threadId', { max: 100 });
    text = fieldText(body.text !== undefined ? body.text : (body.body !== undefined ? body.body : (body.message !== undefined ? body.message : '')), 'message');
  } catch (err) {
    return next(err);
  }
  const thread = loadState().threads.find((t) => String(t.id) === threadId);
  if (!thread) return next(new ApiError(404, 'Thread not found.'));
  if (!canSeeThread(req.user, thread)) return next(new ApiError(403, 'Not your conversation.', { code: 'FORBIDDEN_OTHER_ACCOUNT' }));
  /* A reply quotes one message OF THIS CONVERSATION. A pointer into another thread would draw a
     quote the reader of this thread cannot open, so it is refused here rather than stored and
     explained later. */
  const replyToId = body.replyToId === undefined || body.replyToId === null || String(body.replyToId) === ''
    ? null
    : String(body.replyToId);
  if (replyToId && !loadState().messages.some((m) => String(m.id) === replyToId && String(m.threadId) === threadId)) {
    return next(new ApiError(400, 'That message is not in this conversation.'));
  }
  const message = {
    id: nextId(),
    threadId,
    senderId: req.user.id,
    senderRole: req.user.role,
    senderName: req.user.full_name,
    body: text.slice(0, 8000),
    replyToId,
    createdAt: new Date().toISOString(),
    readAt: null,
  };
  loadState().messages.push(message);
  saveState();
  res.status(201).json({ success: true, message: threadMessageRow(message, req.user.id) });
});

/* One reaction per person per message. Sending an emoji sets it, sending the same emoji again is
   the panel's business (it sends an empty emoji to clear), and an empty emoji deletes the row.
   This is the lite twin of message_reactions and its unique key (message_id, reactor_id). */
router.post('/messages/:id/reactions', requireAuth, (req, res, next) => {
  const body = req.body || {};
  const message = loadState().messages.find((m) => String(m.id) === String(req.params.id));
  if (!message) return next(new ApiError(404, 'Message not found.'));
  const thread = loadState().threads.find((t) => String(t.id) === String(message.threadId));
  if (!thread || !canSeeThread(req.user, thread)) return next(new ApiError(403, 'Not your conversation.', { code: 'FORBIDDEN_OTHER_ACCOUNT' }));
  const emoji = body.emoji === undefined || body.emoji === null ? '' : String(body.emoji).trim().slice(0, 24);
  const s = loadState();
  if (!Array.isArray(s.reactions)) s.reactions = [];
  const at = s.reactions.findIndex((r) => String(r.messageId) === String(message.id) && String(r.reactorId) === String(req.user.id));
  if (!emoji) {
    if (at >= 0) s.reactions.splice(at, 1);
  } else if (at >= 0) {
    s.reactions[at].emoji = emoji;
    s.reactions[at].reactedAt = new Date().toISOString();
  } else {
    s.reactions.push({
      id: nextId(),
      messageId: message.id,
      reactorId: req.user.id,
      reactorName: req.user.full_name,
      emoji,
      reactedAt: new Date().toISOString(),
    });
  }
  saveState();
  res.json({ success: true, message: threadMessageRow(message, req.user.id) });
});

router.post('/threads/:id/read', requireAuth, (req, res, next) => {
  const thread = loadState().threads.find((t) => String(t.id) === String(req.params.id));
  if (!thread) return next(new ApiError(404, 'Thread not found.'));
  if (!canSeeThread(req.user, thread)) return next(new ApiError(403, 'Not your conversation.', { code: 'FORBIDDEN_OTHER_ACCOUNT' }));
  const now = new Date().toISOString();
  let markedRead = 0;
  threadMessages(thread.id).forEach((m) => {
    if (!m.readAt && m.senderId !== req.user.id) { m.readAt = now; markedRead += 1; }
  });
  saveState();
  res.json({ success: true, markedRead });
});

// ---------------------------------------------------------------- admin
router.get('/admin/stats', adminOnly, adminScope('view_numbers'), (req, res) => {
  const s = store();
  /* A removed account is not an account any more: the users list already leaves it out, so the
     totals here have to leave it out too or the two panels quote different numbers for the same
     thing. */
  const users = loadState().users.filter((u) => String(u.status || 'active') !== 'deleted');
  const byRole = users.reduce((acc, u) => {
    acc[u.role] = (acc[u.role] || 0) + 1;
    return acc;
  }, {});
  const topTracks = [...s.courses.reduce((acc, c) => acc.set(c.track || 'Other', (acc.get(c.track || 'Other') || 0) + 1), new Map())]
    .map(([track, count]) => ({ track, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
  const reports = loadState().reports;
  /* One row of counts per calendar day (server date), written the first time the stats are read
     that day. Nothing before the first row is reconstructed, so the series begins the day it was
     first recorded. */
  const st = loadState();
  if (!Array.isArray(st.countSnapshots)) st.countSnapshots = [];
  const today = new Date().toISOString().slice(0, 10);
  if (!st.countSnapshots.some((r) => r.day === today)) {
    st.countSnapshots.push({ day: today, courses: s.counts.catalogueCourses != null ? s.counts.catalogueCourses : s.counts.courses, providers: s.counts.providers, internships: s.counts.internships, jobs: s.counts.jobs });
    saveState();
  }
  res.json({
    success: true,
    mode: 'lite',
    at: new Date().toISOString(),
    countHistory: st.countSnapshots.slice(-90),
    counts: {
      providers: s.counts.providers,
      courses: s.counts.catalogueCourses != null ? s.counts.catalogueCourses : s.counts.courses,
      internships: s.counts.internships,
      jobs: s.counts.jobs,
      localizations: s.counts.localizations,
    },
    users: { total: users.length, admins: byRole.admin || 0, students: byRole.student || 0, employers: byRole.employer || 0, others: users.length - (byRole.admin || 0) - (byRole.student || 0) - (byRole.employer || 0) },
    usersByRole: Object.entries(byRole).map(([role, count]) => ({ role, count })),
    admins: byRole.admin || 0,
    students: byRole.student || 0,
    employers: byRole.employer || 0,
    openReports: reports.filter((r) => r.status === 'open').length,
    moderationPending: 0,
    pendingApprovals: 0,
    topTracks,
    mongo: { connected: false, mode: 'lite', collections: { course_details: s.counts.catalogueCourses != null ? s.counts.catalogueCourses : s.counts.courses, course_localizations: s.counts.localizations } },
  });
});

router.get('/admin/users', adminOnly, adminScope('manage_users'), (req, res) => {
  const q = req.query;
  // a removed account is not a row in the table any more; ?status=deleted asks for it by name
  let rows = loadState().users.filter((u) => (q.status === 'deleted' ? u.status === 'deleted' : u.status !== 'deleted'));
  if (q.q) rows = rows.filter((u) => arabicMatches(u.email, q.q) || arabicMatches(u.full_name, q.q));
  if (q.role && q.role !== 'all') rows = rows.filter((u) => u.role === q.role);
  if (q.status && q.status !== 'all' && q.status !== 'deleted') rows = rows.filter((u) => String(u.status || 'active') === q.status);
  rows = rows.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const { page, limit, items } = slice(rows, req);
  res.json(paged(items.map((u) => publicUser(u)), rows.length, page, limit, 'users'));
});

/* A removed account is a tombstone. The row stays so the reports and applications it owns keep
   pointing at a real account, and nothing writes to it again. Without this the status control
   brought a deleted administrator back: "activate" set status back to active, the tombstone's
   password still worked, and the account walked into the console with the scopes it had before. */
function refuseIfDeleted(user) {
  if (String(user.status || '') === 'deleted') {
    throw new ApiError(409, 'That account has been removed. Reload the list.');
  }
}

/* Who heads whom among administrators, and what a delete or a suspension must not do to that
   shape. The same file the SQL layer uses, so both modes refuse the same things in the same
   words. */
const hierarchy = require('../lib/admin-hierarchy');

/* The team, and what each account may do: the two facts every hierarchy guard needs. Lite holds
   the scopes on the row, so this is one pass over the state and no query at all. */
function adminTeam() {
  const rows = loadState().users;
  const scopesByUser = new Map();
  for (const row of rows) scopesByUser.set(Number(row.id), Array.isArray(row.scopes) ? row.scopes : []);
  return { rows, scopesByUser };
}

router.patch('/admin/users/:id/role', adminOnly, adminScope('manage_users'), (req, res, next) => {
  const body = req.body || {};
  const user = loadState().users.find((u) => String(u.id) === String(req.params.id) || u.uuid === req.params.id);
  if (!user) return next(new ApiError(404, 'User not found.'));
  refuseIfDeleted(user);
  const role = String(body.role || '');
  /* The three roles the schema, the API router and every requireRole() know. This list also
     accepted 'moderator', which no route and no console section reads: setting it took a working
     employer account out of every employer surface with no way back through the console. */
  if (!['student', 'employer', 'admin'].includes(role)) throw new ApiError(400, 'role must be student, employer or admin.');
  /* Taking the administrator role away from a head leaves its sub-admins answering to an account
     that is no longer an administrator: the same orphan the delete rule refuses, reached through
     a different control. */
  if (user.role === 'admin' && role !== 'admin') {
    const { rows } = adminTeam();
    const refused = hierarchy.demoteRefusal({ target: user, rows });
    if (refused) return next(new ApiError(refused.status, refused.message));
  }
  if (role === 'admin' && user.role !== 'admin') {
    if (!hierarchy.isRootAdmin(loadState().users, req.user.id)) {
      return next(new ApiError(403, 'Only the primary administrator can make another account an administrator. Your seat answers to someone else, so ask them to make the change.'));
    }
    user.admin_head_id = req.user.id;
  }
  user.role = role;
  saveState();
  res.json({ success: true, user: publicUser(user) });
});

/* Kill the account's live sessions. A suspension that leaves a working token behind is not a
   suspension: the holder keeps the console until the token expires. */
function revokeSessions(userId) {
  const st = loadState();
  const before = st.sessions.length;
  st.sessions = st.sessions.filter((s) => s.userId !== userId);
  return before - st.sessions.length;
}

router.patch('/admin/users/:id/status', adminOnly, adminScope('manage_users'), (req, res, next) => {
  const body = req.body || {};
  const user = loadState().users.find((u) => String(u.id) === String(req.params.id) || u.uuid === req.params.id);
  if (!user) return next(new ApiError(404, 'User not found.'));
  refuseIfDeleted(user);
  const status = String(body.status || '');
  if (!['active', 'suspended'].includes(status)) {
    return next(new ApiError(400, 'status must be active or suspended.'));
  }
  if (user.id === req.user.id) {
    return next(new ApiError(400, 'That is the account you are signed in with. Another administrator has to change it.'));
  }
  /* The same guards the delete route applies, for the same reason: a suspended head is the same
     loss as a deleted one for everybody who answers to it. */
  if (status !== 'active') {
    const { rows, scopesByUser } = adminTeam();
    const refused = hierarchy.suspendRefusal({ target: user, actorId: req.user.id, rows, scopesByUser });
    if (refused) return next(new ApiError(refused.status, refused.message));
  }
  user.status = status;
  const sessionsRevoked = status === 'active' ? 0 : revokeSessions(user.id);
  saveState();
  res.json({ success: true, user: publicUser(user), sessionsRevoked, mode: 'lite' });
});

/* The admin team, and who answers to whom. The same answer the SQL layer gives, from the same
   rows, so the console draws one team whichever mode is serving it. */
router.get('/admin/team', adminOnly, adminScope('manage_users'), (req, res) => {
  const rows = loadState().users.filter((u) => u.role === 'admin' && String(u.status || 'active') !== 'deleted');
  const byId = new Map(rows.map((r) => [Number(r.id), r]));
  const subsByHead = new Map();
  for (const r of rows) {
    const head = hierarchy.headIdOf(r);
    if (!head) continue;
    if (!subsByHead.has(head)) subsByHead.set(head, []);
    subsByHead.get(head).push(r);
  }
  const team = rows.map((r) => {
    /* A head that points at the account itself is not a head: it is a row that would otherwise
       read "reports to <its own name>". Treated as a root here, so no screen can print that. */
    const selfHeaded = hierarchy.headIdOf(r) === Number(r.id);
    const head = selfHeaded ? null : (byId.get(hierarchy.headIdOf(r) || 0) || null);
    const subs = subsByHead.get(Number(r.id)) || [];
    return {
      id: r.uuid || r.id,
      name: r.full_name,
      email: r.email,
      /* accounts.status is NOT NULL DEFAULT 'active', so a row that arrives without one is a
         fault and not an active account. */
      status: r.status,
      headId: head ? (head.uuid || head.id) : null,
      headName: head ? head.full_name : null,
      subAdmins: subs.map((s) => ({ id: s.uuid || s.id, name: s.full_name, email: s.email })),
      siblingNames: head ? (subsByHead.get(Number(head.id)) || []).filter((s) => Number(s.id) !== Number(r.id)).map((s) => s.full_name) : [],
    };
  });
  /* The one account that heads the team, so a row only calls itself the head when the server
     says it is. Two rows reading "Heads the admin team" is what sent a walker hunting a data
     fault that the label had invented. */
  const rootIds = rows.filter((r) => hierarchy.headIdOf(r) === null || hierarchy.headIdOf(r) === Number(r.id)).map((r) => Number(r.id));
  const headRow = rootIds.length === 1
    ? rows.find((r) => Number(r.id) === rootIds[0])
    : rows.find((r) => rootIds.includes(Number(r.id)) && (subsByHead.get(Number(r.id)) || []).length);
  res.json({ success: true, count: team.length, headId: headRow ? (headRow.uuid || headRow.id) : null, team });
});

/* Removing an account is permanent: the row goes, and so does what belonged to it.

   This was a soft delete - the row stayed behind as a 'deleted' tombstone and the account could no
   longer sign in - and the console fired it on the FIRST CLICK of the kebab menu with no
   confirmation at all. The guards below are the same three the SQL layer applies, from the same
   file: you cannot delete the account you are signed in with; an administrator that still heads
   sub-admins cannot be deleted until they are removed or one is promoted head over the rest; and
   no delete may leave the platform with no active administrator holding manage_users, which is
   the invariant the whole rule exists for.

   What it takes with it: the account row, its sessions, saves, follows, applications,
   notifications and roadmaps. What it leaves: a report it filed keeps its record and stops naming
   an account that no longer exists, exactly as the schema's ON DELETE SET NULL does in full mode,
   and an application another student filed to this employer's posting stays - it records
   something that happened to that student, not a child row of the posting. */
router.delete('/admin/users/:id', adminOnly, adminScope('manage_users'), (req, res, next) => {
  const s = loadState();
  const user = s.users.find((u) => String(u.id) === String(req.params.id) || u.uuid === req.params.id);
  if (!user) return next(new ApiError(404, 'User not found.'));
  refuseIfDeleted(user);
  const { rows, scopesByUser } = adminTeam();
  const refused = hierarchy.deleteRefusal({ target: user, actorId: req.user.id, rows, scopesByUser });
  if (refused) return next(new ApiError(refused.status, refused.message));

  const id = user.id;
  const gone = { saves: 0, follows: 0, applications: 0, notifications: 0, roadmaps: 0, postings: 0 };
  const keep = (arr, pred) => { const out = arr.filter(pred); const n = arr.length - out.length; return [out, n]; };

  const sessionsRevoked = revokeSessions(id);
  [s.saves, gone.saves] = keep(s.saves || [], (r) => String(r.userId) !== String(id));
  [s.follows, gone.follows] = keep(s.follows || [], (r) => String(r.userId) !== String(id));
  [s.applications, gone.applications] = keep(s.applications || [], (r) => String(r.user_id === undefined ? r.userId : r.user_id) !== String(id));
  [s.notifications, gone.notifications] = keep(s.notifications || [], (r) => String(r.userId) !== String(id));
  /* The employer's own postings go with it, the way employer_postings.employer_user_id is deleted
     explicitly in the SQL layer: no foreign key covers that column in either mode. */
  [s.postings, gone.postings] = keep(s.postings || [], (r) => String(r.employer_user_id || r.employerUserId) !== String(id));
  /* A roadmap is keyed '<account id>::<track>'. */
  for (const key of Object.keys(s.roadmaps || {})) {
    if (key.startsWith(`${id}::`)) { delete s.roadmaps[key]; gone.roadmaps += 1; }
  }
  /* Reports, threads and messages stay, with no author named - the same SET NULL the schema does
     in full mode. A thread a person opened is still a record of the conversation; it just stops
     naming an account that no longer exists. */
  for (const report of s.reports || []) {
    if (String(report.userId) === String(id)) report.userId = null;
  }
  for (const thread of s.threads || []) {
    if (String(thread.userId) === String(id)) { thread.userId = null; thread.userName = null; thread.userEmail = null; }
    if (String(thread.participantId) === String(id)) { thread.participantId = null; thread.participantName = null; thread.participantEmail = null; }
  }
  for (const message of s.messages || []) {
    if (String(message.senderId) === String(id)) message.senderId = null;
  }
  /* A reaction outlives the account that gave it the same way the message does: the row stays and
     stops naming an account, which is what ON DELETE SET NULL does to reactor_id in full mode. */
  for (const reaction of s.reactions || []) {
    if (String(reaction.reactorId) === String(id)) { reaction.reactorId = null; reaction.reactorName = null; }
  }

  const at = (s.users || []).findIndex((u) => String(u.id) === String(id));
  if (at >= 0) s.users.splice(at, 1);
  saveState();
  res.json({
    success: true,
    deleted: user.uuid || user.id,
    email: user.email,
    role: user.role,
    mode: 'purged',
    sessionsRevoked,
    removed: { accounts: 1, ...gone },
  });
});

/* The second way out of the delete rule: promote a sub-admin to head.

   The promoted account stops answering to anybody and takes over the sub-admins of the
   administrator it answered to, which is what "make one of them the head over the rest" means.
   After it, the old head heads nobody and can be deleted. Nobody is left without a head. */
router.post('/admin/users/:id/head', adminOnly, adminScope('manage_users'), (req, res, next) => {
  const s = loadState();
  const user = s.users.find((u) => String(u.id) === String(req.params.id) || u.uuid === req.params.id);
  if (!user) return next(new ApiError(404, 'User not found.'));
  const refused = hierarchy.promoteRefusal({ target: user, actorId: req.user.id, rows: loadState().users });
  if (refused) return next(new ApiError(refused.status, refused.message));
  const fromHead = hierarchy.headIdOf(user);
  user.scopes = [...ADMIN_SCOPES];
  user.admin_head_id = null;
  let moved = 0;
  for (const row of s.users) {
    if (row.role === 'admin' && Number(row.admin_head_id) === Number(fromHead) && Number(row.id) !== Number(user.id)) {
      row.admin_head_id = user.id;
      moved += 1;
    }
  }
  /* The administrator this one answered to stops being a head here too: its admin_head_id was
     null, and null is what a root is, so a promotion that left it alone ended with two roots and
     two rows reading "Heads the admin team". Exactly one root survives a promotion. */
  if (fromHead && Number(fromHead) !== Number(user.id)) {
    const oldHead = s.users.find((u) => Number(u.id) === Number(fromHead));
    if (oldHead && (oldHead.admin_head_id === null || oldHead.admin_head_id === undefined)) oldHead.admin_head_id = user.id;
  }
  saveState();
  res.json({ success: true, user: publicUser(user), movedSubAdmins: moved, mode: 'lite' });
});

/* What a report is about, in words the panel can print: two opaque ids are not a row an admin
   can act on. */
function describeTarget(report) {
  const s = store();
  const type = String(report.targetType || '');
  const id = String(report.targetId || '');
  if (type === 'course') {
    const row = s.courseById.get(id) || s.courseById.get(Number(id));
    return {
      targetLabel: row ? row.title : id,
      targetHref: row ? `details.html?type=course&id=${encodeURIComponent(row.external_id || row.id)}` : null,
    };
  }
  if (type === 'provider') {
    const row = s.bySlug.get(id) || s.providers.find((p) => String(p.id) === id);
    return {
      targetLabel: row ? row.name : id,
      targetHref: row ? `provider.html?id=${encodeURIComponent(row.slug)}` : null,
    };
  }
  if (type === 'internship') {
    const row = s.internshipById.get(id) || s.internshipById.get(Number(id));
    return { targetLabel: row ? row.title : id, targetHref: row ? `details.html?type=internship&id=${encodeURIComponent(id)}` : null };
  }
  if (type === 'job') {
    const row = s.jobById.get(id) || s.jobById.get(Number(id));
    return { targetLabel: row ? row.title : id, targetHref: row ? `details.html?type=job&id=${encodeURIComponent(id)}` : null };
  }
  return { targetLabel: id, targetHref: null };
}

/* The permissions editor writes here. Without it the dialog changed a record in the browser and
   the account went on holding whatever the server had. A caller may only change scopes if it
   holds manage_users itself, so a narrowly scoped admin cannot widen its own account. */
router.patch('/admin/users/:id/scopes', adminOnly, adminScope('manage_users'), (req, res, next) => {
  const user = loadState().users.find((u) => String(u.id) === String(req.params.id) || u.uuid === req.params.id);
  if (!user) return next(new ApiError(404, 'User not found.'));
  refuseIfDeleted(user);
  /* Permissions are the head administrator's to grant and revoke. A sub-admin cannot widen itself,
     and cannot widen anybody else either. */
  if (!hierarchy.isRootAdmin(loadState().users, req.user.id)) {
    return next(new ApiError(403, 'Only the head administrator can change an administrator\'s permissions.'));
  }
  if (user.role !== 'admin') {
    return next(new ApiError(400, 'Only an administrator account holds permission scopes.'));
  }
  user.scopes = adminScopesFrom(req.body || {});
  saveState();
  res.json({ success: true, user: publicUser(user), mode: 'lite' });
});

/* The moderation queue, in the two paths the console calls (GET /moderation/queue and
 * POST /moderation/:id/decision in backend/routes/trust.api.routes.js).
 *
 * This layer has no moderation_queue table, so the queue is the report list itself: a report filed
 * here IS the thing an administrator decides, and its id is the queue item's id behind a `mod-`
 * prefix. That is the honest mapping rather than a second store that could disagree with the
 * reports the student can already see in Support - and it means a decision taken here moves the
 * same row the student's Support thread is about.
 *
 * The decision words are the ones the full-mode route accepts, refused with the same sentence when
 * they are not. `applied` is empty on purpose: this layer holds the shipped catalogue snapshot and
 * has no stored visibility column, so a decision is recorded against the report and no catalogue
 * row is changed. Saying `applied: []` is the truth; claiming a row was hidden would not be. */
const MODERATION_STATES = ['pending', 'in_progress', 'done', 'rejected'];
const MODERATION_ACTIONS = ['review', 'hide', 'remove', 'warn', 'restore'];

function moderationIdOf(raw) {
  const text = String(raw === undefined || raw === null ? '' : raw);
  return text.indexOf('mod-') === 0 ? text.slice(4) : text;
}

router.get('/moderation/queue', adminOnly, adminScope('moderate_reports'), (req, res) => {
  const st = loadState();
  const users = new Map(st.users.map((u) => [u.id, u]));
  const asked = String(req.query.state || 'all');
  const type = String(req.query.targetType || '');
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const rows = (st.reports || [])
    .filter((r) => (asked === 'all' ? true : String(r.queueState || 'pending') === asked))
    .filter((r) => (!type ? true : String(r.targetType) === type))
    .slice()
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    .map((r) => {
      const who = users.get(r.userId) || null;
      return {
        id: 'mod-' + String(r.id),
        report_id: r.id,
        target_type: r.targetType,
        target_id: r.targetId,
        action: r.queueAction || 'review',
        priority: Number(r.priority || 3),
        state: r.queueState || 'pending',
        notes: r.details || null,
        created_at: r.createdAt || null,
        decided_at: r.decidedAt || null,
        reason: r.reason || null,
        details: r.details || null,
        report_status: r.status || 'open',
        reporter_name: who ? who.full_name : null,
      };
    });
  const total = rows.length;
  res.json({
    success: true,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    count: rows.slice((page - 1) * limit, (page - 1) * limit + limit).length,
    queue: rows.slice((page - 1) * limit, (page - 1) * limit + limit),
  });
});

router.post('/moderation/:id/decision', adminOnly, adminScope('moderate_reports'), (req, res, next) => {
  const body = req.body || {};
  const state = String(body.state || 'done');
  const action = String(body.action || 'review');
  if (!MODERATION_STATES.includes(state)) return next(new ApiError(400, 'Invalid state.'));
  if (!MODERATION_ACTIONS.includes(action)) return next(new ApiError(400, 'Invalid action.'));
  const st = loadState();
  const report = (st.reports || []).find((r) => String(r.id) === String(moderationIdOf(req.params.id)));
  if (!report) return next(new ApiError(404, 'Moderation item not found.'));
  report.queueState = state;
  report.queueAction = action;
  report.decidedAt = new Date().toISOString();
  report.decidedBy = req.user.uuid || req.user.id;
  /* done resolves the report, rejected closes it as dismissed, and the two in-between states say a
     person has picked it up. The words are reports.status's own enum, not a second vocabulary. */
  if (state === 'done') report.status = 'actioned';
  else if (state === 'rejected') report.status = 'dismissed';
  else report.status = 'triaged';
  saveState();
  res.json({
    success: true,
    mode: 'lite',
    item: {
      id: 'mod-' + String(report.id),
      report_id: report.id,
      state: report.queueState,
      action: report.queueAction,
      decided_at: report.decidedAt,
      report_status: report.status,
    },
    applied: [],
  });
});

router.get('/admin/reports', adminOnly, adminScope('moderate_reports'), (req, res) => {
  const st = loadState();
  const asked = String(req.query.status || 'all');
  const users = new Map(st.users.map((u) => [u.id, u]));
  const rows = st.reports
    .filter((r) => (asked === 'all' ? true : String(r.status || 'open') === asked))
    .slice()
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .map((r) => {
      const who = users.get(r.userId) || null;
      return {
        ...r,
        reporter: who ? who.full_name : null,
        reporterEmail: who ? who.email : null,
        ...describeTarget(r),
      };
    });
  res.json({ success: true, count: rows.length, openCount: st.reports.filter((r) => (r.status || 'open') === 'open').length, reports: rows });
});

/* The four values reports.status carries in database/sql/core/001_schema.sql. This list used to
   say open/resolved/removed/dismissed, two of which the real table does not have; the page and
   this list agreed with each other and neither agreed with the API, which is how the split
   survived. Kept identical to the enum so a page that speaks the schema works on both. */
const REPORT_STATUSES = ['open', 'triaged', 'actioned', 'dismissed'];

router.patch('/reports/:id', adminOnly, adminScope('moderate_reports'), (req, res, next) => {
  const report = loadState().reports.find((r) => String(r.id) === String(req.params.id));
  if (!report) return next(new ApiError(404, 'Report not found.'));
  const status = String((req.body && req.body.status) || '');
  /* The words the admin typed beside the decision, when there were any. They are the decision the
     student reads; the generated sentence is only the floor for a decision taken without them. */
  const note = String((req.body && req.body.note) || '').trim().slice(0, 500);
  if (!REPORT_STATUSES.includes(status)) {
    return next(new ApiError(400, `status must be one of ${REPORT_STATUSES.join(', ')}.`));
  }
  report.status = status;
  report.decidedAt = new Date().toISOString();
  report.decidedBy = req.user.uuid || req.user.id;
  /* A decision is news the student has to be able to find: one row in their bell, pointing at the
     report's thread, whether or not the admin also wrote something in it. */
  const decided = loadState();
  const decidedFor = report.reporterId !== undefined && report.reporterId !== null ? report.reporterId : report.userId;
  if ((status === 'actioned' || status === 'dismissed') && decidedFor) {
    decided.notifications.unshift({
      id: nextId(),
      userId: decidedFor,
      kind: 'report_decision',
      title: status === 'actioned' ? 'Your report was resolved' : 'Your report was dismissed',
      /* The admin's own sentence when they wrote one; otherwise a floor that still names the record
         and says a person looked at it. Never both, and never the generated line under their words. */
      body: note || ((report.reason || 'Your report') + ' on '
        + ((store().courseById.get(String(report.targetId)) || {}).title || report.targetId || 'a catalogue record')
        + (status === 'actioned' ? ' - an admin has acted on it.' : ' - an admin looked at it and closed it.')),
      link: 'student.html#support',
      readAt: null,
      createdAt: report.decidedAt,
      createdBy: req.user.id,
    });
  }
  saveState();
  res.json({ success: true, report });
});

// Sync reconciliation is a database operation: in lite mode there is nothing to
// reconcile, the dataset *is* the source. Say so instead of faking a run.
router.get('/admin/sync/latest', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  const s = store();
  const lastRun = latestLog();
  res.json({
    success: true,
    mode: 'lite',
    lastRun,
    summary: syncState.summarise({
      added: lastRun && lastRun.dataset ? lastRun.dataset.added : 0,
      updated: 0,
      staled: 0,
      durationMs: lastRun ? new Date(lastRun.finishedAt) - new Date(lastRun.startedAt) : 0,
      sources: lastRun ? [{ source: 'coursera:courses.v1', added: lastRun.dataset.added, errors: lastRun.errors || [] }] : [],
      errors: (lastRun && lastRun.errors) || [],
    }),
    running: syncState.isActive() ? syncState.status() : null,
    newSinceLastSync: lastRun && lastRun.dataset ? { courses: lastRun.dataset.added } : { courses: 0 },
    staleNow: 0,
    failedSources: lastRun && lastRun.errors ? lastRun.errors : [],
    note: 'lite mode fetches the live Coursera catalogue, appends new courses to frontend/data and records the run here',
    dataset: { loadedAt: s.loadedAt, counts: s.counts, syncDiff: s.syncDiff },
  });
});

// A real run: fetch the live catalogue, append what is new, reload the store.
// Started in the background so the admin page can watch it through the status route.
router.post('/admin/sync', adminOnly, adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  if (syncState.isActive()) {
    return refuse(res, 409, 'CONFLICT',
      'A sync is already running. Poll /api/v1/admin/sync/status for its progress.',
      { runId: syncState.status().runId });
  }
  const body = req.body || {};
  const startedAt = new Date().toISOString();
  const runId = syncState.reserve({ sourcesTotal: 1, trigger: 'admin-ui', mode: 'lite', actorId: req.user.uuid || req.user.id });

  syncLive({
    pages: Number(body.pages || process.env.SYNC_PAGES || 3),
    maxNew: Number(body.maxNew || process.env.SYNC_MAX_NEW || 60),
    /* A request never writes the shipped catalogue file: the export owns it. Lite has no
       database, so the rows go into the lite state file and the run says exactly that. */
    persist: 'none',
    onProgress: (patch) => syncState.update(patch),
  })
    .then((result) => {
      if (result.rows && result.rows.length) {
        const st = loadState();
        st.pulledCourses = (st.pulledCourses || []).concat(result.rows);
        saveState();
      }
      const counts = reload().counts;
      writeLog({
        startedAt,
        finishedAt: new Date().toISOString(),
        mode: 'lite',
        source: 'coursera:courses.v1',
        trigger: 'admin-ui',
        actorId: req.user.uuid || req.user.id,
        runId,
        dataset: {
          before: result.before,
          after: counts.catalogueCourses != null ? counts.catalogueCourses : counts.courses,
          added: result.added,
          scanned: result.scanned,
          // where the pulled rows went: never the shipped catalogue file
          writtenTo: 'lite state file',
          catalogueFileWritten: false,
        },
        errors: result.errors,
        backup: result.backup,
      });
      syncState.finish({
        phase: 'done',
        currentSource: null,
        sourcesDone: 1,
        errors: result.errors || [],
        added: result.added,
        rowsSeen: result.scanned,
        unchanged: Math.max(0, result.before - result.added),
        courses: counts.catalogueCourses != null ? counts.catalogueCourses : counts.courses,
        durationMs: Date.now() - new Date(startedAt).getTime(),
      });
    })
    .catch((err) => syncState.fail(err.message));

  return res.status(202).json({
    success: true,
    started: true,
    mode: 'lite',
    runId,
    status: 'started',
    poll: '/api/v1/admin/sync/status',
    message: 'Sync started. Poll /api/v1/admin/sync/status for progress.',
  });
}));

router.get('/admin/sync/status', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  res.json({ success: true, mode: 'lite', ...syncState.status() });
});

/* The data pipeline. It is the same read in both modes because it is a read of the checkout, not
   of a database: the stage list comes from .github/workflows/daily-catalog-sync.yml, the counts
   from the artefact each stage writes, and the two checks run as the repository's own scripts.
   Lite mode is where most demos run, so leaving this section empty here would be the one thing
   the console must not do - claim a pipeline it cannot show. */
router.get('/admin/pipeline', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  res.json(Object.assign({ success: true, mode: 'lite' }, pipeline.pipelineState()));
});

router.post('/admin/pipeline/verify', adminOnly, adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const result = await pipeline.runVerify();
  res.json(Object.assign({ success: true, mode: 'lite' }, result));
}));

router.get('/admin/pipeline/steps', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  res.json(Object.assign({ success: true, mode: 'lite' }, pipelineSteps.stepsState(path.join(__dirname, '..', '..'))));
});

router.post('/admin/pipeline/run', adminOnly, adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const root = path.join(__dirname, '..', '..');
  const stepId = String((req.body || {}).stepId || '');
  const step = stepId === 'guards'
    ? pipelineGuards.guardStep()
    : pipelineSteps.stepsState(root).steps.find((s) => s.id === stepId);
  if (!step) throw new ApiError(400, 'No step of the pipeline has that id.');
  const out = pipelineRunner.start(root, step);
  if (!out.run) throw new ApiError(400, out.reason || 'That step has nothing to run.');
  res.json({ success: true, run: out.run, alreadyRunning: out.alreadyRunning });
}));

router.post('/admin/pipeline/walk', adminOnly, adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const root = path.join(__dirname, '..', '..');
  const body = req.body || {};
  const all = pipelineSteps.stepsState(root).steps;
  if (!all.length) throw new ApiError(400, 'The pipeline has no steps to run: the workflow file could not be read.');
  const out = pipelineRunner.walk(root, all, { reviewStepId: 'database', reviewed: Boolean(body.reviewed) });
  if (!out.run) throw new ApiError(400, 'The pipeline could not start.');
  res.json({ success: true, mode: 'lite', run: out.run, alreadyRunning: out.alreadyRunning });
}));

router.get('/admin/pipeline/run/:id', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  const run = pipelineRunner.get(String(req.params.id || ''));
  if (!run) throw new ApiError(404, 'That run is not in memory. A run is kept while the server is up; the durable record is the run report.');
  res.json({ success: true, run });
});

router.post('/admin/pipeline/run/:id/stop', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  const run = pipelineRunner.requestStop(String(req.params.id || ''));
  if (!run) throw new ApiError(404, 'That run is not in memory, so there is nothing to stop.');
  res.json({ success: true, mode: 'lite', run });
});

router.post('/admin/pipeline/run/:id/review', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  const run = pipelineRunner.review(String(req.params.id || ''));
  if (!run) throw new ApiError(404, 'That run is not in memory, so there is no review to record.');
  res.json({ success: true, mode: 'lite', run });
});

router.get('/admin/pipeline/guards', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  res.json(Object.assign({ success: true, mode: 'lite' }, { guards: pipelineGuards.guardsState(path.join(__dirname, '..', '..')) }));
});

router.get('/admin/pipeline/connections', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  res.json(Object.assign({ success: true, mode: 'lite' }, { connections: pipelineConnections.connectionsState(path.join(__dirname, '..', '..')) }));
});

/* The two ingestion tables, from the same module the full stack uses: neither of them needs a
   database, so lite mode answers them exactly as full mode does, and the console section is the
   same section in both. A lite build that answered 404 here would hide the page he opens first. */
router.get('/admin/ingestion/routes', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  res.json(Object.assign({ success: true, mode: 'lite' }, ingestionRoutes.routesState(path.join(__dirname, '..', '..'))));
});

router.post('/admin/ingestion/check', adminOnly, adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const ids = Array.isArray(req.body && req.body.ids) ? req.body.ids : [];
  res.json(Object.assign({ success: true }, await ingestionRoutes.check(path.join(__dirname, '..', '..'), ids)));
}));

router.get('/admin/pipeline/github', adminOnly, adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const root = path.join(__dirname, '..', '..');
  const [runsOut, historyOut] = await Promise.all([pipelineGithub.runs(root, 8), pipelineGithub.history(root, 8)]);
  res.json(Object.assign({ success: true }, { runs: runsOut, history: historyOut }));
}));

router.get('/admin/pipeline/github/jobs', adminOnly, adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const runId = String((req.query && req.query.runId) || '');
  if (!/^\d+$/.test(runId)) throw new ApiError(400, 'A numeric run id is required.');
  res.json(Object.assign({ success: true }, await pipelineGithub.jobs(path.join(__dirname, '..', '..'), Number(runId))));
}));

router.get('/admin/pipeline/github/log', adminOnly, adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const jobId = String((req.query && req.query.jobId) || '');
  if (!/^\d+$/.test(jobId)) throw new ApiError(400, 'A numeric job id is required.');
  res.json(Object.assign({ success: true }, await pipelineGithub.jobLog(path.join(__dirname, '..', '..'), Number(jobId))));
}));

router.get('/admin/pipeline/source', adminOnly, adminScope('manage_catalogue'), (req, res, next) => {
  const wanted = String((req.query && req.query.path) || '');
  const found = pipeline.sourceOf(path.join(__dirname, '..', '..'), wanted);
  if (!found) {
    return next(new ApiError(404, 'That path is not one of the files this console names. It shows source only for the workflow, the stage scripts and the shipped data files it lists.'));
  }
  res.json(Object.assign({ success: true, mode: 'lite' }, found));
});

const PROVIDER_STATUSES = ['active', 'paused', 'blocked'];

router.patch('/providers/:id/status', adminOnly, adminScope('manage_catalogue'), (req, res, next) => {
  const s = store();
  const provider = s.providers.find((p) => String(p.id) === String(req.params.id) || p.slug === req.params.id);
  if (!provider) return next(new ApiError(404, 'Provider not found.'));
  const status = String((req.body && req.body.status) || '');
  if (!PROVIDER_STATUSES.includes(status)) {
    return next(new ApiError(400, `status must be one of ${PROVIDER_STATUSES.join(', ')}.`));
  }
  /* Recorded before answering: the shipped providers.json is read-only, so the decision lives
     in the lite state file and is re-applied when the store is built. Without this the route
     answered success and the next start served the row as active again. */
  provider.status = status;
  const st = loadState();
  st.providerStatus = st.providerStatus || {};
  st.providerStatus[provider.slug] = status;
  saveState();
  res.json({ success: true, provider: providerOut(provider), mode: 'lite' });
});

router.delete('/providers/:id', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  refuse(res, 501, 'MODE_UNSUPPORTED',
    'Deleting a provider needs the full stack; lite mode is read-only over the shipped dataset.',
    { mode: 'lite' });
});

// ---------------------------------------------------------------- dataset mirror
// The frontend loads some pages from /data/*.json. In full mode those are
// database-backed mirrors; in lite mode the shipped file is already the truth.
router.get('/data/:file', (req, res, next) => {
  const file = String(req.params.file || '');
  if (!/^[a-z0-9._-]+\.json$/i.test(file)) return next(new ApiError(400, 'Unsupported dataset name.'));
  const full = path.join(env.dataDir, file);
  if (!full.startsWith(env.dataDir) || !fs.existsSync(full)) return next(new ApiError(404, 'Dataset not found.'));
  res.set('Cache-Control', 'no-store, max-age=0');
  /* Two of these files are the catalogue a learner reads, and the console can take a row out of
     either. Serving the file unchanged would keep offering a row the console has just said is
     removed - the console telling the user something untrue - so a retired row leaves the file
     here exactly as it leaves the same response in backend/routes/data.api.routes.js. */
  if (file === 'opportunities.json' || file === 'jobs-live.json') {
    const filtered = shippedCatalogueFile(file);
    if (filtered) return res.type('application/json').send(filtered);
  }
  res.type('application/json').send(fs.readFileSync(full));
});

// ---------------------------------------------------------------- not in lite mode
const notInLite = (what) => (req, res) => {
  refuse(res, 501, 'MODE_UNSUPPORTED',
    `${what} needs the full stack (MySQL + MongoDB). Lite mode serves the shipped dataset only.`,
    { mode: 'lite' });
};

// These two are answered by the original modular backend in
// backend/routes/cv.routes.js and courses.routes.js, which work without a
// database, so the request falls through to it (routes/legacy.bridge.js)
// instead of failing here.
router.post('/cv/generate', (req, res, next) => next());
// ---------------------------------------------------------------- course completion
// Same rules as the full-mode controller: the session says who you are, and
// backend/lib/completion-verification.js decides whether you passed.
function liteCourse(id) {
  const data = store();
  return data.courseById.get(id) || data.courseById.get(Number(id)) || null;
}

router.get('/courses/:id/quiz', requireAuth, (req, res, next) => {
  const course = liteCourse(req.params.id);
  if (!course) return next(new ApiError(404, 'Course not found.'));
  const data = store();
  const providers = data.providers.map((p) => p.name);
  const skills = data.courses.reduce((all, c) => all.concat(c.skills || []), []);
  let quiz;
  try {
    quiz = verification.issueQuiz({
      course: { ...course, id: String(course.external_id || course.id) },
      providers,
      skills,
      userId: req.user.id,
      secret: env.auth.secret,
    });
  } catch (err) {
    return next(new ApiError(err.status || 400, err.message));
  }
  res.json({
    success: true,
    mode: 'lite',
    courseId: String(course.external_id || course.id),
    quizId: quiz.quizId,
    expiresAt: quiz.expiresAt,
    questions: quiz.questions,
  });
});

router.post('/courses/:id/verify', requireAuth, (req, res, next) => {
  const course = liteCourse(req.params.id);
  const body = req.body || {};

  let type;
  try {
    type = verification.normalizeType(body.verificationType);
  } catch (err) {
    return next(new ApiError(err.status || 400, err.message));
  }

  // Evidence URLs do not need a catalogue row; a quiz does, because its
  // questions come from the row.
  if (!course && type === 'quiz') return next(new ApiError(404, 'Course not found.'));
  const courseId = course ? String(course.external_id || course.id) : String(req.params.id);

  let verdict;
  try {
    verdict = type === 'quiz'
      ? verification.gradeQuiz({
        quizId: body.quizId,
        answers: body.answers,
        courseId,
        userId: req.user.id,
        secret: env.auth.secret,
      })
      : verification.evidenceVerdict(type, body.evidenceUrl);
  } catch (err) {
    return next(new ApiError(err.status || 400, err.message));
  }

  const evidenceUrl = type === 'quiz' ? null : (String(body.evidenceUrl || '').trim() || null);
  const record = {
    id: `ver_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    user_id: req.user.id,
    course_id: courseId,
    verification_type: type,
    evidence_url: evidenceUrl,
    score: verdict.score === undefined ? null : verdict.score,
    verified_status: verdict.verified ? 'verified' : 'rejected',
    verified_at: verdict.verified ? new Date().toISOString() : null,
    created_at: new Date().toISOString(),
  };
  const state = loadState();
  if (!Array.isArray(state.completion_verifications)) state.completion_verifications = [];
  const existing = state.completion_verifications.findIndex(
    (r) => String(r.user_id) === String(req.user.id) && r.course_id === courseId
  );
  if (existing >= 0) state.completion_verifications[existing] = record;
  else state.completion_verifications.push(record);
  saveState();

  const answer = {
    mode: 'lite',
    verified: verdict.verified,
    message: verdict.message,
    verification: {
      id: record.id,
      courseId,
      verificationType: type,
      evidenceUrl,
      score: record.score,
      status: record.verified_status,
      verifiedAt: record.verified_at,
    },
  };
  /* A verdict that did not verify is a failure and answers like one - the envelope, so a client
   * reads the same keys it reads everywhere - and it keeps the verdict it already carried, because
   * the score, the reason and the evidence are what the person needs to fix the claim. */
  if (!verdict.verified) {
    return res.status(422).json(failures.envelope({
      code: 'VERIFICATION_FAILED',
      message: verdict.message,
      source: 'backend/lib/completion-verification.js',
      path: req.path,
      extra: answer,
    }));
  }
  res.status(200).json({ success: true, ...answer });
});

/* The skills this account's verified completions earned it. Same route, same keys and the same
 * two sources as backend/routes/completions.api.routes.js: the rows the verify path above writes,
 * and the catalogue's own skills on the courses they name. A skill is here because a course that
 * names it was completed and verified on this account - nothing is stored per student and nothing
 * is inferred from a title. */
router.get('/completions/skills', requireAuth, (req, res) => {
  const s = loadState();
  const data = store();
  const earned = new Set(
    (s.completion_verifications || [])
      .filter((r) => String(r.user_id) === String(req.user.id) && r.verified_status === 'verified')
      .map((r) => String(r.course_id))
  );
  const skills = [];
  const seen = new Set();
  const courses = [];
  data.courses.forEach((c) => {
    const id = String(c.external_id || c.id);
    if (!earned.has(id)) return;
    const own = [];
    (c.skills || []).forEach((raw) => {
      const skill = String(raw === undefined || raw === null ? '' : raw).trim();
      if (!skill) return;
      own.push(skill);
      const k = skill.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      skills.push(skill);
    });
    courses.push({ id, title: c.title || null, skills: own });
  });
  skills.sort((a, b) => a.localeCompare(b));
  res.json({ success: true, mode: 'lite', count: skills.length, skills, courses });
});
/* The administrator's course list, which is the public one plus the rows a decision took out of
   it. /courses answers visible rows only, so the console's table could hide a course and then have
   no row left to put back; this answers the same rows with their decision on them, and can be
   asked for one side of it by name (visibility=hidden). */
router.get('/admin/courses', adminOnly, adminScope('manage_catalogue'), (req, res) => {
  const s = store();
  const st = loadState();
  const q = req.query;
  const wanted = String(q.visibility || '').toLowerCase();
  let rows = s.courses.map((c) => ({ row: c, visibility: courseVisibility(st, c) }));
  if (wanted === 'visible' || wanted === 'hidden') rows = rows.filter((x) => x.visibility === wanted);
  if (q.q) rows = rows.filter((x) => has(x.row.title, q.q) || has(x.row.provider_name, q.q));
  if (q.track && q.track !== 'all') rows = rows.filter((x) => lower(x.row.track) === lower(q.track));
  const { page, limit, items } = slice(rows, req);
  res.json(paged(items.map((x) => Object.assign(courseOut(x.row, x.row.skills, providerFor(x.row)), {
    visibility: x.visibility,
  })), rows.length, page, limit, 'courses'));
});

/* Taking a course out of the catalogue, and putting it back. A state, not a delete: people may
   have saved it, and a record that vanishes takes their saves with it. The decision records who
   made it, when, and which report it answered, and the report is closed in the same step so the
   queue and the catalogue cannot disagree about whether anything was decided. */
router.patch('/admin/courses/:id/visibility', adminOnly, adminScope('manage_catalogue'), (req, res, next) => {
  const body = req.body || {};
  const visibility = String(body.visibility || '').toLowerCase();
  if (!['visible', 'hidden'].includes(visibility)) return next(new ApiError(400, 'visibility must be "visible" or "hidden".'));
  const state = loadState();
  const key = String(req.params.id);
  const row = store().courseById.get(key) || store().courseById.get(Number(key));
  if (!row) return next(new ApiError(404, 'Course not found.'));
  const id = String(row.external_id || row.id);
  const at = new Date().toISOString();
  state.courseVisibility[id] = {
    visibility,
    by: req.user.email,
    byName: req.user.full_name,
    at,
    reportId: body.reportId ? String(body.reportId) : (state.courseVisibility[id] || {}).reportId || null,
  };
  let report = null;
  if (body.reportId) {
    report = state.reports.find((r) => String(r.id) === String(body.reportId)) || null;
    if (report) {
      report.status = visibility === 'hidden' ? 'actioned' : 'open';
      report.resolvedAt = visibility === 'hidden' ? at : null;
      report.resolvedBy = visibility === 'hidden' ? req.user.full_name : null;
      report.resolution = visibility === 'hidden' ? 'blocked' : 'restored';
    }
  }
  saveState();
  catalogueFiles.invalidate('courses-catalog.json');
  res.json({ success: true, course: { id, visibility: state.courseVisibility[id] }, report });
});

/* The other two catalogue tables, read the way the courses table is read: the public list plus the
   rows a decision took out of it, so the console can mark a retired row and reach it again with
   Restore after a reload instead of losing it. Same scope, same paging, same field names. */
function adminCatalogueList(kind) {
  return (req, res) => {
    const s = store();
    const st = loadState();
    const q = req.query;
    const of = kind === 'internships' ? internshipVisibility : jobVisibility;
    const source = kind === 'internships' ? s.internships : s.jobs;
    const wanted = String(q.visibility || '').toLowerCase();
    let rows = source.map((row) => ({ row, visibility: of(st, row) }));
    if (wanted === 'visible' || wanted === 'hidden') rows = rows.filter((x) => x.visibility === wanted);
    if (q.q) {
      rows = rows.filter((x) => (kind === 'internships'
        ? has(x.row.title, q.q) || has(x.row.org_name, q.q)
        : has(x.row.title, q.q) || has(x.row.company, q.q)));
    }
    const { page, limit, items } = slice(rows, req);
    const out = items.map((x) => Object.assign(
      kind === 'internships' ? internshipOut(x.row, x.row.skills) : jobOut(x.row, x.row.skills),
      { visibility: x.visibility }
    ));
    res.json(paged(out, rows.length, page, limit, kind));
  };
}
router.get('/admin/internships', adminOnly, adminScope('manage_catalogue'), adminCatalogueList('internships'));
router.get('/admin/jobs', adminOnly, adminScope('manage_catalogue'), adminCatalogueList('jobs'));

/* Taking one out of the catalogue, and putting it back: the same two values the course route takes,
   a state rather than a delete, so a saved row and a link that points at it still resolve. */
function opportunityVisibilityRoute(kind) {
  const noun = kind === 'internships' ? 'Internship' : 'Job';
  const key = kind === 'internships' ? 'internshipVisibility' : 'jobVisibility';
  return (req, res, next) => {
    const visibility = String((req.body || {}).visibility || '').toLowerCase();
    if (!['visible', 'hidden'].includes(visibility)) return next(new ApiError(400, 'visibility must be "visible" or "hidden".'));
    const s = store();
    const byId = kind === 'internships' ? s.internshipById : s.jobById;
    const param = String(req.params.id);
    const row = byId.get(param) || byId.get(Number(param));
    if (!row) return next(new ApiError(404, `${noun} not found.`));
    const id = String(row.external_id || row.id);
    const state = loadState();
    state[key][id] = {
      visibility,
      by: req.user.email,
      byName: req.user.full_name,
      at: new Date().toISOString(),
    };
    saveState();
    catalogueFiles.invalidate(kind === 'internships' ? 'opportunities.json' : 'jobs-live.json');
    res.json({ success: true, [noun.toLowerCase()]: { id, visibility } });
  };
}
router.patch('/admin/internships/:id/visibility', adminOnly, adminScope('manage_catalogue'), opportunityVisibilityRoute('internships'));
router.patch('/admin/jobs/:id/visibility', adminOnly, adminScope('manage_catalogue'), opportunityVisibilityRoute('jobs'));

router.get('/moderation', adminOnly, adminScope('moderate_reports'), notInLite('The moderation queue'));

// ---------------------------------------------------------------- employer postings
// A posting is written by an employer account and waits as 'pending'. An admin
// decides, and only an approved posting reaches the student list above. Same
// paths, same body and same decision vocabulary as the MySQL router in
// backend/routes/postings.api.routes.js.
function approvedPostings() {
  const s = loadState();
  return (s.postings || []).filter((p) => postingsLib.onBoard(p)).map(postingsLib.toOpportunity);
}

router.post('/opportunities', requireAuth, (req, res, next) => {
  const user = req.user;
  if (user.role !== 'employer' && user.role !== 'admin') {
    return next(new ApiError(403, 'An employer or administrator account is required to post an opportunity.'));
  }
  /* What a seat may do is the role table's answer, not the page's: a screener reads the queue and
     decides applications, and publishing is refused here rather than hidden on the screen. */
  const seat = seatOf(user);
  const refused = seatRefusal(seat, 'postings.manage');
  if (refused) return next(refused);
  let clean;
  try {
    clean = postingsLib.normalize(req.body);
  } catch (err) {
    return next(new ApiError(err.status || 400, err.message));
  }
  const s = loadState();
  const row = {
    posting_id: postingsLib.newId(),
    /* The posting belongs to the company, and records which seat wrote it. A second person on the
       same account publishes into the same list; the row still says who wrote it. */
    employer_user_id: seat.companyId,
    created_by_user_id: user.id,
    employer_name: user.name || user.full_name || null,
    ...clean,
    status: 'pending',
    decided_by: null,
    decided_at: null,
    created_at: new Date().toISOString(),
  };
  s.postings.push(row);
  saveState();
  res.status(201).json({ success: true, mode: 'lite', posting: postingsLib.toApi(row) });
});

router.get('/opportunities/mine', requireAuth, (req, res) => {
  const s = loadState();
  const company = companyIdOf(req.user);
  const mine = s.postings.filter((p) => String(p.employer_user_id) === String(company));
  res.json({ success: true, mode: 'lite', count: mine.length, postings: mine.map(postingsLib.toApi) });
});

/* The employer's own posting, changed by the seat that wrote it.
 * POST /opportunities creates a posting and the admin queue decides whether it goes live;
 * these two let that employer fix a typo or take a posting down without asking an admin.
 * An edit goes back to 'pending': what an admin approved was the old text, so keeping the
 * approval across an edit would put words nobody reviewed on the student board. */
function ownPosting(req, res, next) {
  const s = loadState();
  const row = s.postings.find((p) => p.posting_id === String(req.params.id));
  if (!row) {
    next(new ApiError(404, 'No posting with that id.'));
    return null;
  }
  if (String(row.employer_user_id) !== String(companyIdOf(req.user)) && req.user.role !== 'admin') {
    next(new ApiError(403, 'That posting belongs to another company.', { code: 'FORBIDDEN_OTHER_ACCOUNT' }));
    return null;
  }
  return { s, row };
}

router.patch('/opportunities/:id', requireAuth, (req, res, next) => {
  const refusedEdit = seatRefusal(seatOf(req.user), 'postings.manage');
  if (refusedEdit) return next(refusedEdit);
  const found = ownPosting(req, res, next);
  if (!found) return;
  let clean;
  try {
    clean = postingsLib.normalize(req.body);
  } catch (err) {
    return next(new ApiError(err.status || 400, err.message));
  }
  const backToReview = found.row.status !== 'pending';
  Object.assign(found.row, clean);
  if (backToReview) {
    found.row.status = 'pending';
    found.row.decided_by = null;
    found.row.decided_at = null;
    /* the moment an employer's edit put this posting back in the queue, so the admin reading it
       knows it is a row that changed rather than a row nobody has seen */
    found.row.resubmitted_at = new Date().toISOString();
  }
  saveState();
  res.json({ success: true, mode: 'lite', backToReview, posting: postingsLib.toApi(found.row) });
});

/* Stop and restore, the lite twin of the two routes in backend/routes/postings.api.routes.js:
 * stopped_at leaves the row and the admin's decision alone, and the board filter above reads it. */
router.post('/opportunities/:id/stop', requireAuth, (req, res, next) => {
  /* The same seat check, the same two refusals and the same order as the MySQL route this one is a
     twin of: lite never had the crash - it never read a seat that was not passed to it - but a mode
     that refuses a second press differently from the other is a difference a page can hit only in
     production. */
  const refusedStop = seatRefusal(seatOf(req.user), 'postings.manage');
  if (refusedStop) return next(refusedStop);
  const found = ownPosting(req, res, next);
  if (!found) return;
  if (found.row.status === 'revoked') {
    return next(new ApiError(409, 'An admin revoked this posting, so stopping it would change nothing. Ask an admin to restore it.'));
  }
  if (found.row.stopped_at) {
    return next(new ApiError(409, 'This posting is already stopped. Nothing changed.'));
  }
  found.row.stopped_at = new Date().toISOString();
  saveState();
  res.json({ success: true, mode: 'lite', posting: postingsLib.toApi(found.row) });
});

router.post('/opportunities/:id/restore', requireAuth, (req, res, next) => {
  const refusedRestore = seatRefusal(seatOf(req.user), 'postings.manage');
  if (refusedRestore) return next(refusedRestore);
  const found = ownPosting(req, res, next);
  if (!found) return;
  if (!found.row.stopped_at) {
    return next(new ApiError(409, 'This posting is not stopped, so there is nothing to restore.'));
  }
  found.row.stopped_at = null;
  saveState();
  res.json({ success: true, mode: 'lite', posting: postingsLib.toApi(found.row) });
});

router.delete('/opportunities/:id', requireAuth, (req, res, next) => {
  const refusedDelete = seatRefusal(seatOf(req.user), 'postings.manage');
  if (refusedDelete) return next(refusedDelete);
  const found = ownPosting(req, res, next);
  if (!found) return;
  const at = found.s.postings.indexOf(found.row);
  if (at >= 0) found.s.postings.splice(at, 1);
  saveState();
  res.json({ success: true, mode: 'lite', deleted: found.row.posting_id });
});

router.get('/approvals', adminOnly, adminScope('approve_posts'), (req, res) => {
  const s = loadState();
  const api = s.postings.map(postingsLib.toApi);
  /* The decision record has to name the person who decided, not the row id they were stored
     under: "decided by 5" is the slot showing the thing behind it instead of the thing itself,
     on the one panel whose whole purpose is saying who decided. */
  api.forEach((p) => {
    if (!p.approval || !p.approval.by) return;
    const who = s.users.find((u) => String(u.id) === String(p.approval.by));
    p.approval.byName = who ? (who.full_name || who.name || who.email || null) : null;
  });
  const pending = api.filter((p) => postingsLib.isQueueStatus(p.approval && p.approval.status));
  const decided = api.filter((p) => !postingsLib.isQueueStatus(p.approval && p.approval.status));
  res.json({
    success: true,
    mode: 'lite',
    count: api.length,
    pending,
    decided,
    counts: {
      pending: pending.length,
      approved_permanent: api.filter((p) => p.approval.status === 'approved_permanent').length,
      approved_once: api.filter((p) => p.approval.status === 'approved_once').length,
      revoked: api.filter((p) => p.approval.status === 'revoked').length,
      total: api.length,
    },
  });
});

/* The employer's own decisions, scoped to rows this account owns. The admin queue above stays
   admin-only: giving an employer admin scope to make a page look right is the wrong shape, and the
   decision an employer needs to read is the one already recorded on their own posting. */
/* Same rule as the API router: an employer surface, refused to anyone else. */
router.get('/employer/approvals', requireAuth, (req, res, next) => {
  if (!req.user || (req.user.role !== 'employer' && req.user.role !== 'admin')) {
    return next(new ApiError(403, 'Requires role: employer or admin'));
  }
  return employerApprovals(req, res);
});

function employerApprovals(req, res) {
  const s = loadState();
  const company = companyIdOf(req.user);
  const mine = s.postings.filter((p) => String(p.employer_user_id) === String(company));
  const api = mine.map(postingsLib.toApi);
  /* The decision names the admin who made it, not just an id: "who approved what" is the question
     this page exists to answer. */
  api.forEach((p) => {
    if (!p.approval || !p.approval.by) return;
    const who = s.users.find((u) => String(u.id) === String(p.approval.by));
    /* `users` in the lite state carry full_name, not name: reading only `name` fell through to
       the email, so the employer's record named the decider by address instead of by name. */
    p.approval.byName = who ? (who.full_name || who.name || who.email || null) : null;
  });
  const pending = api.filter((p) => p.approval.status === 'pending');
  const decided = api.filter((p) => p.approval.status !== 'pending');
  res.json({
    success: true,
    mode: 'lite',
    count: api.length,
    pending,
    decided,
    counts: {
      pending: pending.length,
      approved_permanent: api.filter((p) => p.approval.status === 'approved_permanent').length,
      approved_once: api.filter((p) => p.approval.status === 'approved_once').length,
      revoked: api.filter((p) => p.approval.status === 'revoked').length,
      total: api.length,
    },
  });
}

/* ------------------------------------------------------- employer applicants
 * The read the Hiring Hub needs: who applied to what this seat published.
 *
 * GET /applications answers "what did I apply to" and is scoped to the caller's own rows, so an
 * employer calling it gets their own (usually none). This answers the other question and scopes it
 * through employer_postings ownership instead, so neither endpoint has to widen the other.
 *
 * A row carries no match score: nothing computes one for an application. `score` is null and the
 * page prints "Not scored" rather than inventing a number, and counts.scored says how many rows
 * actually have one, so a caller can tell "none are high-match" from "nothing is scored".
 */
const APPLICANT_STATUSES = applicantsLib.STATUSES;
/* What an employer may set. 'withdrawn' belongs to the student who applied. */
const EMPLOYER_DECISIONS = applicantsLib.DECISIONS;

function employerApplicantRows(s, user) {
  const company = companyIdOf(user);
  const mine = (s.postings || []).filter((p) => String(p.employer_user_id) === String(company));
  const byPosting = new Map(mine.map((p) => [String(p.posting_id), p]));
  /* A posting application is stored here as target_type 'internship' with the posting id in
     target_id, because this layer accepts any id; 'posting' is the type the MySQL layer stores
     (migration 027). A state file written by either layer reads the same way. A draft was never
     submitted, so it is not an applicant. */
  return (s.applications || [])
    .filter((a) => (a.target_type === 'internship' || a.target_type === 'posting' || a.target_type === 'job')
      && byPosting.has(String(a.target_id))
      && a.status !== 'draft')
    .map((a) => {
      const posting = byPosting.get(String(a.target_id));
      const student = (s.users || []).find((u) => String(u.id) === String(a.user_id)) || null;
      return {
        id: a.id,
        name: (student && (student.full_name || student.name)) || 'Candidate',
        email: (student && student.email) || null,
        track: (student && (student.faculty || student.department)) || null,
        accountStatus: String((student && student.status) || 'active'),
        accountDeletedAt: String((student && student.status) || '') === 'deleted'
          ? ((student && (student.updated_at || student.updatedAt)) || null)
          : null,
        status: APPLICANT_STATUSES.includes(a.status) ? a.status : 'submitted',
        appliedAt: a.submitted_at || null,
        postingId: posting.posting_id,
        postingTitle: posting.title || null,
        coverNote: a.cover_note || null,
        score: null,
      };
    })
    .sort((a, b) => String(b.appliedAt).localeCompare(String(a.appliedAt)));
}

/* The same function the MySQL router counts with (backend/lib/applicants.js), so the two layers
   cannot count the same rows differently. */
const applicantCounts = applicantsLib.counts;

router.get('/employer/applicants', requireAuth, (req, res, next) => {
  if (!req.user || (req.user.role !== 'employer' && req.user.role !== 'admin')) {
    return next(new ApiError(403, 'Requires role: employer or admin'));
  }
  const rows = employerApplicantRows(loadState(), req.user);
  res.json({ success: true, mode: 'lite', count: rows.length, counts: applicantCounts(rows), applicants: rows });
});

router.patch('/employer/applicants/:id', requireAuth, (req, res, next) => {
  if (!req.user || (req.user.role !== 'employer' && req.user.role !== 'admin')) {
    return next(new ApiError(403, 'Requires role: employer or admin'));
  }
  const seat = seatOf(req.user);
  const refused = seatRefusal(seat, 'applicants.decide');
  if (refused) return next(refused);
  const status = String((req.body || {}).status || '').trim();
  if (!EMPLOYER_DECISIONS.includes(status)) {
    return next(new ApiError(400, `status must be one of ${EMPLOYER_DECISIONS.join(', ')}`));
  }
  const s = loadState();
  const mine = new Set(employerApplicantRows(s, req.user).map((r) => String(r.id)));
  if (!mine.has(String(req.params.id))) {
    return next(new ApiError(404, 'No application to one of your postings has that id.'));
  }
  const row = s.applications.find((a) => String(a.id) === String(req.params.id));
  row.status = status;
  row.decided_by = req.user.id;
  row.decided_at = new Date().toISOString();
  saveState();
  const updated = employerApplicantRows(s, req.user).find((r) => String(r.id) === String(req.params.id));
  res.json({ success: true, mode: 'lite', applicant: updated });
});

router.patch('/approvals/:id', adminOnly, adminScope('approve_posts'), (req, res, next) => {
  const decision = String((req.body || {}).decision || '').trim();
  if (!postingsLib.DECISIONS.includes(decision)) {
    return next(new ApiError(400, `decision must be one of ${postingsLib.DECISIONS.join(', ')}`));
  }
  const s = loadState();
  const row = s.postings.find((p) => p.posting_id === String(req.params.id));
  if (!row) return next(new ApiError(404, 'No posting with that id.'));
  row.status = decision;
  row.decided_by = req.user.id;
  row.decided_at = new Date().toISOString();
  /* decided, so it is no longer waiting again: resubmitted_at means one thing only */
  row.resubmitted_at = null;
  s.approvalLog.push({ posting_id: row.posting_id, decision, by: req.user.id, at: row.decided_at });
  saveState();
  /* the file the internships page paints from carries the approved postings, so a decision here
     drops it: the posting is on the site at the next load */
  catalogueFiles.invalidate('opportunities.json');
  const api = postingsLib.toApi(row);
  /* The decision the page just made comes back naming the admin who made it. The row on screen is
     redrawn from this response, so a name added only on the next read would leave "decided by 5"
     in the decision record until the page was reloaded - the panel whose whole purpose is saying
     who decided. */
  const decider = s.users.find((u) => String(u.id) === String(row.decided_by));
  /* Lite accounts carry full_name, not name: reading only `name` fell through to the email, so the
     row the page redrew from this response read "decided by admin@huntyourtrack.local" until a
     reload. Same column rule as the two reads. */
  if (api.approval) api.approval.byName = decider ? (decider.full_name || decider.name || decider.email || null) : null;
  res.json({ success: true, mode: 'lite', posting: api });
});


/* ---------------------------------------------------------------- achievements
 *
 * A certificate a student uploaded has to live on the account, not in one browser: the CV
 * check reads the catalogue on the server, the profile is shared from the server, and a
 * record that exists only in the tab that made it cannot back either. These three routes are
 * the store: owner-scoped, the same shape the achievements page already draws, with the file
 * kept as a data URL under a cap (the profile photo takes the same route and the same limit).
 *
 * What the server records is the evidence, not a verdict: it never decides that a line is
 * true. The page decides what to show from what is here - a kept file or a link that matched
 * an issuer's address is evidence, a line typed by hand is a claim - so a share page can say
 * which is which without trusting the browser.
 */
const ACHIEVEMENT_TITLE_MAX = 120;
const ACHIEVEMENT_ISSUER_MAX = 80;
const ACHIEVEMENT_LINK_MAX = 500;
const ACHIEVEMENT_FILE_NAME_MAX = 140;
const ACHIEVEMENT_FILE_CHARS_MAX = 420000; // about 315 KB of bytes once base64 is expanded
/* An image does not go in the row: it goes to this layer's media store (state.media, the twin of
   account_media in 058) and the row keeps its id. The cap is that store's own. */
const ACHIEVEMENT_IMAGE_MIME = /^data:image\/(png|jpe?g|webp);base64,/i;
/* A certificate is a document as often as a picture. The same two types the SQL store keeps
   (backend/lib/media.js), served inline and sandboxed by the route below. */
const ACHIEVEMENT_DOC_MIME = /^data:(application\/pdf|text\/plain);base64,/i;
const LITE_MEDIA_MAX_BYTES = 2 * 1024 * 1024;

/* One image, stored once and referenced by a URL the page can put in an <img>. */
function liteStoreMedia(userId, mime, bytes) {
  const state = loadState();
  if (!Array.isArray(state.media)) state.media = [];
  const id = crypto.randomBytes(16).toString('base64url').slice(0, 22);
  state.media.push({ id, user_id: userId, kind: 'achievement', mime, size: bytes.length, data: bytes.toString('base64') });
  saveState();
  return id;
}

function liteDropMedia(id) {
  const state = loadState();
  if (!id || !Array.isArray(state.media)) return;
  state.media = state.media.filter((m) => m.id !== id);
  saveState();
}

/* A date the reader chose, or nothing: the same rule the MySQL route applies, in the same words,
   so a row refused there is refused here for the same reason. */
function liteCleanDate(value, label) {
  if (value === undefined) return undefined;
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) {
    throw new ApiError(400, label + ' has to be a real date, written as YYYY-MM-DD.');
  }
  return raw;
}

function liteCleanHours(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100000) {
    throw new ApiError(400, 'Hours has to be a number of hours, or left empty.');
  }
  return Math.round(n * 10) / 10;
}

function achievementOut(row) {
  return {
    id: row.id,
    title: row.title,
    issuer: row.issuer || '',
    profile_kind: row.profile_kind || null,
    /* the catalogue course this record proves, when the add form named one: the roadmap reads it
       back to tick the plan box for the same course */
    course_id: row.course_id || '',
    finished: row.finished || '',
    completed_on: row.completed_on || '',
    started_on: row.started_on || '',
    ended_on: row.ended_on || '',
    hours: row.hours === null || row.hours === undefined ? null : Number(row.hours),
    repo_url: row.repo_url || '',
    linkedin_url: row.linkedin_url || '',
    evidence_type: row.evidence_type || 'none',
    evidence_url: row.evidence_url || '',
    /* The same three keys the full mode answers with: a kept file says whether the bytes are here
       or at a URL, and an image is at a URL so a read of the rows is not a read of the pictures. */
    file: row.file_name ? {
      name: row.file_name,
      type: row.file_type || '',
      size: Number(row.file_size) || 0,
      kept: !!(row.file_data || row.evidence_media_id),
      url: row.evidence_media_id ? '/api/v1/media/' + row.evidence_media_id : '',
      data: row.evidence_media_id ? '' : (row.file_data || ''),
    } : null,
    created_at: row.created_at || null,
  };
}

/* The account's whole record, and the public slice of it - the same contract the MySQL route
   carries, in the same words: with no parameter this is everything the account holds, and
   `?profile=1` is public only. It used to be the other way round - the parameter chose between two
   buckets - which is why an item added on one surface was invisible on the other. */
router.get('/achievements', requireAuth, (req, res) => {
  const state = loadState();
  const publicOnly = req.query.profile === '1' || req.query.profile === 'public';
  const rows = (state.achievements || []).filter((r) => String(r.user_id) === String(req.user.id)
    && (!publicOnly || Boolean(r.profile_kind)));
  res.json({ success: true, mode: 'lite', scope: publicOnly ? 'public' : 'all', count: rows.length, achievements: rows.map(achievementOut) });
});

router.post('/achievements', requireAuth, (req, res, next) => {
  const body = req.body || {};
  const title = String(body.title || '').trim().slice(0, ACHIEVEMENT_TITLE_MAX);
  if (!title) return next(new ApiError(400, 'An achievement needs a title.'));
  const issuer = String(body.issuer || '').trim().slice(0, ACHIEVEMENT_ISSUER_MAX);
  const kind = body.profile_kind;
  const courseId = String(body.course_id || '').trim().slice(0, 160);
  if (kind != null && kind !== 'achievement' && kind !== 'certificate') {
    return next(new ApiError(400, 'A profile item must be an achievement or a certificate.'));
  }
  const dateFormat = kind ? /^\d{4}(-\d{2})?$/ : /^\d{4}-\d{2}$/;
  const finished = dateFormat.test(String(body.finished || '')) ? String(body.finished) : '';
  const link = String(body.link || body.evidence_url || '').trim().slice(0, ACHIEVEMENT_LINK_MAX);
  if (link && !/^https:\/\/[^\s]+$/i.test(link)) return next(new ApiError(400, 'A verification link has to start with https://.'));
  const file = body.file && typeof body.file === 'object' ? body.file : null;
  let fileRecord = null;
  let mediaId = null;
  if (file && file.name) {
    const data = typeof file.data === 'string' ? file.data : '';
    if (data && (ACHIEVEMENT_IMAGE_MIME.test(data) || ACHIEVEMENT_DOC_MIME.test(data))) {
      /* The certificate itself - a picture or a document - is kept in the media store, up to 2 MB:
         the case that used to lose the whole achievement with a 413. */
      const match = /^data:((?:image|application|text)\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(data);
      const bytes = match ? Buffer.from(match[2], 'base64') : null;
      if (!bytes || !bytes.length || bytes.length > LITE_MEDIA_MAX_BYTES) {
        return next(new ApiError(413, 'That file is too large to keep on the account. Keep a PDF, a text file or an image under 2 MB.'));
      }
      const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
      mediaId = liteStoreMedia(req.user.id, mime, bytes);
      fileRecord = {
        file_name: String(file.name).slice(0, ACHIEVEMENT_FILE_NAME_MAX),
        file_type: mime,
        file_size: bytes.length,
        file_data: '',
      };
    } else {
      if (data && data.length > ACHIEVEMENT_FILE_CHARS_MAX) {
        return next(new ApiError(413, 'That certificate is too large to keep on the account. Use an image under 2 MB, or a file under 300 KB.'));
      }
      if (data && !/^data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(data)) {
        return next(new ApiError(400, 'The certificate has to arrive as a base64 data URL.'));
      }
      fileRecord = {
        file_name: String(file.name).slice(0, ACHIEVEMENT_FILE_NAME_MAX),
        file_type: String(file.type || '').slice(0, 80),
        file_size: Number(file.size) || 0,
        file_data: data || '',
      };
    }
  }
  let completedOn, startedOn, endedOn, hours, repoUrl, linkedinUrl;
  try {
    completedOn = liteCleanDate(body.completed_on, 'The completion date');
    startedOn = liteCleanDate(body.started_on, 'The start date');
    endedOn = liteCleanDate(body.ended_on, 'The end date');
    hours = liteCleanHours(body.hours);
    repoUrl = cleanRepoUrl(body.repo_url);
    linkedinUrl = cleanLinkedInUrl(body.linkedin_url);
  } catch (err) { return next(err); }
  const state = loadState();
  if (!Array.isArray(state.achievements)) state.achievements = [];
  const record = Object.assign({
    id: 'ach-' + (state.seq = Number(state.seq || 1) + 1),
    user_id: req.user.id,
    title,
    issuer,
    finished,
    profile_kind: kind || null,
    course_id: courseId,
    evidence_type: fileRecord && (fileRecord.file_data || mediaId) ? 'file' : (link ? 'link' : 'none'),
    evidence_url: link,
    evidence_media_id: mediaId,
    completed_on: completedOn === undefined ? '' : completedOn,
    started_on: startedOn === undefined ? '' : startedOn,
    ended_on: endedOn === undefined ? '' : endedOn,
    hours: hours === undefined ? null : hours,
    repo_url: repoUrl === undefined ? '' : repoUrl,
    linkedin_url: linkedinUrl === undefined ? '' : linkedinUrl,
    created_at: new Date().toISOString(),
  }, fileRecord || {});
  state.achievements.push(record);
  saveState();
  res.status(201).json({ success: true, mode: 'lite', achievement: achievementOut(record) });
});

/* The same edit the MySQL route offers, against the state file: one field or several, validated the
   same way, and a 404 for an id that is not this account's. */
router.patch('/achievements/:id', requireAuth, (req, res, next) => {
  const body = req.body || {};
  const state = loadState();
  const rows = Array.isArray(state.achievements) ? state.achievements : [];
  const row = rows.find((r) => String(r.id) === String(req.params.id) && String(r.user_id) === String(req.user.id));
  if (!row) return next(new ApiError(404, 'No achievement of yours has that id.'));
  if (body.title === undefined && body.issuer === undefined && body.finished === undefined
      && body.link === undefined && body.profile_kind === undefined
      && body.completed_on === undefined && body.started_on === undefined
      && body.ended_on === undefined && body.hours === undefined
      && body.repo_url === undefined && body.linkedin_url === undefined) {
    return next(new ApiError(400, 'Nothing to change: send a title, issuer, year, link or kind.'));
  }
  if (body.title !== undefined) {
    const title = String(body.title || '').trim().slice(0, ACHIEVEMENT_TITLE_MAX);
    if (!title) return next(new ApiError(400, 'An achievement needs a title.'));
    row.title = title;
  }
  if (body.issuer !== undefined) row.issuer = String(body.issuer || '').trim() || null;
  if (body.finished !== undefined) {
    const raw = String(body.finished || '').trim();
    row.finished = /^\d{4}(-\d{2})?$/.test(raw) ? raw : null;
  }
  if (body.link !== undefined) {
    const link = String(body.link || '').trim().slice(0, 500);
    if (link && !/^https:\/\/[^\s]+$/i.test(link)) return next(new ApiError(400, 'A verification link has to start with https://.'));
    row.evidence_url = link || null;
    row.evidence_type = row.evidence_type === 'file' ? 'file' : (link ? 'link' : 'none');
  }
  if (body.profile_kind !== undefined) {
    const kind = body.profile_kind;
    if (kind !== null && kind !== '' && kind !== 'achievement' && kind !== 'certificate') {
      return next(new ApiError(400, 'A profile item must be an achievement or a certificate.'));
    }
    row.profile_kind = kind || null;
  }
  try {
    for (const [field, label] of [['completed_on', 'The completion date'], ['started_on', 'The start date'], ['ended_on', 'The end date']]) {
      if (body[field] === undefined) continue;
      row[field] = liteCleanDate(body[field], label) || '';
    }
    if (body.hours !== undefined) row.hours = liteCleanHours(body.hours);
    if (body.repo_url !== undefined) row.repo_url = cleanRepoUrl(body.repo_url) || '';
    if (body.linkedin_url !== undefined) row.linkedin_url = cleanLinkedInUrl(body.linkedin_url) || '';
  } catch (err) { return next(err); }
  state.achievements = rows;
  saveState();
  res.json({ success: true, mode: 'lite', achievement: achievementOut(row) });
});

/* The file itself, for the account that owns it - the same route and the same answer as the SQL
   router's, so a page that draws a blob draws it the same way in both modes. */
router.get('/achievements/:id/file', requireAuth, (req, res, next) => {
  const state = loadState();
  const row = (Array.isArray(state.achievements) ? state.achievements : [])
    .find((r) => String(r.id) === String(req.params.id) && String(r.user_id) === String(req.user.id));
  if (!row) return next(new ApiError(404, 'No achievement of yours has that id.'));
  if (row.evidence_media_id) {
    const media = (Array.isArray(state.media) ? state.media : []).find((m) => m.id === row.evidence_media_id);
    if (!media) return next(new ApiError(404, 'That file is no longer on the account.'));
    res.set('Content-Type', media.mime || 'application/octet-stream');
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'private, max-age=60');
    return res.send(Buffer.from(String(media.data || ''), 'base64'));
  }
  const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,(.+)$/i.exec(String(row.file_data || ''));
  if (!match) return next(new ApiError(404, 'That row has no file on the account.'));
  res.set('Content-Type', row.file_type || match[1]);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'private, max-age=60');
  res.send(Buffer.from(match[2], 'base64'));
});

router.delete('/achievements/:id', requireAuth, (req, res, next) => {
  const state = loadState();
  const rows = Array.isArray(state.achievements) ? state.achievements : [];
  const at = rows.findIndex((r) => String(r.id) === String(req.params.id) && String(r.user_id) === String(req.user.id));
  if (at < 0) return next(new ApiError(404, 'No achievement of yours has that id.'));
  const [gone] = rows.splice(at, 1);
  state.achievements = rows;
  saveState();
  /* The picture went with the row that pointed at it; left behind it is an image nothing lists. */
  if (gone && gone.evidence_media_id) liteDropMedia(gone.evidence_media_id);
  res.json({ success: true, mode: 'lite', removed: req.params.id });
});

/* GET /media/:id - the bytes behind an image an account uploaded.
 *
 * PUBLIC ON PURPOSE, exactly like backend/routes/media.api.routes.js in full mode: this is what an
 * <img src> points at, an <img> cannot send an Authorization header, and the 22-character id is
 * the capability. Nothing about the account is served here. */
router.get('/media/:id', (req, res, next) => {
  const state = loadState();
  const row = (Array.isArray(state.media) ? state.media : []).find((m) => m.id === String(req.params.id));
  if (!row || row.kind === roadProof.KIND) return next(new ApiError(404, 'No such image.'));
  /* Public only while the row that carries it is on the student's public profile: a shared link
     keeps its copy of this address, so unpublishing or deleting has to end what it answers. The
     owner's own page reads /achievements/:id/file with its session. */
  let owner = null;
  if (row.kind === 'achievement') {
    owner = (Array.isArray(state.achievements) ? state.achievements : [])
      .find((a) => a.evidence_media_id === row.id);
    if (!owner || !owner.profile_kind) return next(new ApiError(404, 'No such image.'));
  }
  const bytes = Buffer.from(String(row.data || ''), 'base64');
  res.set('Content-Type', row.mime || 'application/octet-stream');
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.set('X-Content-Type-Options', 'nosniff');
  /* A document opens in the tab it was clicked from and is sandboxed, so it cannot run as a page of
     this origin. The same two rules the SQL route applies. */
  if (row.mime === 'application/pdf' || row.mime === 'text/plain') {
    const name = String((owner && owner.file_name) || '').replace(/[^A-Za-z0-9._ -]/g, '').slice(0, 100) || 'certificate';
    res.set('Content-Disposition', 'inline; filename="' + name + '"');
    res.set('Content-Security-Policy', "sandbox; default-src 'none'");
  }
  res.send(bytes);
});

/* ---------------------------------------------------------------- badges
 *
 * GET /badges: what the account has earned, counted from the rows this layer holds. Same route,
 * same keys and same thresholds as backend/routes/badges.api.routes.js in full mode, so a page
 * drawn against one data layer reads the same shape from the other.
 *
 * One badge cannot be earned here and the answer says so rather than hiding it: a verified course
 * completion is a `course_completions` row, and this layer has no store for one. It is answered
 * with 0, which is the truth in lite - the row does not exist - and it becomes earnable the moment
 * the same page runs against MySQL.
 *
 * `at` is the target-th row's own date, exactly as the MySQL route reads it, so an earned badge
 * carries the day the rows reached the threshold and not the day it was first asked about.
 */
function liteBadgeDate(rows, fields) {
  const dates = rows
    .map((row) => {
      for (const field of fields) {
        if (row && row[field]) return String(row[field]);
      }
      return null;
    })
    .filter(Boolean)
    .sort();
  return dates;
}

function liteBadge(key, label, description, tier, target, unit, evidence, rows, fields) {
  const dates = liteBadgeDate(rows, fields);
  const current = rows.length;
  return {
    key, label, description, tier, target, unit,
    current,
    earned: current >= target,
    earnedAt: current >= target ? String(dates[target - 1] || '').slice(0, 10) || null : null,
    evidence,
  };
}

router.get('/badges', requireAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const state = loadState();
  const mine = (rows, field) => (rows || []).filter((row) => String(row[field]) === String(req.user.id));
  const saves = mine(state.saves, 'userId');
  const applications = mine(state.applications, 'user_id');
  const achievements = mine(state.achievements, 'user_id');
  const follows = mine(state.follows, 'userId');
  const prefix = `${req.user.id}::`;
  const roadmapKeys = Object.keys(state.roadmaps || {}).filter((key) => key.indexOf(prefix) === 0);
  const roadmaps = roadmapKeys.map((key) => state.roadmaps[key] || {});
  const finished = roadmaps.filter((record) => roadmapProgress(record.roadmap).percent === 100);
  const liveProfiles = Object.keys(state.profiles || {})
    .map((id) => state.profiles[id])
    .filter((row) => row && String(row.userId) === String(req.user.id) && !row.revokedAt);
  const withEvidence = achievements.filter((row) => (row.evidence_type && row.evidence_type !== 'none')
    && (row.evidence_url || row.file_name));

  const badges = [
    liteBadge('first-save', 'First save', 'Saved a course, internship or job.', 'bronze', 1, 'saved item',
      { table: 'saved_items', column: 'created_at', where: 'user_id = the account' }, saves, ['createdAt', 'created_at']),
    liteBadge('first-application', 'First application', 'Applied to one opportunity.', 'bronze', 1, 'application',
      { table: 'applications', column: 'submitted_at', where: 'user_id = the account' }, applications, ['submitted_at']),
    liteBadge('five-applications', 'In the running', 'Applied to five opportunities.', 'silver', 5, 'applications',
      { table: 'applications', column: 'submitted_at', where: 'user_id = the account' }, applications, ['submitted_at']),
    liteBadge('plan-started', 'Plan started', 'Saved a roadmap for a track.', 'bronze', 1, 'roadmap',
      { table: 'user_roadmaps', column: 'created_at', where: 'user_id = the account' }, roadmaps, ['updatedAt']),
    liteBadge('plan-completed', 'Plan finished', 'Finished every box on a saved roadmap.', 'gold', 1, 'finished roadmap',
      { table: 'user_roadmaps', column: 'updated_at', where: 'user_id = the account, payload done = payload boxes' },
      finished, ['updatedAt']),
    liteBadge('course-verified', 'Course verified', 'Recorded a course completion that was verified.', 'silver', 1, 'verified course',
      { table: 'course_completions', column: 'created_at', where: "user_id = the account AND status = 'verified'" }, [], []),
    liteBadge('achievement-recorded', 'On the record', 'Added an achievement or a certificate.', 'bronze', 1, 'achievement',
      { table: 'student_achievements', column: 'created_at', where: 'account_id = the account' }, achievements, ['created_at']),
    liteBadge('achievement-evidence', 'Proof kept', 'Three achievements with evidence attached.', 'gold', 3, 'achievements with evidence',
      { table: 'student_achievements', column: 'created_at', where: "account_id = the account AND evidence_type <> 'none' AND (evidence_url <> '' OR file_name IS NOT NULL)" },
      withEvidence, ['created_at']),
    liteBadge('profile-published', 'Profile published', 'Published a profile link a company can open.', 'silver', 1, 'published profile',
      { table: 'profile_publications', column: 'published_at', where: 'account_id = the account AND revoked_at IS NULL' }, liveProfiles, ['publishedAt']),
    liteBadge('follows-three', 'Following', 'Followed three providers, tracks or companies.', 'bronze', 3, 'follows',
      { table: 'follows', column: 'created_at', where: 'user_id = the account' }, follows, ['createdAt']),
  ];
  res.json({
    success: true,
    mode: 'lite',
    accountId: req.user.id,
    earned: badges.filter((b) => b.earned).length,
    total: badges.length,
    badges,
    computedAt: new Date().toISOString(),
  });
});

/* ---------------------------------------------------------------- employer seats (lite)
 *
 * The twin of backend/routes/employers.api.routes.js and migration 056. Same paths, same bodies,
 * same refusals, and the same role table: what a role may do is read from
 * backend/lib/employer-membership.js here too, so the browser walk and the MySQL stack cannot
 * disagree about what a screener is allowed to do.
 *
 * The rows live in the lite state file the way the MySQL rows live in employer_members and
 * employer_invitations: one row per seat (member_user_id is unique, one company per account) and
 * one row per invitation, keyed by the hash of its token.
 */
const EMPLOYER_SEATS = require('../lib/employer-membership');
const SEAT_INVITE_DAYS = 7;
const seatHash = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

/* Which company this account works for. An employer account with no seat row is its own company
   and its own owner, which is what the SQL resolver answers for an account created since 056. */
function seatOf(user) {
  if (!user) return null;
  const s = loadState();
  const any = (s.members || []).find((m) => String(m.member_user_id) === String(user.id));
  const row = any && any.status === 'active' ? any : null;
  if (row) return { companyId: row.employer_user_id, role: row.role, permissions: EMPLOYER_SEATS.permissionsOf(row.role) };
  /* A seat that was removed is the answer, and the answer is no company: the same rule as
     backend/lib/employer-membership.js, so the two layers cannot disagree about a removed person. */
  if (any) return null;
  if (user.role === 'employer') return { companyId: user.id, role: 'owner', permissions: EMPLOYER_SEATS.permissionsOf('owner') };
  if (user.role === 'admin') {
    return { companyId: user.id, role: 'admin', permissions: EMPLOYER_SEATS.ROLE_NAMES.flatMap((n) => EMPLOYER_SEATS.permissionsOf(n)) };
  }
  return null;
}

function seatRefusal(seat, permission) {
  if (seat && seat.permissions.includes(permission)) return null;
  const label = (EMPLOYER_SEATS.ROLES[seat && seat.role] || {}).label || 'Seat';
  return new ApiError(403, `A ${String(label).toLowerCase()} seat cannot do this: ${EMPLOYER_SEATS.PERMISSION_WORDS[permission] || permission}.`);
}

/* The company's display name: the organisation the account publishes under, newest posting first.
   The account's full_name is the person who registered it, and printing that as the company told an
   invitee they were joining a human being. Null when the account has published nothing - the page
   then leaves the company row out instead of inventing one. */
function companyNameFor(companyId) {
  const posts = (loadState().postings || [])
    .filter((p) => String(p.employer_user_id) === String(companyId) && String(p.org || '').trim())
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return posts.length ? String(posts[0].org).trim() : null;
}

function inviterNameFor(accountId) {
  if (!accountId) return null;
  const row = loadState().users.find((u) => String(u.id) === String(accountId));
  return row ? (row.full_name || null) : null;
}

/* The company the employer queries below act for. Defined here and used by the posting and
   applicant handlers above: one answer to "whose rows are these", never the caller's own id. */
function companyIdOf(user) {
  const seat = seatOf(user);
  return seat ? seat.companyId : user.id;
}

function liteSeatCounts(companyId) {
  const s = loadState();
  const members = (s.members || []).filter((m) => String(m.employer_user_id) === String(companyId) && m.status === 'active');
  const openInvites = (s.invitations || []).filter((i) => String(i.employer_user_id) === String(companyId)
    && !i.accepted_at && !i.revoked_at && new Date(i.expires_at).getTime() > Date.now());
  const postings = (s.postings || []).filter((p) => String(p.employer_user_id) === String(companyId));
  const postingIds = new Set(postings.map((p) => String(p.posting_id)));
  const waiting = (s.applications || []).filter((a) => postingIds.has(String(a.target_id)) && (a.status === 'submitted' || a.status === 'in_review'));
  return {
    members: members.length,
    invitations: openInvites.length,
    postings: postings.length,
    waiting: waiting.length,
    sources: {
      members: 'the seats on this company\'s team that are active',
      invitations: 'the ones sent that have not been answered yet',
      postings: 'the ones this company has published',
      waiting: 'the applications to those postings that are waiting on a reply',
    },
    countedAt: new Date().toISOString(),
  };
}

function liteSeatPayload(seat) {
  const role = EMPLOYER_SEATS.ROLES[seat.role] || null;
  return {
    company: { id: seat.companyId, name: companyNameFor(seat.companyId) },
    role: seat.role,
    roleLabel: role ? role.label : seat.role,
    summary: role ? role.summary : null,
    permissions: seat.permissions,
    permissionsInWords: seat.permissions.map((p) => EMPLOYER_SEATS.PERMISSION_WORDS[p] || p),
    roles: EMPLOYER_SEATS.roleCatalogue(),
  };
}

router.get('/employers/me', requireAuth, (req, res, next) => {
  const seat = seatOf(req.user);
  if (!seat) return next(new ApiError(403, 'This account does not work for a company.'));
  res.json({ success: true, mode: 'lite', ...liteSeatPayload(seat), counts: liteSeatCounts(seat.companyId) });
});

router.get('/employers/team', requireAuth, (req, res, next) => {
  const seat = seatOf(req.user);
  if (!seat) return next(new ApiError(403, 'This account does not work for a company.'));
  const refused = seatRefusal(seat, 'company.read');
  if (refused) return next(refused);
  const s = loadState();
  s.members = s.members || [];
  /* The account that owns the company is an owner seat even before a row was written for it: the
     same fallback seatOf() applies, made visible in the list so the screen never shows a team of
     one empty table. */
  const owner = s.users.find((u) => String(u.id) === String(seat.companyId));
  const hasOwnerRow = s.members.some((m) => String(m.employer_user_id) === String(seat.companyId) && String(m.member_user_id) === String(seat.companyId));
  if (owner && !hasOwnerRow) {
    s.members.push({
      id: nextId(), employer_user_id: seat.companyId, member_user_id: seat.companyId, role: 'owner',
      status: 'active', invited_by: null, joined_at: owner.created_at || new Date().toISOString(),
      removed_at: null, removed_by: null,
    });
    saveState();
  }
  const rows = s.members.filter((m) => String(m.employer_user_id) === String(seat.companyId));
  const members = rows.map((m) => {
    const account = s.users.find((u) => String(u.id) === String(m.member_user_id)) || {};
    const postings = (s.postings || []).filter((p) => String(p.employer_user_id) === String(seat.companyId) && String(p.created_by_user_id) === String(m.member_user_id)).length;
    const decisions = (s.applications || []).filter((a) => String(a.decided_by) === String(m.member_user_id)
      && (s.postings || []).some((p) => String(p.posting_id) === String(a.target_id) && String(p.employer_user_id) === String(seat.companyId))).length;
    return {
      id: m.id,
      accountId: m.member_user_id,
      name: account.full_name || null,
      email: account.email || null,
      role: m.role,
      roleLabel: (EMPLOYER_SEATS.ROLES[m.role] || {}).label || m.role,
      status: m.status,
      joinedAt: m.joined_at,
      removedAt: m.removed_at || null,
      postings,
      decisions,
      isYou: String(m.member_user_id) === String(req.user.id),
    };
  }).sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : String(a.joinedAt).localeCompare(String(b.joinedAt))));
  const invitations = (s.invitations || [])
    .filter((i) => String(i.employer_user_id) === String(seat.companyId))
    .map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      roleLabel: (EMPLOYER_SEATS.ROLES[i.role] || {}).label || i.role,
      createdAt: i.created_at,
      expiresAt: i.expires_at,
      state: i.accepted_at ? 'accepted' : (i.revoked_at ? 'revoked' : (new Date(i.expires_at).getTime() < Date.now() ? 'expired' : 'open')),
    }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({
    success: true,
    mode: 'lite',
    ...liteSeatPayload(seat),
    counts: liteSeatCounts(seat.companyId),
    members,
    invitations,
  });
});

router.post('/employers/invitations', requireAuth, (req, res, next) => {
  const seat = seatOf(req.user);
  if (!seat) return next(new ApiError(403, 'This account does not work for a company.'));
  const refused = seatRefusal(seat, 'team.manage');
  if (refused) return next(refused);
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  const role = String(body.role || 'screener').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return next(new ApiError(400, 'A valid email address is required.'));
  if (!EMPLOYER_SEATS.isRole(role)) return next(new ApiError(400, `role must be one of ${EMPLOYER_SEATS.ROLE_NAMES.join(', ')}`));
  const s = loadState();
  const seated = (s.members || []).some((m) => String(m.employer_user_id) === String(seat.companyId) && m.status === 'active'
    && String(((s.users.find((u) => String(u.id) === String(m.member_user_id)) || {}).email || '')).toLowerCase() === email);
  if (seated) return next(new ApiError(409, 'That address already has a seat on this account.'));
  s.invitations = s.invitations || [];
  s.invitations.forEach((i) => {
    if (String(i.employer_user_id) === String(seat.companyId) && String(i.email).toLowerCase() === email && !i.accepted_at && !i.revoked_at) {
      i.revoked_at = new Date().toISOString();
    }
  });
  const token = crypto.randomBytes(24).toString('hex');
  const row = {
    id: nextId(),
    employer_user_id: seat.companyId,
    email,
    role,
    token_hash: seatHash(token),
    invited_by: req.user.id,
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + SEAT_INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    accepted_at: null,
    accepted_by: null,
    revoked_at: null,
  };
  s.invitations.push(row);
  saveState();
  res.status(201).json({
    success: true,
    mode: 'lite',
    invitation: { id: row.id, email, role, roleLabel: (EMPLOYER_SEATS.ROLES[role] || {}).label || role, expiresAt: row.expires_at },
    acceptUrl: `/pages/invite.html?token=${token}`,
    note: 'This link is shown once. Send it to the person; it works once and expires in 7 days.',
  });
});

/* The same read as the MySQL route: who invited this link, for which address, and why it cannot be
   used when it cannot. Nothing here changes state. */
router.get('/invitations/open', (req, res, next) => {
  const token = String((req.query || {}).token || '').trim();
  if (!token) return next(new ApiError(400, 'An invitation token is required.'));
  const s = loadState();
  const row = (s.invitations || []).find((i) => i.token_hash === seatHash(token));
  if (!row) return next(new ApiError(404, 'No invitation matches this link. Ask the company to send you a new one.'));
  if (row.accepted_at) return next(new ApiError(410, 'This invitation has already been used. If that was you, sign in; if it was not, ask the company for a new link.', { code: 'INVITATION_GONE' }));
  if (row.revoked_at) return next(new ApiError(410, 'The company cancelled this invitation. Ask them to send you a new one.', { code: 'INVITATION_GONE' }));
  if (new Date(row.expires_at).getTime() < Date.now()) return next(new ApiError(410, 'This invitation has expired. Ask the company to send you a new one.', { code: 'INVITATION_GONE' }));
  const company = companyNameFor(row.employer_user_id);
  res.json({
    success: true,
    mode: 'lite',
    invitation: {
      email: row.email,
      role: row.role,
      roleLabel: (EMPLOYER_SEATS.ROLES[row.role] || {}).label || row.role,
      summary: (EMPLOYER_SEATS.ROLES[row.role] || {}).summary || null,
      expiresAt: row.expires_at,
      company: company ? { id: row.employer_user_id, name: company } : null,
      invitedBy: inviterNameFor(row.invited_by),
    },
  });
});

router.post('/invitations/accept', optionalAuth, (req, res, next) => {
  const body = req.body || {};
  const token = String(body.token || '').trim();
  if (!token) return next(new ApiError(400, 'An invitation token is required.'));
  const s = loadState();
  s.invitations = s.invitations || [];
  const invitation = s.invitations.find((i) => i.token_hash === seatHash(token)
    && !i.accepted_at && !i.revoked_at && new Date(i.expires_at).getTime() > Date.now());
  if (!invitation) {
    return next(new ApiError(404, 'This invitation is not open: it was used, revoked or has expired. Ask the company for a new one.'));
  }
  const email = String(invitation.email).trim().toLowerCase();
  let accountId = null;
  let created = false;
  if (req.user) {
    const mine = String(req.user.email || '').trim().toLowerCase();
    if (mine !== email) {
      return next(new ApiError(403, `This invitation is for ${email}. Sign in as that account, or open the link in a browser where you are not signed in to set that account up.`));
    }
    accountId = req.user.id;
  } else {
    const name = String(body.name || '').trim();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!name) return next(new ApiError(400, 'Your name is required.'));
    if (password.length < 8) return next(new ApiError(400, 'Password must be at least 8 characters.'));
    const existing = s.users.find((u) => String(u.email || '').toLowerCase() === email);
    if (existing) return next(new ApiError(409, 'An account with this email already exists. Sign in and open the link again.'));
    accountId = nextId();
    s.users.push({
      id: accountId,
      uuid: crypto.randomUUID(),
      email,
      full_name: name,
      password_hash: bcrypt.hashSync(password, 10),
      role: 'employer',
      faculty: null,
      department: null,
      country: body.country || null,
      avatar_url: null,
      bio: null,
      email_verified: 1,
      scopes: [],
      status: 'active',
      created_at: new Date().toISOString(),
      last_login_at: null,
    });
    created = true;
  }
  s.members = s.members || [];
  const held = s.members.find((m) => String(m.member_user_id) === String(accountId));
  if (held && held.status === 'active' && String(held.employer_user_id) !== String(invitation.employer_user_id)) {
    return next(new ApiError(409, 'This account already works for another company. One account belongs to one company.'));
  }
  if (held && held.status === 'active') {
    invitation.accepted_at = new Date().toISOString();
    invitation.accepted_by = accountId;
    saveState();
    const sameCompany = companyNameFor(invitation.employer_user_id);
    return res.json({ success: true, mode: 'lite', joined: true, alreadyMember: true, company: sameCompany ? { id: invitation.employer_user_id, name: sameCompany } : null, invitedBy: inviterNameFor(invitation.invited_by), role: held.role, created: false });
  }
  if (held) {
    held.status = 'active';
    held.role = invitation.role;
    held.employer_user_id = invitation.employer_user_id;
    held.joined_at = new Date().toISOString();
    held.removed_at = null;
    held.removed_by = null;
    held.invited_by = invitation.invited_by;
  } else {
    s.members.push({
      id: nextId(),
      employer_user_id: invitation.employer_user_id,
      member_user_id: accountId,
      role: invitation.role,
      status: 'active',
      invited_by: invitation.invited_by,
      joined_at: new Date().toISOString(),
      removed_at: null,
      removed_by: null,
    });
  }
  invitation.accepted_at = new Date().toISOString();
  invitation.accepted_by = accountId;
  saveState();
  const joinedCompany = companyNameFor(invitation.employer_user_id);
  res.status(created ? 201 : 200).json({
    success: true,
    mode: 'lite',
    joined: true,
    created,
    company: joinedCompany ? { id: invitation.employer_user_id, name: joinedCompany } : null,
    invitedBy: inviterNameFor(invitation.invited_by),
    role: invitation.role,
    roleLabel: (EMPLOYER_SEATS.ROLES[invitation.role] || {}).label || invitation.role,
    signInRequired: created,
  });
});

router.delete('/employers/invitations/:id', requireAuth, (req, res, next) => {
  const seat = seatOf(req.user);
  if (!seat) return next(new ApiError(403, 'This account does not work for a company.'));
  const refused = seatRefusal(seat, 'team.manage');
  if (refused) return next(refused);
  const s = loadState();
  const row = (s.invitations || []).find((i) => String(i.id) === String(req.params.id) && String(i.employer_user_id) === String(seat.companyId));
  if (!row) return next(new ApiError(404, 'No invitation with that id.'));
  if (row.accepted_at) return next(new ApiError(409, 'That invitation was already taken up. Remove the seat instead.'));
  row.revoked_at = row.revoked_at || new Date().toISOString();
  saveState();
  res.json({ success: true, mode: 'lite', revoked: row.id });
});

router.patch('/employers/team/:id', requireAuth, (req, res, next) => {
  const seat = seatOf(req.user);
  if (!seat) return next(new ApiError(403, 'This account does not work for a company.'));
  const refused = seatRefusal(seat, 'team.manage');
  if (refused) return next(refused);
  const role = String((req.body || {}).role || '').trim().toLowerCase();
  if (!EMPLOYER_SEATS.isRole(role)) return next(new ApiError(400, `role must be one of ${EMPLOYER_SEATS.ROLE_NAMES.join(', ')}`));
  const s = loadState();
  const member = (s.members || []).find((m) => String(m.id) === String(req.params.id)
    && String(m.employer_user_id) === String(seat.companyId) && m.status === 'active');
  if (!member) return next(new ApiError(404, 'No seat with that id on this account.'));
  if (member.role === role) {
    return res.json({ success: true, mode: 'lite', unchanged: true, member: { id: member.id, role } });
  }
  const owners = s.members.filter((m) => String(m.employer_user_id) === String(seat.companyId) && m.status === 'active' && m.role === 'owner');
  if (member.role === 'owner' && role !== 'owner' && owners.length <= 1) {
    return next(new ApiError(409, 'This is the only owner. Give someone else the owner role first.'));
  }
  member.role = role;
  member.updated_at = new Date().toISOString();
  saveState();
  res.json({ success: true, mode: 'lite', member: { id: member.id, role, roleLabel: (EMPLOYER_SEATS.ROLES[role] || {}).label || role } });
});

router.delete('/employers/team/:id', requireAuth, (req, res, next) => {
  const seat = seatOf(req.user);
  if (!seat) return next(new ApiError(403, 'This account does not work for a company.'));
  const refused = seatRefusal(seat, 'team.manage');
  if (refused) return next(refused);
  const s = loadState();
  const member = (s.members || []).find((m) => String(m.id) === String(req.params.id)
    && String(m.employer_user_id) === String(seat.companyId) && m.status === 'active');
  if (!member) return next(new ApiError(404, 'No seat with that id on this account.'));
  if (String(member.member_user_id) === String(req.user.id)) {
    return next(new ApiError(409, 'You cannot remove your own seat. Ask another owner to do it.'));
  }
  const owners = s.members.filter((m) => String(m.employer_user_id) === String(seat.companyId) && m.status === 'active' && m.role === 'owner');
  if (member.role === 'owner' && owners.length <= 1) {
    return next(new ApiError(409, 'This is the only owner. Give someone else the owner role first.'));
  }
  const keptPostings = (s.postings || []).filter((p) => String(p.employer_user_id) === String(seat.companyId) && String(p.created_by_user_id) === String(member.member_user_id)).length;
  const keptDecisions = (s.applications || []).filter((a) => String(a.decided_by) === String(member.member_user_id)
    && (s.postings || []).some((p) => String(p.posting_id) === String(a.target_id) && String(p.employer_user_id) === String(seat.companyId))).length;
  member.status = 'removed';
  member.removed_at = new Date().toISOString();
  member.removed_by = req.user.id;
  saveState();
  res.json({
    success: true,
    mode: 'lite',
    removed: member.id,
    kept: { postings: keptPostings, decisions: keptDecisions },
    note: 'Their postings and decisions stay with the account. The seat stops working immediately; the rows keep their name.',
  });
});

/* The rows an administrator retired, by the id each file names a row by: the decision lives in the
   state file here, and app.js reads it to filter the two catalogue files in front of the static
   handler (the pages load ../data/<file>.json as files, not through this router). */
function hiddenCatalogueIds(name) {
  const st = loadState();
  if (name === 'courses-catalog.json') {
    return new Set(Object.keys(st.courseVisibility || {})
      .filter((id) => st.courseVisibility[id] && st.courseVisibility[id].visibility === 'hidden'));
  }
  if (name === 'opportunities.json') {
    return new Set(Object.keys(st.internshipVisibility || {})
      .filter((id) => st.internshipVisibility[id] && st.internshipVisibility[id].visibility === 'hidden'));
  }
  return new Set(Object.keys(st.jobVisibility || {})
    .filter((id) => st.jobVisibility[id] && st.jobVisibility[id].visibility === 'hidden'));
}

/* A link preview in lite mode: the same route, the same guard, the same cache.
 *
 * The full mode's route is backend/routes/link-preview.api.routes.js and this is its twin, not a stub:
 * nothing about reading a page needs a database, so answering 501 here would be a mode that refuses
 * work it can do. Both call the same module, so the two modes cannot disagree about which addresses
 * may be fetched. */
router.get('/link-preview', requireAuth, asyncHandler(async (req, res) => {
  const raw = String(req.query.url || '').trim();
  if (!raw) throw new http.ApiError(400, 'A link preview needs a URL.', { code: 'URL_REQUIRED' });
  const hit = linkPreview.cached(raw);
  if (hit) return res.json({ card: hit });
  const out = await linkPreview.fetchPreview(raw);
  if (out.card) {
    linkPreview.remember(raw, out.card);
    return res.json({ card: out.card });
  }
  return res.status(200).json({ card: null, reason: out.failure || 'NOTHING_TO_SHOW' });
}));

/* The filtered file itself, for this router's own /data/:file answer. */
function shippedCatalogueFile(name) {
  return catalogueFiles.filterCatalogueFile(name, hiddenCatalogueIds(String(name)));
}

module.exports = { router, roleForToken, shippedCatalogueFile, hiddenCatalogueIds, approvedPostings };
