'use strict';
/**
 * The commit identity is pinned by the clone, not corrected after every commit.
 *
 * Three landings on 24 December arrived with an author that is not this repository's: a merge
 * authored agent@instinct.com (the image's /etc/gitconfig default) and seven commits authored the
 * owner's personal gmail, which GitHub accepts on his account and CI refuses as an author on a
 * hand-made commit. Each was corrected by hand with `git commit --amend --reset-author`, which
 * fixes the commit and leaves the clone writing the same wrong identity on the next one.
 *
 * These tests are about the pin: scripts/ci/commit-identity.js sets the canonical pair in a clone
 * configured with a known-wrong address, leaves an approved teammate's own address exactly as it
 * is, and .githooks/pre-commit refuses to write a commit from a clone that would author it wrong.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = require('../paths').ROOT;
const identity = require('../../scripts/ci/commit-identity.js');

function tempRepo(config = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-identity-'));
  const git = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(['init', '-q', '.']);
  // The hook and the module it requires, exactly as the repository ships them
  fs.mkdirSync(path.join(dir, 'scripts', 'ci'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'ci', 'commit-identity.js'), path.join(dir, 'scripts', 'ci', 'commit-identity.js'));
  fs.mkdirSync(path.join(dir, '.githooks'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, '.githooks', 'pre-commit'), path.join(dir, '.githooks', 'pre-commit'));
  fs.chmodSync(path.join(dir, '.githooks', 'pre-commit'), 0o755);
  Object.entries(config).forEach(([k, v]) => git(['config', '--local', k, v]));
  return { dir, git };
}

test('a clone configured with the image default is pinned to the canonical pair', () => {
  const { dir, git } = tempRepo({ 'user.name': 'Instinct Agent', 'user.email': 'agent@instinct.com' });
  const changes = identity.pin(dir, () => {});
  assert.strictEqual(git(['config', '--local', 'user.email']), identity.CANONICAL_AUTHOR_EMAIL);
  assert.strictEqual(git(['config', '--local', 'user.name']), identity.CANONICAL_AUTHOR_NAME);
  assert.strictEqual(git(['config', '--local', 'core.hooksPath']), '.githooks', 'the pre-commit check is switched on');
  assert.ok(changes.some((c) => /identity:/.test(c)), 'it says what it changed');
  assert.ok(changes.some((c) => /hooks:/.test(c)), 'and that it switched the hook on');
});

test('a clone configured with the owner personal address is pinned, because CI refuses that author', () => {
  const { dir, git } = tempRepo({ 'user.name': 'Mohamed Elabsy', 'user.email': 'mohamedelabsy.biz@gmail.com' });
  identity.pin(dir, () => {});
  assert.strictEqual(git(['config', '--local', 'user.email']), identity.CANONICAL_AUTHOR_EMAIL);
});

test('an approved teammate address is left exactly as it is', () => {
  const teammate = [...identity.APPROVED_TEAMMATE_EMAILS][0];
  const { dir, git } = tempRepo({ 'user.name': 'A Teammate', 'user.email': teammate });
  identity.pin(dir, () => {});
  assert.strictEqual(git(['config', '--local', 'user.email']), teammate, 'a setup step must not overwrite a person');
  assert.strictEqual(git(['config', '--local', 'user.name']), 'A Teammate');
});

test('a second run changes nothing, so prepare can run on every install', () => {
  const { dir } = tempRepo({ 'user.email': 'agent@instinct.com', 'user.name': 'Instinct Agent' });
  identity.pin(dir, () => {});
  const again = identity.pin(dir, () => {});
  assert.deepStrictEqual(again, [], 'the pin is idempotent');
});

test('the pre-commit hook refuses a wrong identity and names the fix', () => {
  // The hook is run directly rather than through `git commit`, because an environment can switch
  // hooks off (this one resolves core.hooksPath to /dev/null), and a test that needed git to invoke
  // the hook would pass by not running it. What the hook does is the thing under test.
  const { dir } = tempRepo({ 'user.name': 'Instinct Agent', 'user.email': 'agent@instinct.com' });
  let refused = null;
  try {
    execFileSync('sh', [path.join(dir, '.githooks', 'pre-commit')], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    refused = e;
  }
  assert.ok(refused, 'the hook refused');
  const said = String(refused.stderr || '') + String(refused.stdout || '');
  assert.match(said, /commit refused/, 'it says what happened');
  assert.match(said, /agent@instinct\.com/, 'it names the identity it would have used');
  assert.match(said, /git config --local user\.email 251619937\+EngMohamedElabsy@users\.noreply\.github\.com/, 'it prints the command that fixes it');
});

test('the pre-commit hook lets the canonical pair through', () => {
  const { dir } = tempRepo({ 'user.name': identity.CANONICAL_AUTHOR_NAME, 'user.email': identity.CANONICAL_AUTHOR_EMAIL });
  const out = execFileSync('sh', [path.join(dir, '.githooks', 'pre-commit')], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.strictEqual(String(out).trim(), '', 'nothing is said and nothing is refused');
});

test('the CI guard refuses a commit authored with the owner personal address', () => {
  // The guard already refuses it - a commit made by hand with mohamedelabsy.biz@gmail.com is not
  // approved, and the address is allowed only as the author of a merge GitHub itself committed.
  // This pins that, because the pin above and the guard are the two ends of one rule: the clone
  // stops writing the wrong identity, and the guard stops it if a clone does anyway.
  const { dir, git } = tempRepo({ 'user.name': identity.CANONICAL_AUTHOR_NAME, 'user.email': identity.CANONICAL_AUTHOR_EMAIL });
  fs.writeFileSync(path.join(dir, 'a.txt'), 'one\n');
  git(['add', 'a.txt']);
  git(['commit', '-m', 'the base commit, authored right']);
  const before = git(['rev-parse', 'HEAD']);
  fs.writeFileSync(path.join(dir, 'b.txt'), 'two\n');
  git(['add', 'b.txt']);
  git(['-c', 'user.name=Mohamed Elabsy', '-c', 'user.email=mohamedelabsy.biz@gmail.com', 'commit', '-m', 'authored with the personal address']);
  const head = git(['rev-parse', 'HEAD']);
  let refused = null;
  try {
    execFileSync('node', [path.join(ROOT, 'scripts', 'ci', 'commit-author-guard.js')], {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GITHUB_EVENT_NAME: 'push', PUSH_BEFORE_SHA: before, PUSH_AFTER_SHA: head },
    });
  } catch (e) {
    refused = e;
  }
  assert.ok(refused, 'the guard refused the push');
  const said = String(refused.stderr || '') + String(refused.stdout || '');
  assert.match(said, /AUTHOR_IDENTITY_REJECTED/, 'it names the commit');
  assert.match(said, /mohamedelabsy\.biz@gmail\.com/, 'and the address that is not approved');
});

test('the repository ships the pin, and no install hook runs it', () => {
  /* The pin is wired where commits leave - scripts/ci/push-main.sh runs it immediately before the
     push, which the test above holds - and NOT on npm install. It was a `prepare` script, and that
     broke the image build: the Dockerfile's dependency stage copies package.json and
     package-lock.json and nothing else, so `npm ci --omit=dev` ran prepare in a tree with no
     scripts/ci in it and died with "Cannot find module '/app/scripts/ci/commit-identity.js'".
     stack-smoke failed on that on 2a64b5d020, and a prepare hook also fires on a consumer's
     install of the package, which is not where this repository's commits are made. */
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const installHooks = ['preinstall', 'install', 'postinstall', 'prepare'].filter((hook) => pkg.scripts[hook]);
  assert.deepStrictEqual(installHooks, [], 'no install-time hook: ' + installHooks.join(', '));
  const runsPin = Object.entries(pkg.scripts).filter(([, command]) => /commit-identity\.js/.test(command));
  assert.deepStrictEqual(runsPin, [], 'no npm script runs the pin; the push step does');
  assert.ok(fs.existsSync(path.join(ROOT, '.githooks', 'pre-commit')), 'the hook is in the tree, not in one clone');
});

