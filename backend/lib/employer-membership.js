'use strict';
/**
 * An employer seat: which company an account works for, what its role may do there, and the
 * middleware that refuses the rest.
 *
 * One list of what a role means lives here, and three readers use it: the routes (through
 * requireCompanyPermission), the team screen (which draws its role control and its disabled
 * buttons from the permissions this module returns), and the tests. A page that kept its own
 * copy of "a screener cannot publish" would be a second answer to the same question, and the
 * two would drift the first time a role changed.
 *
 *   owner     the account that registered the company, and anyone it promotes. Everything,
 *             including adding and removing people.
 *   manager   runs the hiring: publishes and edits postings, decides applications.
 *   screener  reads the queue and decides applications. Cannot publish or edit.
 *
 * A company is an employer account. Postings already carry employer_user_id pointing at it, so a
 * seat is a row in employer_members (database/mysql/employer/056_employer_memberships.sql) rather
 * than a second company table, and every employer query keys on the company id, never on the id of
 * the person making the request.
 */
const { one, query, queryAll } = require('../db/mysql');
const { ApiError } = require('./http');

/* What each permission covers, in the words the screen uses. The route names the same constant. */
const PERMISSION_WORDS = {
  'company.read': 'See the company and its team',
  'team.manage': 'Invite people, change a role, remove a seat',
  'postings.manage': 'Publish, edit and take down postings',
  'applicants.decide': 'Read applicants and record a decision',
};

const ROLES = {
  owner: {
    label: 'Owner',
    summary: 'Runs the account: everything a manager can do, and the team itself.',
    permissions: ['company.read', 'team.manage', 'postings.manage', 'applicants.decide'],
  },
  manager: {
    label: 'Manager',
    summary: 'Runs the hiring: publishes and edits postings, and decides applications.',
    permissions: ['company.read', 'postings.manage', 'applicants.decide'],
  },
  screener: {
    label: 'Screener',
    summary: 'Reads the applicant queue and records decisions. Cannot publish or edit a posting.',
    permissions: ['company.read', 'applicants.decide'],
  },
};

const ROLE_NAMES = Object.keys(ROLES);

function isRole(value) {
  return ROLE_NAMES.includes(String(value || '').trim());
}

function permissionsOf(role) {
  const entry = ROLES[String(role || '').trim()];
  return entry ? entry.permissions.slice() : [];
}

function can(role, permission) {
  return permissionsOf(role).includes(permission);
}

/* The role list a screen draws, with the permissions each one grants. The page reads this instead
   of hard-coding "screener cannot publish", so a role change here reaches the screen. */
function roleCatalogue() {
  return ROLE_NAMES.map((name) => ({
    role: name,
    label: ROLES[name].label,
    summary: ROLES[name].summary,
    permissions: permissionsOf(name),
    can: permissionsOf(name).map((p) => PERMISSION_WORDS[p] || p),
  }));
}

/**
 * The company an account works for, or null.
 *
 * An employer account with no membership row is its own company and its own owner. 056 backfills a
 * row for every employer account that existed when it ran, so this fallback covers an account
 * created since (a fresh registration) and nothing else; it is the same answer the row would give.
 */
async function membershipFor(user) {
  const id = user && user.id !== undefined && user.id !== null ? Number(user.id) : null;
  if (!id) return null;
  const row = await one(
    `SELECT employer_user_id, role, status FROM employer_members
      WHERE member_user_id = ? LIMIT 1`,
    [id]
  );
  if (row && row.status === 'active') {
    const role = String(row.role || 'screener');
    return { companyId: Number(row.employer_user_id), role, permissions: permissionsOf(role) };
  }
  /* A row that exists and says 'removed' is the answer, and the answer is no company. Falling back
     to "its own company" here would hand a removed person an empty workspace labelled with their
     own name, which reads as an account that lost its work rather than a seat that ended. */
  if (row) return null;
  if (user && user.role === 'employer') {
    return { companyId: id, role: 'owner', permissions: permissionsOf('owner') };
  }
  return null;
}

/**
 * Put an account on its own company as the first owner, once.
 *
 * 056 backfilled a seat for every employer account that existed when it ran, and an account
 * created afterwards (the seed, a registration with role employer) got none. Nothing refused the
 * person who owned it, because membershipFor() falls back to "its own company, owner"; what read
 * wrong was the team screen, which builds its list from employer_members and so showed an empty
 * team with counts.members at 0 to the owner. The registration route and the seed call this the
 * moment the account exists, and 071_employer_owner_seat.sql did the same for the rows that were
 * already there.
 *
 * A seat of ANY status is left alone, including 'removed': this is not a way to undo a removal.
 *
 * @param {number|string} companyId the employer account's own id
 * @returns {Promise<object|null>} the row that holds the seat, or null when the id is unusable
 */
async function ensureOwnerSeat(companyId) {
  const id = Number(companyId);
  if (!Number.isInteger(id) || id <= 0) return null;
  const held = await one('SELECT * FROM employer_members WHERE member_user_id = ? LIMIT 1', [id]);
  if (held) return held;
  await query(
    `INSERT INTO employer_members (employer_user_id, member_user_id, role, status)
     VALUES (?, ?, 'owner', 'active')`,
    [id, id]
  );
  return one('SELECT * FROM employer_members WHERE member_user_id = ? LIMIT 1', [id]);
}

/* The seat behind the request, resolved once and kept on it. */
async function attachCompany(req) {
  if (!req.company) req.company = await membershipFor(req.user);
  return req.company;
}

/**
 * A route that needs a seat with a named permission.
 *
 * An administrator is refused here rather than waved through: an admin holds no seat in anyone's
 * company, and the employer routes are the company's own. The console's equivalent actions live
 * under /admin, where they are scoped by admin scope instead.
 */
function requireCompanyPermission(permission) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Authentication required.', { code: 'AUTH_REQUIRED' }));
    if (req.user.role === 'admin') {
      return next(new ApiError(403, 'An administrator holds no company seat. Use the admin console for this.', { code: 'FORBIDDEN_ROLE' }));
    }
    attachCompany(req)
      .then((company) => {
        if (!company) return next(new ApiError(403, 'This account does not work for a company.', { code: 'FORBIDDEN_ROLE' }));
        if (!company.permissions.includes(permission)) {
          const label = (ROLES[company.role] || {}).label || company.role;
          return next(new ApiError(403, `A ${label.toLowerCase()} seat cannot do this: ${PERMISSION_WORDS[permission] || permission}.`, { code: 'FORBIDDEN_ROLE' }));
        }
        next();
      })
      .catch(next);
  };
}

/* How many people a company has, from the membership table itself. One query, named here so the
   screen that prints the number can say where it came from. */
async function memberCount(companyId) {
  const row = await one(
    `SELECT COUNT(*) AS n FROM employer_members WHERE employer_user_id = ? AND status = 'active'`,
    [companyId]
  );
  return Number((row && row.n) || 0);
}

async function ownerCount(companyId) {
  const row = await one(
    `SELECT COUNT(*) AS n FROM employer_members
      WHERE employer_user_id = ? AND status = 'active' AND role = 'owner'`,
    [companyId]
  );
  return Number((row && row.n) || 0);
}

module.exports = {
  ROLES,
  ROLE_NAMES,
  PERMISSION_WORDS,
  isRole,
  permissionsOf,
  can,
  roleCatalogue,
  membershipFor,
  ensureOwnerSeat,
  attachCompany,
  requireCompanyPermission,
  memberCount,
  ownerCount,
};
