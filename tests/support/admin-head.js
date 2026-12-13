'use strict';
/**
 * The administrator the others report to.
 *
 * Migration 051 puts a unique index on accounts over
 * (CASE WHEN admin_head_id IS NULL AND role = 'admin' THEN 1 ELSE NULL END): exactly one
 * administrator holds the head, and every other one points at it. A test that needs a second
 * administrator therefore has to say who the head is - the first one created is the head, which is
 * what a deployment's ensure-admin does - instead of writing a second headless row and being refused
 * with "Duplicate entry '1' for key 'accounts.uq_accounts_single_root'".
 *
 * One helper, so the rule lives in one place rather than being re-derived by each suite that
 * provisions an administrator.
 */
const { one } = require('../../backend/db/mysql');

/** The id of the head administrator, or null when none exists yet (this caller becomes the head). */
async function currentAdminHeadId() {
  const head = await one("SELECT id FROM accounts WHERE role = 'admin' AND admin_head_id IS NULL ORDER BY id LIMIT 1");
  return head ? head.id : null;
}

module.exports = { currentAdminHeadId };
