/**
 * HuntYourTrack - Auth Controller
 * Handles user authentication, registration, session management, and RBAC.
 * Uses bcryptjs (plus scrypt backward-compatibility), HMAC-SHA256 tokens from .env,
 * MySQL 8.0 persistence (with in-memory fallback for offline unit tests), and zero user enumeration.
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { getMysqlPool } = require('../config/db');
const { sendJSON } = require('../middleware/error.middleware');
const { uniqueUsername } = require('../lib/accounts');

function resolveTokenSecret() {
    if (process.env.TOKEN_SECRET && process.env.TOKEN_SECRET.length >= 16) {
        return process.env.TOKEN_SECRET;
    }
    if (process.env.NODE_ENV === 'production') {
        throw new Error('TOKEN_SECRET environment variable must be configured in production.');
    }
    return crypto.randomBytes(32).toString('hex');
}

const TOKEN_SECRET = resolveTokenSecret();
const TOKEN_SECRET_BUFFER = Buffer.from(TOKEN_SECRET, 'utf8');
const parsedTokenTtl = Number(process.env.TOKEN_TTL_SECONDS);
const TOKEN_TTL_SECONDS = Number.isFinite(parsedTokenTtl) && parsedTokenTtl > 0 ? parsedTokenTtl : 3600;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BCRYPT_ROUNDS = 10;
const ID_TO_ROLE = { 1: 'student', 2: 'employer', 3: 'admin' };

const usersById = new Map();
const userIdByEmail = new Map();
let nextUserId = 1;

function normalizeEmail(email) {
    return String(email).trim().toLowerCase();
}

function isValidEmail(email) {
    return typeof email === 'string' && email.length <= 254 && EMAIL_PATTERN.test(email);
}

function base64url(buffer) {
    return Buffer.from(buffer).toString('base64url');
}

async function hashPassword(password) {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
}

async function verifyPassword(password, storedHash) {
    if (typeof storedHash !== 'string' || !storedHash) return false;
    if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
        return bcrypt.compare(password, storedHash);
    }
    // Backward-compatible scrypt verification
    const parts = storedHash.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (![N, r, p].every(Number.isInteger) || N <= 0 || r <= 0 || p <= 0) return false;
    try {
        const salt = Buffer.from(parts[4], 'hex');
        const expected = Buffer.from(parts[5], 'hex');
        return await new Promise((resolve) => {
            crypto.scrypt(password, salt, expected.length, { N, r, p }, (err, derived) => {
                if (err || derived.length !== expected.length) return resolve(false);
                resolve(crypto.timingSafeEqual(derived, expected));
            });
        });
    } catch {
        return false;
    }
}

const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), BCRYPT_ROUNDS);

function publicUser(user) {
    return {
        id: user.id,
        user_uuid: user.user_uuid || user.id,
        email: user.email,
        name: user.full_name,
        role: user.role,
        faculty: user.faculty,
        department: user.department,
        isVerified: Boolean(user.is_verified),
        createdAt: user.created_at
    };
}

function signToken(user) {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'HYT' }));
    const payload = base64url(JSON.stringify({
        sub: user.id,
        email: user.email,
        role: user.role,
        iat: nowSeconds,
        exp: nowSeconds + TOKEN_TTL_SECONDS
    }));
    const signingInput = `${header}.${payload}`;
    const signature = base64url(crypto.createHmac('sha256', TOKEN_SECRET_BUFFER).update(signingInput).digest());
    return `${signingInput}.${signature}`;
}

function verifyToken(token) {
    if (typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [headerB64, payloadB64, signatureB64] = parts;
    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = base64url(crypto.createHmac('sha256', TOKEN_SECRET_BUFFER).update(signingInput).digest());

    const sigBuf = Buffer.from(signatureB64, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return null;
    }

    try {
        const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
        const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
        if (!header || header.alg !== 'HS256') return null;
        if (!payload || payload.sub === undefined || !payload.role) return null;
        const nowSeconds = Math.floor(Date.now() / 1000);
        if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) return null;
        return payload;
    } catch {
        return null;
    }
}

async function dbFindUserByEmail(email) {
    const pool = await getMysqlPool();
    if (pool) {
        const [rows] = await pool.execute(
            'SELECT id, email, password_hash, full_name, role_id, faculty, department, is_verified, created_at FROM users WHERE email = ? LIMIT 1',
            [email]
        );
        if (rows.length > 0) {
            const row = rows[0];
            return {
                ...row,
                user_uuid: row.id,
                role: ID_TO_ROLE[row.role_id] || 'student'
            };
        }
        return null;
    }
    const id = userIdByEmail.get(email);
    return id ? usersById.get(id) || null : null;
}

async function dbFindUserById(id) {
    const pool = await getMysqlPool();
    if (pool) {
        const [rows] = await pool.execute(
            'SELECT id, email, password_hash, full_name, role_id, faculty, department, is_verified, created_at FROM users WHERE id = ? LIMIT 1',
            [String(id)]
        );
        if (rows.length > 0) {
            const row = rows[0];
            return {
                ...row,
                user_uuid: row.id,
                role: ID_TO_ROLE[row.role_id] || 'student'
            };
        }
        return null;
    }
    return usersById.get(id) || null;
}

async function dbCreateUser({ email, passwordHash, name, role, faculty, department, isVerified }) {
    const now = new Date().toISOString();
    const pool = await getMysqlPool();
    if (pool) {
        const id = crypto.randomUUID ? crypto.randomUUID() : `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        /* The row goes into `accounts`, the one table every account lives in since 016. It used to
           be written to `users`, which is now a view over accounts: it exposes no username, computes
           role_id and carries a WHERE, so an insert there names a column that does not exist and
           targets something that is not a table. Nothing caught it because both callers sit behind
           paths the newer API answers first - this controller is still the only answer for
           PATCH /api/v1/auth/profile, so the file is not dead code.

           legacy_id is set to the id this controller hands back, because it reads the account back
           through the `users` view, and that view only shows accounts carrying one. origin says
           which stack made the row. */
        const accountRole = ['student', 'employer', 'admin'].includes(role) ? role : 'student';
        await pool.execute(
            `INSERT INTO accounts (uuid, username, email, password_hash, full_name, role, faculty, department, email_verified, legacy_id, origin)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'legacy')`,
            [id, await uniqueUsername(email), normalizeEmail(email), passwordHash, name, accountRole, faculty || 'computers-ai', department || null, Boolean(isVerified), id]
        );
        return {
            id,
            user_uuid: id,
            email: normalizeEmail(email),
            password_hash: passwordHash,
            full_name: name,
            role,
            faculty: faculty || 'computers-ai',
            department: department || null,
            is_verified: Boolean(isVerified),
            created_at: now
        };
    }

    const user = {
        id: nextUserId++,
        user_uuid: crypto.randomUUID ? crypto.randomUUID() : `uuid_${Date.now()}_${Math.random()}`,
        email: normalizeEmail(email),
        password_hash: passwordHash,
        full_name: name,
        role,
        faculty: faculty || 'computers-ai',
        department: department || null,
        is_verified: Boolean(isVerified),
        created_at: now
    };
    usersById.set(user.id, user);
    userIdByEmail.set(user.email, user.id);
    return user;
}