test('the guard refuses the personal address relayed through a push whose committer is GitHub', () => {
  // This is the case that reached a branch seven times on 24 December. The exception in the guard
  // was for the merge GitHub makes through the API, and it was written as "committer is GitHub" -
  // which also approves a commit somebody made by hand and relayed through a route that commits as
  // GitHub. A commit that is not a merge is a commit somebody made, whoever committed it.
  const { dir, git } = tempRepo({ 'user.name': identity.CANONICAL_AUTHOR_NAME, 'user.email': identity.CANONICAL_AUTHOR_EMAIL });
  fs.writeFileSync(path.join(dir, 'a.txt'), 'one\n');
  git(['add', 'a.txt']);
  git(['commit', '-m', 'base']);
  const before = git(['rev-parse', 'HEAD']);
  fs.writeFileSync(path.join(dir, 'b.txt'), 'two\n');
  git(['add', 'b.txt']);
  execFileSync('git', ['commit', '-m', 'personal address, github committer, not a merge'], {
    cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_AUTHOR_NAME: 'Mohamed Elabsy', GIT_AUTHOR_EMAIL: 'mohamedelabsy.biz@gmail.com', GIT_COMMITTER_NAME: 'GitHub', GIT_COMMITTER_EMAIL: 'noreply@github.com' },
  });
  const after = git(['rev-parse', 'HEAD']);
  let refused = null;
  try {
    execFileSync('node', [path.join(ROOT, 'scripts', 'ci', 'commit-author-guard.js')], {
      cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GITHUB_EVENT_NAME: 'push', PUSH_BEFORE_SHA: before, PUSH_AFTER_SHA: after },
    });
  } catch (e) { refused = e; }
  assert.ok(refused, 'a non-merge commit carrying the personal address is refused, whoever committed it');
  assert.match(String(refused.stderr || '') + String(refused.stdout || ''), /AUTHOR_IDENTITY_REJECTED/);
});

