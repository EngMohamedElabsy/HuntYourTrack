'use strict';
/**
 * Who heads whom among administrators, and what a delete or a suspension is not allowed to do to
 * that shape.
 *
 * The product is run by one head administrator who creates sub-admins under itself. That sentence
 * only means something if the platform can answer two questions before it removes an account:
 *
 *   1. Does this account still head anybody? A head that disappears leaves its sub-admins
 *      reporting to nobody - the accounts still exist and still hold their scopes, and no screen
 *      in the console can describe who they answer to. The two ways out are the two the console
 *      offers: remove the sub-admins first, or promote one of them to head over the rest, which
 *      moves them under it and leaves this account heading nobody.
 *
 *   2. Is this the last account that can still administer the platform? An active administrator
 *      holding manage_users. If removing it leaves none, the console cannot create, suspend or
 *      delete another account ever again - the platform has locked itself out of its own door.
 *
 * The rules live here, in one file, because both route layers need exactly the same answers and
 * two copies of a rule this sharp drift apart. Everything is a pure function of rows so the tests
 * can describe a team without a database.
 *
 * A row is an account as the database (or the lite store) holds it: id, uuid, email, full_name,
 * role, status, admin_head_id.
 */

const ADMIN = 'admin';
const ACTIVE = 'active';
const DELETED = 'deleted';

/** An account that can sign in. A status this code cannot read is not active. */
const isActive = (row) => String((row && row.status) || ACTIVE) === ACTIVE;

/** A tombstone left by an older soft delete. It is not a member of the team. */
const isRemoved = (row) => String((row && row.status) || '') === DELETED;

const isAdmin = (row) => String((row && row.role) || '') === ADMIN;

/** The administrator this one answers to, or null when it heads itself. */
function headIdOf(row) {
  const raw = row ? row.admin_head_id : null;
  if (raw === null || raw === undefined || raw === '') return null;
  const id = Number(raw);
  return Number.isFinite(id) && id > 0 ? id : null;
}

/** Every account that answers to this one. Removed accounts are not counted: they are gone. */
const subsOf = (rows, id) => rows.filter((r) => headIdOf(r) === Number(id) && !isRemoved(r));

/** Active administrators holding manage_users: the accounts that can still administer. */
function ableAdministrators(rows, scopesByUser) {
  const scopesOf = (id) => {
    if (scopesByUser instanceof Map) return scopesByUser.get(id) || scopesByUser.get(Number(id)) || [];
    if (scopesByUser && typeof scopesByUser === 'object') return scopesByUser[id] || [];
    return [];
  };
  return rows.filter((r) => isAdmin(r) && isActive(r) && !isRemoved(r) && scopesOf(r.id).includes('manage_users'));
}

const nameOf = (row) => (row && (row.full_name || row.email)) || 'that account';

/** An administrator that heads itself: the one account allowed to hand out the supervision. */
function isRootAdmin(rows, id) {
  const row = (rows || []).find((r) => Number(r.id) === Number(id));
  return !!row && isAdmin(row) && !isRemoved(row) && headIdOf(row) === null;
}

function refusal(status, code, message, extra) {
  return { status, code, message, ...(extra || {}) };
}

/**
 * Why this account may not be deleted, or null when it may.
 *
 * `target` is the row being removed, `actorId` the account signed in, `rows` every account the
 * caller can see, `scopesByUser` a Map/object of account id -> scope names.
 */
function deleteRefusal({ target, actorId, rows, scopesByUser }) {
  if (!target) return null;
  if (Number(target.id) === Number(actorId)) {
    return refusal(400, 'self', 'You cannot delete the account you are signed in with.');
  }
  if (isAdmin(target)) {
    const subs = subsOf(rows, target.id);
    if (subs.length) {
      const list = subs.map(nameOf).join(', ');
      return refusal(
        409,
        'heads_sub_admins',
        `${nameOf(target)} still heads ${subs.length} sub-admin${subs.length === 1 ? '' : 's'} (${list}). `
          + 'Remove every sub-admin first, or make one of them the head over the rest, and then delete this account.',
        { subAdmins: subs.map((r) => ({ id: r.uuid || r.id, name: nameOf(r), email: r.email })) }
      );
    }
    const able = ableAdministrators(rows, scopesByUser).filter((r) => Number(r.id) !== Number(target.id));
    if (!able.length) {
      return refusal(
        409,
        'last_administrator',
        'This is the last account that can administer the platform: it holds the administrator role '
          + 'and the manage users permission. Give another account that role and permission first.'
      );
    }
  }
  return null;
}

