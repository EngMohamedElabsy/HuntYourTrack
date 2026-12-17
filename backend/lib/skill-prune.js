'use strict';
/*
 * A parent's skill list is the whole truth for that parent, so a skill the file no longer carries
 * leaves the table.
 *
 * Upserting alone can only add, and that is how a shipped file came to hold a skill the fetch did
 * not: an earlier seed wrote "Python" for one Anduril posting, the next fetch dropped it, the row
 * stayed, and the export read it back into frontend/data/jobs-live.json while
 * database/registry/jobs-live.json carried the fetch's four (17 December). It only shows on a
 * database that is re-seeded rather than recreated - a lane's local walk, or the demo database -
 * because a fresh container starts with no rows to go stale.
 *
 * Only the parents this run wrote are considered: a parent the file dropped is removed by
 * pruneMissing and the foreign key takes its skills with it, so deleting here would be work the
 * cascade already does and would touch rows this run knows nothing about.
 */

/* The comparison folds case and accents the way the tables' utf8mb4_0900_ai_ci collation does. A row
 * that differs only in casing is therefore kept rather than deleted and re-inserted under the other
 * spelling, and a skill the run no longer carries is still removed. */
function foldSkill(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Delete the skill rows of the parents in keepByParent that this run did not write.
 * keepByParent: Map(parentId -> Set of folded skills). A parent mapped to an empty Set keeps nothing.
 * Returns the number of rows removed.
 */
async function pruneSkills(queryAll, table, parentColumn, keepByParent) {
  if (!keepByParent.size) return 0;
  const existing = await queryAll(`SELECT ${parentColumn} AS parent, skill FROM ${table}`);
  const staleByParent = new Map();
  for (const row of existing || []) {
    if (!keepByParent.has(row.parent)) continue;
    if (keepByParent.get(row.parent).has(foldSkill(row.skill))) continue;
    if (!staleByParent.has(row.parent)) staleByParent.set(row.parent, []);
    staleByParent.get(row.parent).push(String(row.skill));
  }
  let removed = 0;
  for (const [parent, stale] of staleByParent) {
    await queryAll(
      `DELETE FROM ${table} WHERE ${parentColumn} = ? AND skill IN (${stale.map(() => '?').join(',')})`,
      [parent, ...stale]
    );
    removed += stale.length;
  }
  return removed;
}

module.exports = { foldSkill, pruneSkills };