test('the guard still allows the merge GitHub makes, which is the exception it was written for', () => {
  const { dir, git } = tempRepo({ 'user.name': identity.CANONICAL_AUTHOR_NAME, 'user.email': identity.CANONICAL_AUTHOR_EMAIL });
  fs.writeFileSync(path.join(dir, 'a.txt'), 'one\n');
  git(['add', 'a.txt']);
  git(['commit', '-m', 'base']);
  git(['checkout', '-q', '-b', 'side']);
  fs.writeFileSync(path.join(dir, 'c.txt'), 'three\n');
  git(['add', 'c.txt']);
  git(['commit', '-m', 'side']);
  git(['checkout', '-q', 'master']);
  const before = git(['rev-parse', 'HEAD']);
  execFileSync('git', ['merge', '--no-ff', 'side', '-m', 'the merge GitHub makes'], {
    cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_AUTHOR_NAME: 'Mohamed Elabsy', GIT_AUTHOR_EMAIL: 'mohamedelabsy.biz@gmail.com', GIT_COMMITTER_NAME: 'GitHub', GIT_COMMITTER_EMAIL: 'noreply@github.com' },
  });
  const after = git(['rev-parse', 'HEAD']);
  const out = execFileSync('node', [path.join(ROOT, 'scripts', 'ci', 'commit-author-guard.js')], {
    cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GITHUB_EVENT_NAME: 'push', PUSH_BEFORE_SHA: before, PUSH_AFTER_SHA: after },
  });
  assert.match(String(out), /use an approved author identity/, 'the merge is not refused');
});