/**
 * Why this account may not be suspended, or null when it may.
 *
 * Suspending is the same loss as deleting for everyone who answers to the account, and it is
 * reversible - so the head rule applies but the last-administrator rule is the one that already
 * existed: an active administrator must remain.
 */
function suspendRefusal({ target, actorId, rows, scopesByUser }) {
  if (!target) return null;
  if (Number(target.id) === Number(actorId)) {
    return refusal(400, 'self', 'That is the account you are signed in with. Another administrator has to change it.');
  }
  if (isAdmin(target)) {
    const subs = subsOf(rows, target.id);
    if (subs.length) {
      const list = subs.map(nameOf).join(', ');
      return refusal(
        409,
        'heads_sub_admins',
        `${nameOf(target)} still heads ${subs.length} sub-admin${subs.length === 1 ? '' : 's'} (${list}). `
          + 'Remove every sub-admin first, or make one of them the head over the rest, and then suspend this account.',
        { subAdmins: subs.map((r) => ({ id: r.uuid || r.id, name: nameOf(r), email: r.email })) }
      );
    }
    const able = ableAdministrators(rows, scopesByUser).filter((r) => Number(r.id) !== Number(target.id));
    if (!able.length) {
      return refusal(
        409,
        'last_administrator',
        'This is the only active administrator. Give another account the administrator role first.'
      );
    }
  }
  return null;
}

/**
 * Why this administrator may not stop being one, or null when it may.
 *
 * Taking the role away from a head leaves its sub-admins answering to an account that is no longer
 * an administrator - the same orphan the delete rule refuses, reached by a different control.
 */
function demoteRefusal({ target, rows }) {
  if (!target || !isAdmin(target)) return null;
  const subs = subsOf(rows, target.id);
  if (!subs.length) return null;
  return refusal(
    409,
    'heads_sub_admins',
    `${nameOf(target)} still heads ${subs.length} sub-admin${subs.length === 1 ? '' : 's'}. `
      + 'Remove them, or make one of them the head over the rest, before changing this account\'s role.',
    { subAdmins: subs.map((r) => ({ id: r.uuid || r.id, name: nameOf(r), email: r.email })) }
  );
}

/**
 * Promoting a sub-admin to head: it stops answering to anybody and takes over the sub-admins of
 * the administrator it answered to. That is the second way out of the delete rule, and it has to
 * leave every account headed - the promoted one included.
 */
function promoteRefusal({ target, actorId, rows }) {
  if (!target) return null;
  /* Handing the headship around is the root's decision, and never one's own. A sub-admin that
     could promote itself would be a peer of the account it answers to, which is the flat role
     this hierarchy exists to replace. */
  if (actorId !== undefined && actorId !== null && Number(target.id) === Number(actorId)) {
    return refusal(400, 'self_promotion', 'An administrator cannot make itself the head over the other administrators.');
  }
  if (actorId !== undefined && actorId !== null && Array.isArray(rows)) {
    const actor = rows.find((r) => Number(r.id) === Number(actorId));
    if (!isRootAdmin(rows, actorId) || !isActive(actor)) {
      return refusal(403, 'not_head', 'Only the head administrator can make one administrator the head over the others.');
    }
  }
  if (!isAdmin(target)) {
    return refusal(400, 'not_an_administrator', 'Only an administrator account can be made a head over other administrators.');
  }
  if (isRemoved(target)) {
    return refusal(409, 'removed', 'That account has been removed. Reload the list.');
  }
  if (headIdOf(target) === null) {
    return refusal(400, 'already_head', `${nameOf(target)} already heads itself: there is no administrator above it to take over from.`);
  }
  if (String(target.status) !== ACTIVE) {
    return refusal(409, 'inactive_target', 'Only an active administrator can take over as head.');
  }
  if (actorId !== undefined && actorId !== null && headIdOf(target) !== Number(actorId)) {
    return refusal(403, 'different_head', 'You can only hand over to an administrator who reports to you.');
  }
  return null;
}

module.exports = {
  ADMIN,
  isRootAdmin,
  ACTIVE,
  isActive,
  isRemoved,
  isAdmin,
  headIdOf,
  subsOf,
  ableAdministrators,
  deleteRefusal,
  suspendRefusal,
  demoteRefusal,
  promoteRefusal,
};
