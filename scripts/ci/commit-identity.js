'use strict';
/**
 * Pin the commit identity a clone commits with, once, instead of correcting it after every commit.
 *
 * WHY THIS EXISTS. Three separate landings on 24 December arrived with an author that is not the
 * one this repository is configured with: one merge commit authored agent@instinct.com, and seven
 * commits authored mohamedelabsy.biz@gmail.com - the owner's personal address, which GitHub accepts
 * on his account and which CI's scripts/ci/commit-author-guard.js refuses as an author unless the
 * committer is GitHub itself. Each one was corrected by hand with `git commit --amend
 * --reset-author`. Correcting the commit is a band-aid: the thing writing the wrong identity is the
 * clone's own configuration, so the next commit from the same clone carries it again, and one day
 * a commit carries it onto main and nobody looks.
 *
 * WHAT SETS IT. On this image /etc/gitconfig (root-owned) sets user.name "Instinct Agent" and
 * user.email agent@instinct.com for every clone that has no local value, and a lane that then sets
 * a personal address by hand writes the gmail one into .git/config. Neither is a repository file,
 * so nothing in the tree could pin them - this script is the pin.
 *
 * WHAT IT DOES, and it is deliberately narrow:
 *   - if the clone's LOCAL identity is one of the known-wrong ones (agent@instinct.com, the owner's
 *     personal address) or is unset, it writes the canonical pair;
 *   - if it is anything else - a teammate's own address, a CI identity - it leaves it alone, because
 *     those are approved and a setup step must not overwrite a person's identity;
 *   - it points core.hooksPath at .githooks, so .githooks/pre-commit refuses a wrong identity
 *     before the commit exists rather than after it is on a branch.
 *
 * It is wired to `npm run prepare`, so a clone that installs its dependencies is configured, and it
 * can be run by hand: node scripts/ci/commit-identity.js
 */
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const CANONICAL_AUTHOR_NAME = 'EngMohamedElabsy';
const CANONICAL_AUTHOR_EMAIL = '251619937+EngMohamedElabsy@users.noreply.github.com';

/* The identities this repository has actually seen arrive on a lane's commits and does not want.
   agent@instinct.com is the image's /etc/gitconfig default; the gmail address is the owner's
   personal one, which GitHub accepts on his account and commit-author-guard.js refuses as an
   author on a hand-made commit. */
const WRONG_IDENTITIES = new Set([
  'agent@instinct.com',
  'mohamedelabsy.biz@gmail.com',
  'mohamedelabsy.biz@gmail.com'.toLowerCase(),
]);

/* Addresses that are approved as authors by scripts/ci/commit-author-guard.js. A clone configured
   with one of these is somebody's own identity and is left exactly as it is. */
const APPROVED_TEAMMATE_EMAILS = new Set([
  '112729729+hager678@users.noreply.github.com',
  'arh726002@gmail.com',
  'abdulrahman.masoud.work@gmail.com',
]);

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

function tryGit(args, cwd) {
  try { return git(args, cwd); } catch (e) { return null; }
}

/**
 * Pin the identity in `root`. Returns the list of changes it made, one short sentence each, so a
 * caller - the prepare script or a test - can say what happened instead of guessing.
 */
function pin(root = process.cwd(), log = () => {}) {
  const changes = [];
  const local = tryGit(['rev-parse', '--show-toplevel'], root);
  if (!local) {
    log('[identity] not a git clone; nothing to pin');
    return changes;
  }

  const email = (tryGit(['config', '--local', 'user.email'], root) || '').toLowerCase();
  const name = tryGit(['config', '--local', 'user.name'], root) || '';

  if (!email || WRONG_IDENTITIES.has(email)) {
    if (APPROVED_TEAMMATE_EMAILS.has(email)) {
      log(`[identity] ${email} is an approved teammate address; left alone`);
    } else {
      git(['config', '--local', 'user.name', CANONICAL_AUTHOR_NAME], root);
      git(['config', '--local', 'user.email', CANONICAL_AUTHOR_EMAIL], root);
      const was = email ? `${name} <${email}>` : 'unset';
      changes.push(`identity: ${was} -> ${CANONICAL_AUTHOR_NAME} <${CANONICAL_AUTHOR_EMAIL}>`);
      log(`[identity] pinned ${was} to ${CANONICAL_AUTHOR_NAME} <${CANONICAL_AUTHOR_EMAIL}>`);
    }
  } else {
    log(`[identity] ${name} <${email}> is configured locally; left alone`);
  }

  const hooks = tryGit(['config', '--local', 'core.hooksPath'], root);
  if (hooks !== '.githooks') {
    git(['config', '--local', 'core.hooksPath', '.githooks'], root);
    changes.push(`hooks: core.hooksPath ${hooks || '(unset)'} -> .githooks`);
    log('[identity] core.hooksPath set to .githooks, so the pre-commit check runs');
  }
  return changes;
}

/** The identity a commit made in `root` right now would carry. */
function effectiveIdentity(root = process.cwd()) {
  return {
    name: tryGit(['config', 'user.name'], root) || '',
    email: (tryGit(['config', 'user.email'], root) || '').toLowerCase(),
  };
}

/** Whether that identity is one this repository accepts on a hand-made commit. */
function isApproved(identity) {
  const { name, email } = identity;
  if (email === CANONICAL_AUTHOR_EMAIL.toLowerCase()) {
    return name.toLowerCase() === CANONICAL_AUTHOR_NAME.toLowerCase();
  }
  return APPROVED_TEAMMATE_EMAILS.has(email);
}

module.exports = {
  CANONICAL_AUTHOR_NAME,
  CANONICAL_AUTHOR_EMAIL,
  APPROVED_TEAMMATE_EMAILS,
  WRONG_IDENTITIES,
  pin,
  effectiveIdentity,
  isApproved,
};

if (require.main === module) {
  const root = process.argv[2] || process.cwd();
  const changes = pin(root, (line) => console.log(line));
  if (!changes.length) console.log('[identity] nothing to change');
}