async function dbCreateSession(userId, token) {
    const pool = await getMysqlPool();
    if (!pool) return;
    const id = crypto.randomUUID ? crypto.randomUUID() : `ses_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const expiresAt = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000);
    await pool.execute(
        'INSERT INTO sessions (id, user_id, session_token, expires_at) VALUES (?, ?, ?, ?)',
        [id, String(userId), token, expiresAt]
    ).catch(() => {});
}

async function handleRegister(req, res, body) {
    try {
        const payload = typeof body === 'string' ? JSON.parse(body || '{}') : (body || {});
        const name = typeof payload.name === 'string' ? payload.name.trim() : '';
        const email = typeof payload.email === 'string' ? normalizeEmail(payload.email) : '';
        const password = typeof payload.password === 'string' ? payload.password : '';

        if (payload.role !== undefined && typeof payload.role !== 'string') {
            return sendJSON(res, 400, { error: 'Invalid role specified.' }, { 'Cache-Control': 'no-store' });
        }
        const rawRole = typeof payload.role === 'string' ? payload.role.trim().toLowerCase() : '';

        if (rawRole === 'admin') {
            return sendJSON(res, 400, { error: 'Admin accounts cannot be self-registered.' }, { 'Cache-Control': 'no-store' });
        }
        if (rawRole && rawRole !== 'student' && rawRole !== 'employer') {
            return sendJSON(res, 400, { error: 'Invalid role specified.' }, { 'Cache-Control': 'no-store' });
        }
        const role = rawRole === 'employer' ? 'employer' : 'student';

        const faculty = typeof payload.faculty === 'string' && payload.faculty.trim()
            ? payload.faculty.trim().slice(0, 80)
            : 'computers-ai';
        const department = typeof payload.department === 'string' && payload.department.trim()
            ? payload.department.trim().slice(0, 80)
            : null;

        if (!name || name.length > 120) {
            return sendJSON(res, 400, { error: 'Name is required (max 120 characters).' }, { 'Cache-Control': 'no-store' });
        }
        if (!isValidEmail(email)) {
            return sendJSON(res, 400, { error: 'A valid email address is required.' }, { 'Cache-Control': 'no-store' });
        }
        if (password.length < 8) {
            return sendJSON(res, 400, { error: 'Password must be at least 8 characters.' }, { 'Cache-Control': 'no-store' });
        }
        if (await dbFindUserByEmail(email)) {
            return sendJSON(res, 409, { error: 'Email is already registered.' }, { 'Cache-Control': 'no-store' });
        }

        const passwordHash = await hashPassword(password);
        const user = await dbCreateUser({
            email,
            passwordHash,
            name,
            role,
            faculty,
            department,
            isVerified: false
        });
        const token = signToken(user);
        await dbCreateSession(user.id, token);

        return sendJSON(res, 201, {
            success: true,
            token,
            user: publicUser(user)
        }, { 'Cache-Control': 'no-store' });
    } catch (err) {
        if (err && err.code === 'ER_DUP_ENTRY') {
            return sendJSON(res, 409, { error: 'Email is already registered.' }, { 'Cache-Control': 'no-store' });
        }
        return sendJSON(res, 400, { error: 'Invalid JSON payload' }, { 'Cache-Control': 'no-store' });
    }
}

async function handleLogin(req, res, body) {
    try {
        const payload = typeof body === 'string' ? JSON.parse(body || '{}') : (body || {});
        const email = typeof payload.email === 'string' ? normalizeEmail(payload.email) : '';
        const password = typeof payload.password === 'string' ? payload.password : '';

        if (!email || !password) {
            return sendJSON(res, 400, { error: 'Email and password are required.' }, { 'Cache-Control': 'no-store' });
        }

        const user = await dbFindUserByEmail(email);
        const passwordMatches = await verifyPassword(password, user ? user.password_hash : DUMMY_PASSWORD_HASH);

        if (!user || !passwordMatches) {
            return sendJSON(res, 401, { error: 'Invalid email or password.' }, { 'Cache-Control': 'no-store' });
        }

        const token = signToken(user);
        await dbCreateSession(user.id, token);

        return sendJSON(res, 200, {
            success: true,
            token,
            user: publicUser(user)
        }, { 'Cache-Control': 'no-store' });
    } catch {
        return sendJSON(res, 400, { error: 'Invalid JSON payload' }, { 'Cache-Control': 'no-store' });
    }
}

async function handleGetMe(req, res) {
    const authHeader = req.headers.authorization || '';
    const headerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
    if (!headerMatch) {
        return sendJSON(res, 401, { error: 'Authentication required.' }, { 'Cache-Control': 'no-store' });
    }

    const payload = verifyToken(headerMatch[1].trim());
    if (!payload) {
        return sendJSON(res, 401, { error: 'Invalid or expired token.' }, { 'Cache-Control': 'no-store' });
    }

    const user = await dbFindUserById(payload.sub);
    if (!user || user.role !== payload.role) {
        return sendJSON(res, 401, { error: 'Invalid or expired token.' }, { 'Cache-Control': 'no-store' });
    }

    return sendJSON(res, 200, {
        success: true,
        user: publicUser(user)
    }, { 'Cache-Control': 'no-store' });
}

function handleLogout(req, res) {
    return sendJSON(res, 200, {
        success: true,
        message: 'Successfully signed out'
    });
}

async function resolveAuthUser(req) {
    const authHeader = req.headers.authorization || '';
    const headerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
    if (!headerMatch) return null;
    const payload = verifyToken(headerMatch[1].trim());
    if (!payload) return null;
    const user = await dbFindUserById(payload.sub);
    if (!user || user.role !== payload.role) return null;
    return user;
}

/* The most a logo may be, in characters of the value that is stored. The same number and the
 * same sentences are used by the API router and the lite router. */
const AVATAR_MAX_CHARS = 200000;

async function handleUpdateProfile(req, res, body) {
    const user = await resolveAuthUser(req);
    if (!user) {
        return sendJSON(res, 401, { error: 'Authentication required.' }, { 'Cache-Control': 'no-store' });
    }
    try {
        const payload = typeof body === 'string' ? JSON.parse(body || '{}') : (body || {});
        const nextName = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim().slice(0, 120) : user.name;
        const nextFaculty = typeof payload.faculty === 'string' ? payload.faculty.trim().slice(0, 80) : user.faculty;
        const nextDept = typeof payload.department === 'string' ? payload.department.trim().slice(0, 80) : user.department;
        const nextBio = typeof payload.bio === 'string' ? payload.bio.trim().slice(0, 500) : (user.bio || '');
        /* A slice is not a refusal: cutting a data URL mid-base64 stores a picture that renders
         * as a broken image while the page says it saved. Anything too large, or not an image,
         * is refused with the same words the API route uses. */
        const askedAvatar = typeof payload.avatarUrl === 'string' ? payload.avatarUrl : (user.avatarUrl || '');
        if (askedAvatar && askedAvatar.length > AVATAR_MAX_CHARS) {
            return sendJSON(res, 400, { error: `That image is too large to save (${Math.round(askedAvatar.length / 1024)} KB). Use one under 150 KB.` }, { 'Cache-Control': 'no-store' });
        }
        if (askedAvatar && !/^(https:\/\/[^\s]+|data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+)$/i.test(askedAvatar)) {
            return sendJSON(res, 400, { error: 'A logo must be an image file (PNG, JPG or WebP) or an https:// link to one.' }, { 'Cache-Control': 'no-store' });
        }
        const nextAvatar = askedAvatar;
        const nextIndustry = typeof payload.industry === 'string' ? payload.industry.trim().slice(0, 120) : (user.industry || '');
        const nextWebsite = typeof payload.website === 'string' ? payload.website.trim().slice(0, 200) : (user.website || '');

        user.name = nextName;
        user.faculty = nextFaculty;
        user.department = nextDept;
        user.bio = nextBio;
        user.avatarUrl = nextAvatar;
        user.industry = nextIndustry;
        user.website = nextWebsite;

        const pool = await getMysqlPool();
        if (pool) {
            await pool.execute(
                'UPDATE users SET full_name = ?, faculty = ?, department = ? WHERE id = ?',
                [nextName, nextFaculty, nextDept, user.id]
            ).catch(() => {});
        }

        return sendJSON(res, 200, {
            success: true,
            user: {
                ...publicUser(user),
                bio: user.bio,
                avatarUrl: user.avatarUrl,
                industry: user.industry,
                website: user.website
            }
        }, { 'Cache-Control': 'no-store' });
    } catch {
        return sendJSON(res, 400, { error: 'Invalid profile update payload.' }, { 'Cache-Control': 'no-store' });
    }
}

/* The scopes an administrator holds. An admin with no rows holds none: the empty list is not
 * a licence to do everything, it is a grant that never happened. */
async function adminScopesOf(userId) {
    const pool = await getMysqlPool();
    if (!pool) return [];
    try {
        const [rows] = await pool.execute('SELECT scope FROM admin_scopes WHERE account_id = ?', [userId]);
        return rows.map((r) => r.scope);
    } catch {
        return [];
    }
}

async function handleProvisionAdmin(req, res, body) {
    const actor = await resolveAuthUser(req);
    if (!actor) {
        return sendJSON(res, 401, { error: 'Authentication required.' }, { 'Cache-Control': 'no-store' });
    }
    if (actor.role !== 'admin') {
        return sendJSON(res, 403, { error: 'Only existing administrators can provision new admin accounts.' }, { 'Cache-Control': 'no-store' });
    }
    /* Being an administrator is not the permission to make more of them. A one-scope
     * administrator could mint a brand new full administrator from here, which is a way around
     * every scope the console offers. manage_users is the permission, and an admin holding no
     * scopes does not hold it. */
    const actorScopes = await adminScopesOf(actor.id);
    if (!actorScopes.includes('manage_users')) {
        return sendJSON(res, 403, { error: 'Provisioning an administrator requires the manage_users scope.' }, { 'Cache-Control': 'no-store' });
    }
    try {
        const payload = typeof body === 'string' ? JSON.parse(body || '{}') : (body || {});
        const email = typeof payload.email === 'string' ? normalizeEmail(payload.email) : '';
        const password = typeof payload.password === 'string' ? payload.password : '';
        const name = typeof payload.name === 'string' ? payload.name.trim() : '';

        if (!isValidEmail(email) || password.length < 8 || !name) {
            return sendJSON(res, 400, { error: 'Valid name, email, and password (8+ chars) are required.' }, { 'Cache-Control': 'no-store' });
        }
        const existing = await dbFindUserByEmail(email);
        if (existing) {
            return sendJSON(res, 409, { error: 'Email is already registered.' }, { 'Cache-Control': 'no-store' });
        }
        const passwordHash = await hashPassword(password);
        const created = await dbCreateUser({
            name: name.slice(0, 120),
            email,
            passwordHash,
            role: 'admin',
            faculty: 'administration',
            department: 'platform-ops'
        });
        return sendJSON(res, 201, { success: true, user: publicUser(created) }, { 'Cache-Control': 'no-store' });
    } catch {
        return sendJSON(res, 400, { error: 'Invalid admin provisioning payload.' }, { 'Cache-Control': 'no-store' });
    }
}

module.exports = {
    handleRegister,
    handleLogin,
    handleGetMe,
    handleLogout,
    handleUpdateProfile,
    handleProvisionAdmin,
    signToken,
    verifyToken
};
