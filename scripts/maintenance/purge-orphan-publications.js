#!/usr/bin/env node
/*
 * Clears published profiles that belong to accounts which no longer exist as accounts.
 *
 * Why this is a script and not a migration: the defect it cleans up is in the past. Account
 * deletion shipped without clearing profile_publications, so a deleted person's share link kept
 * answering 200 with their name in it and the directory kept listing them. The delete route now
 * clears its own publications, but it cannot retroactively clear a link an earlier build left
 * behind, and a delete route that also sweeps other people's rows is a delete route nobody should
 * trust. So the backfill lives here, runs once, and says what it did.
 *
 * "Deleted" means the account's status is 'deleted' in the accounts table - the tombstone the
 * delete route writes.
 *
 * A publication whose accounts row is gone entirely is NOT the same thing and is not touched: it is
 * printed as an orphan for a human, because a missing account row means a broken reference rather
 * than a deleted person, and this script will not guess which it is. In a database built from the
 * migrations that case cannot arise - fk_publications_account cascades on accounts(id) - so seeing
 * one is itself the finding.
 *
 *   node scripts/maintenance/purge-orphan-publications.js
 *       Lists every publication that would go, with its share id and the account it belonged to.
 *       Changes nothing and exits 2, so a caller that forgot the flag fails instead of quietly
 *       doing nothing.
 *
 *   node scripts/maintenance/purge-orphan-publications.js --confirm
 *       Deletes exactly those rows, prints each one, and prints the count. Idempotent: a second run
 *       finds nothing and says so.
 *
 * It needs a database: DATABASE_MODE=full and the .env the app itself uses. With no MySQL reachable
 * it says so and exits 1 rather than pretending the directory is clean.
 */
'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const { query, queryAll } = require('../../backend/db/mysql');

const CONFIRM = process.argv.includes('--confirm');

async function main() {
  let rows;
  try {
    /* Every column here is read from 038_profile_publications.sql and 016_accounts.sql, not from
       memory: the table is (id, account_id, payload, published_at, revoked_at) and accounts carries
       full_name, email and status (025_account_status.sql adds the last one). An invented column
       name fails at the query and removes nothing, which is how this script first went wrong. */
    rows = await queryAll(
      `SELECT p.id AS share_id, p.account_id, p.published_at, p.revoked_at,
              a.full_name, a.email, a.status
         FROM profile_publications p
         LEFT JOIN accounts a ON a.id = p.account_id
        ORDER BY p.published_at ASC, p.id ASC`
    );
  } catch (err) {
    console.error('[purge-orphan-publications] cannot read profile_publications: ' + err.message);
    console.error('This script needs a database. Set DATABASE_MODE=full and the .env values the app uses, then run it again.');
    process.exit(1);
  }

  const deleted = rows.filter((r) => String(r.status || '') === 'deleted');
  const orphaned = rows.filter((r) => r.status === null || r.status === undefined);

  console.log(`[purge-orphan-publications] ${rows.length} published profile(s) in this database`);
  console.log(`[purge-orphan-publications]   ${deleted.length} belong to a deleted account`);
  console.log(`[purge-orphan-publications]   ${orphaned.length} have no account row at all (reported, not touched)`);

  for (const r of orphaned) {
    console.log(`  orphan  ${r.share_id}  account ${r.account_id}  (no accounts row; left for a human)`);
  }
  for (const r of deleted) {
    const published = r.published_at ? new Date(r.published_at).toISOString() : 'unknown date';
    const state = r.revoked_at ? 'revoked link' : 'live link';
    console.log(`  ${CONFIRM ? 'delete' : 'would delete'}  ${r.share_id}  account ${r.account_id}  ${r.full_name || '(no name)'} <${r.email || 'no address'}>  published ${published}, ${state}`);
  }

  if (!deleted.length) {
    console.log('[purge-orphan-publications] nothing to do: no publication belongs to a deleted account');
    return 0;
  }

  if (!CONFIRM) {
    console.log('[purge-orphan-publications] nothing was deleted. Run it again with --confirm to remove the rows listed above.');
    return 2;
  }

  /* One statement, so a run that is interrupted leaves either all of them or none. The ids are the
     ones just printed, not a second query: what is deleted is what the operator was shown. */
  const ids = deleted.map((r) => r.share_id);
  const placeholders = ids.map(() => '?').join(', ');
  const result = await query(`DELETE FROM profile_publications WHERE id IN (${placeholders})`, ids);
  const removed = Number((result && result.affectedRows) || 0);
  console.log(`[purge-orphan-publications] removed ${removed} of ${ids.length} row(s)`);
  if (removed !== ids.length) {
    console.log('[purge-orphan-publications] the count and the list disagree - run it again before trusting the directory');
    return 1;
  }
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error('[purge-orphan-publications] ' + (err && err.message ? err.message : err));
    process.exit(1);
  });
