'use strict';
/**
 * The ERD draws the tables the migrations leave behind, not the ones they started with.
 *
 * Two defects made the diagram disagree with the database while `make-erd.py --check` stayed
 * green, because the file did match the generator - the generator was the thing that was wrong:
 *
 *   - a definition inside CREATE TABLE was treated as a table constraint when the NAME started
 *     with CHECK, KEY, INDEX, UNIQUE, CONSTRAINT or PRIMARY, so `checked` and `checked_at` were
 *     thrown away (verification_runs.checked, record_verifications.checked_at);
 *   - RENAME TABLE and CREATE VIEW were ignored, so 016_accounts.sql left the diagram showing
 *     app_users and users as tables and never showed accounts, the table every account row lives
 *     in, with seventeen foreign keys drawn against a view.
 *
 *   node --test tests/erd-matches-schema.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const GENERATOR = path.join(ROOT, 'docs', 'architecture', 'tools', 'make-erd.py');
const PUML = path.join(ROOT, 'docs', 'architecture', 'erd.puml');

function hasPython() {
  try {
    execFileSync('python3', ['--version'], { stdio: 'ignore' });
    return true;
  } catch (err) {
    return false;
  }
}

test('erd.puml is what the generator writes today', { skip: !hasPython() && 'python3 is not on this machine' }, () => {
  const out = execFileSync('python3', [GENERATOR, '--check'], { encoding: 'utf8' });
  assert.match(out, /erd\.puml matches \d+ tables/);
});

test('the diagram draws accounts and not the views that replaced the old tables', () => {
  const puml = fs.readFileSync(PUML, 'utf8');
  assert.match(puml, /entity "accounts" as accounts/, 'accounts is the table every account row lives in');
  assert.doesNotMatch(puml, /entity "users" as users/, 'users is a view over accounts since 016');
  assert.doesNotMatch(puml, /entity "app_users" as app_users/, 'app_users is a view over accounts since 016');
});

test('a column whose name begins with a constraint keyword is still drawn as a column', () => {
  const puml = fs.readFileSync(PUML, 'utf8');
  assert.match(puml, /^\s+checked : int$/m, 'verification_runs.checked');
  assert.match(puml, /^\s+checked_at : datetime$/m, 'record_verifications.checked_at');
});
