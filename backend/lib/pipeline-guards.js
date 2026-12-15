'use strict';

/**
 * The guards: the checks that can refuse a change to this repository.
 *
 * Each row names one guard, what it checks, the file it lives in, and the command that runs it.
 * A guard whose command needs something this machine does not have (a fetched tree, a database)
 * says so on its own row instead of being left out, and instead of showing a verdict it never got.
 */

const fs = require('fs');
const path = require('path');

const GUARDS = [
  {
    id: 'counts',
    name: 'The counts guard',
    checks: 'the numbers the site prints match the files it serves, and every file shipped twice is declared',
    file: 'scripts/ci/verify-data-counts.js',
    command: 'node scripts/ci/verify-data-counts.js',
  },
  {
    id: 'floor',
    name: 'The floor guard',
    checks: 'no shipped count has fallen below the floor recorded for it',
    file: 'scripts/ci/data-floor.js',
    command: 'node scripts/ci/data-floor.js --no-loss',
  },
  {
    id: 'mirrors',
    name: 'The mirror guard',
    checks: 'a file that ships in two places is declared, and the two copies still agree',
    file: 'tests/export-mirror-guard.test.js',
    command: 'node --test tests/export-mirror-guard.test.js',
  },
  {
    id: 'scopes',
    name: 'The scope guard',
    checks: 'every admin route names the permission it needs, so none is open by accident',
    file: 'tests/admin-scopes.test.js',
    command: 'node --test tests/admin-scopes.test.js',
  },
  {
    id: 'routes',
    name: 'The route guards',
    checks: 'a route that needs a session answers a stranger, and one account cannot reach another account\'s row',
    file: 'tests/guards.test.js',
    command: 'node --test tests/guards.test.js',
  },
  {
    id: 'diff',
    name: 'The diff guard',
    checks: 'the fetch and the database agree, row by row, before anything is exported',
    file: 'scripts/ci/data-diff.js',
    command: null,
    why: 'it compares a fetched tree against the database, so it needs a fetch on disk and a running database. Neither exists here, so this guard cannot be run from this page.',
  },
];

function exists(root, rel) {
  try { return fs.statSync(path.join(root, rel)).isFile(); } catch (e) { return false; }
}

/** The guards as rows, with the file each one lives in and whether it can be run here. */
function guardsState(root) {
  return GUARDS.map((g) => ({
    id: g.id,
    name: g.name,
    checks: g.checks,
    file: g.file,
    fileExists: exists(root, g.file),
    command: g.command || '',
    runnable: Boolean(g.command),
    why: g.why || '',
  }));
}

/** The one step the runner takes when the page asks for every guard that can run here. */
function guardStep() {
  const runnable = GUARDS.filter((g) => g.command);
  return {
    id: 'guards',
    title: 'The guards',
    commands: runnable.map((g) => g.command),
    order: runnable.map((g) => g.id),
  };
}

module.exports = { GUARDS, guardsState, guardStep };