test('the push script refuses any author that is not the canonical pair exactly', () => {
  /* It used to repair a commit whose author was the image default or the owner's personal address,
     and to pass everything else - which is how "EngMohamedelabsy", one letter's case away from his
     name, reached a local branch on 27 December and looked right to everyone but him. A near-miss is
     worse than a bot name, so the script now compares the whole identity exactly and refuses, naming
     the sha and the string. This test checks the contract rather than the old list: the canonical
     pair appears as one string, the comparison is an equality, and the refusal names the fix. */
  const script = fs.readFileSync(path.join(ROOT, 'scripts', 'ci', 'push-main.sh'), 'utf8');
  assert.ok(script.includes(`${identity.CANONICAL_AUTHOR_NAME || 'EngMohamedElabsy'} <${identity.CANONICAL_AUTHOR_EMAIL || '251619937+EngMohamedElabsy@users.noreply.github.com'}>`)
    || script.includes('EngMohamedElabsy <251619937+EngMohamedElabsy@users.noreply.github.com>'),
    'push-main.sh carries the canonical pair as one string');
  assert.match(script, /\[ "\$ident" = "\$canonical" \]/, 'and compares it exactly, case included');
  assert.match(script, /refused: these commits do not carry the canonical author exactly/, 'the refusal says what is wrong');
  assert.match(script, /--reset-author/, 'and names the one command that fixes it');
  assert.match(script, /node scripts\/ci\/commit-identity\.js/, 'it pins the clone before it pushes');
});

test('the push script is executable and runs the pin first', () => {
  const p = path.join(ROOT, 'scripts', 'ci', 'push-main.sh');
  const mode = fs.statSync(p).mode;
  assert.ok(mode & 0o111, 'the script is executable');
  const text = fs.readFileSync(p, 'utf8');
  const pin = text.indexOf('node scripts/ci/commit-identity.js');
  const push = text.indexOf('git push');
  assert.ok(pin > -1 && push > -1 && pin < push, 'the identity is pinned before anything is pushed');
});

test('the mode git stores is the mode a fresh clone gets', () => {
  /* The check above reads this checkout's filesystem, and that is exactly how the mode went wrong
     unnoticed: the three files were 755 on the machine that wrote them and 100644 in the index, so
     the test passed here and CI's node suite failed on 2a64b5d020 with "the push script is
     executable and runs the pin first". A fresh clone gets what the index says, so the index is
     what this asserts. The hook matters as much as the script: git skips a hook that is not
     executable, silently, so a 100644 pre-commit is a gate that never fires and never says so. */
  const files = ['scripts/ci/push-main.sh', '.githooks/pre-commit', 'scripts/ci/commit-identity.js'];
  const listed = execFileSync('git', ['ls-files', '-s', '--', ...files], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n');
  const stored = new Map(listed.map((line) => {
    const [mode, , , file] = line.split(/\s+/);
    return [file, mode];
  }));
  files.forEach((file) => {
    assert.strictEqual(stored.get(file), '100755', `${file} is stored executable, not only executable in this checkout`);
  });
});

test('no workflow carries its own allow-list of author addresses', () => {  // Two lists kept in step with each other are the same disease as two copies of a count. The
  // workflow for this check carried its own grep allow-list beside scripts/ci/commit-author-guard.js,
  // and when the guard was narrowed on 24 December to approve the owner's personal address only on a
  // merge GitHub committed, the list went on approving it on any commit - so the two checks answered
  // the same question differently. The workflow runs the guard now. This fails if a second list
  // appears: an author-address pattern in a workflow means a second opinion about who may commit.
  const dir = path.join(ROOT, '.github', 'workflows');
  const offenders = [];
  fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).forEach((f) => {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    // an allow-list is a pattern listing addresses; naming one address in prose is not
    const allowish = /allow='\^?\(?[^']*noreply[^']*'/.test(text) || /allow=.*@users\\\.noreply/.test(text);
    const grepsAddresses = /grep\s+-[a-z]*E?i?v?[a-z]*\s+"\$\{?allow/.test(text);
    if (allowish || grepsAddresses) offenders.push(f);
  });
  assert.deepStrictEqual(offenders, [], 'these workflows carry their own author allow-list instead of running the guard: ' + offenders.join(', '));
});
