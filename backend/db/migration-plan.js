'use strict';
/**
 * The migration plan: what database/mysql/manifest.json lists, checked against the folders on disk.
 *
 * Kept apart from backend/db/migrate.js so the order can be read, and tested, without a database
 * driver or a connection: the checks here are about files.
 */
const fs = require('fs');
const path = require('path');

const SQL_ROOT = path.join(__dirname, '..', '..', 'database', 'mysql');
const MANIFEST_FILE = 'manifest.json';

/**
 * Read the manifest and hold it against the folders on disk, so a migration cannot be added to a
 * folder and quietly never run, and a file cannot be listed twice or renamed into a second
 * identity. Returns the plan in run order: [{seq, folder, file, path}].
 *
 * Throws on anything that would make the plan differ from what the folder contains, because a
 * runner that guesses is how a schema ends up half applied.
 */
function loadPlan(root = SQL_ROOT) {
  const manifestPath = path.join(root, MANIFEST_FILE);
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`${MANIFEST_FILE} is missing from ${root}; it is the migration order`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const folders = Array.isArray(manifest.folders) ? manifest.folders : [];
  const entries = Array.isArray(manifest.migrations) ? manifest.migrations : [];
  const problems = [];

  if (!folders.length) problems.push('the manifest names no folders');
  if (!entries.length) problems.push('the manifest lists no migrations');

  const seenNames = new Map();
  const plan = [];
  entries.forEach((entry, index) => {
    const seq = index + 1;
    if (!entry || typeof entry.file !== 'string' || typeof entry.folder !== 'string') {
      problems.push(`entry ${seq} does not name a folder and a file`);
      return;
    }
    if (entry.seq !== seq) {
      problems.push(`entry ${seq} (${entry.file}) carries seq ${entry.seq}; the sequence must be 1..n with no gaps`);
    }
    if (!folders.includes(entry.folder)) {
      problems.push(`${entry.folder}/${entry.file} is in a folder the manifest does not declare`);
    }
    if (path.basename(entry.file) !== entry.file) {
      problems.push(`${entry.file} must be a bare file name; the folder is the folder field`);
    }
    if (seenNames.has(entry.file)) {
      problems.push(`${entry.file} is listed twice (seq ${seenNames.get(entry.file)} and ${seq}); schema_migrations is keyed on that name`);
    }
    seenNames.set(entry.file, seq);
    const filePath = path.join(root, entry.folder, entry.file);
    if (!fs.existsSync(filePath)) problems.push(`seq ${seq} names ${entry.folder}/${entry.file}, which is not on disk`);
    plan.push({ seq, folder: entry.folder, file: entry.file, path: filePath });
  });

  // What is on disk but not in the manifest would never run. A .sql file left at the root of
  // database/mysql has no role folder, which is the shape this layout exists to remove.
  const listed = new Set(plan.map((p) => `${p.folder}/${p.file}`));
  for (const name of fs.readdirSync(root)) {
    if (name.endsWith('.sql')) problems.push(`${name} sits in database/mysql itself; every migration belongs to a role folder`);
  }
  for (const folder of folders) {
    const dir = path.join(root, folder);
    if (!fs.existsSync(dir)) {
      problems.push(`declared folder ${folder}/ does not exist`);
      continue;
    }
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.sql')) continue;
      if (!listed.has(`${folder}/${name}`)) problems.push(`${folder}/${name} is not in the manifest, so it would never run`);
    }
  }

  if (problems.length) {
    throw new Error(`the migration manifest does not match the folders:\n  - ${problems.join('\n  - ')}`);
  }
  return plan;
}

/** Names a database recorded that no file in the plan answers to: history the folders no longer hold. */
function appliedButMissing(applied, plan) {
  const known = new Set(plan.map((p) => p.file));
  return [...applied].filter((name) => !known.has(name)).sort();
}

module.exports = { loadPlan, appliedButMissing, SQL_ROOT, MANIFEST_FILE };
