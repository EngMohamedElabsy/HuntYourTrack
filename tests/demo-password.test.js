'use strict';
/**
 * The demo accounts' password is not a value from the repository.
 *
 * WHY. `docker-compose.yml` defaulted `DEMO_PASSWORD` to `HuntYourTrack2026!` and `backend/seed/
 * seed.js` fell back to the same string, so a deployment that never set the variable shipped two
 * real accounts (student and employer) whose password anyone reading the repository knows. A demo
 * seat is still an account: it signs in, it writes, it holds a profile.
 *
 * What it does now: a set value wins, a deployment with no value gets one generated at seed time and
 * printed once in the seed's own output, and a laptop keeps the documented demo password so
 * `npm run seed` still gives a login you already know.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { resolveDemoPassword, generate, DEVELOPMENT_DEMO_PASSWORD } = require('../backend/lib/demo-password');

const ROOT = path.join(__dirname, '..');

test('a deployment that sets nothing gets a generated password, not the repository one', () => {
  const first = resolveDemoPassword({ NODE_ENV: 'production' });
  assert.strictEqual(first.generated, true);
  assert.notStrictEqual(first.password, DEVELOPMENT_DEMO_PASSWORD, 'the published value must not reach a deployment');
  assert.ok(first.password.length >= 16, `generated passwords are long enough to matter, got ${first.password.length}`);
  const second = resolveDemoPassword({ NODE_ENV: 'production' });
  assert.notStrictEqual(first.password, second.password, 'each run makes its own, so a leaked log line is not a standing credential');
});

test('a blank value in a deployment is treated as unset, not as an empty password', () => {
  const blank = resolveDemoPassword({ NODE_ENV: 'production', DEMO_PASSWORD: '   ' });
  assert.strictEqual(blank.generated, true);
  assert.notStrictEqual(blank.password.trim(), '');
});

test('a set value wins, in production and out', () => {
  const chosen = resolveDemoPassword({ NODE_ENV: 'production', DEMO_PASSWORD: 'Chosen-Demo-Pass-2026' });
  assert.deepStrictEqual([chosen.password, chosen.generated], ['Chosen-Demo-Pass-2026', false]);
  const dev = resolveDemoPassword({ DEMO_PASSWORD: 'Local-Demo-Pass' });
  assert.strictEqual(dev.password, 'Local-Demo-Pass');
});

test('a laptop keeps the documented demo password', () => {
  assert.strictEqual(resolveDemoPassword({}).password, DEVELOPMENT_DEMO_PASSWORD);
  assert.strictEqual(resolveDemoPassword({ NODE_ENV: 'development' }).password, DEVELOPMENT_DEMO_PASSWORD);
});

test('generate makes a different password every time', () => {
  const made = new Set(Array.from({ length: 20 }, () => generate()));
  assert.strictEqual(made.size, 20);
});

test('the compose file no longer carries a demo password', () => {
  const compose = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
  assert.ok(!compose.includes(DEVELOPMENT_DEMO_PASSWORD), 'the published demo password is not in docker-compose.yml');
  assert.match(compose, /DEMO_PASSWORD: \$\{DEMO_PASSWORD:-\}/, 'compose passes DEMO_PASSWORD through without a default');
});

test('the seed prints the password it generated, so a person can still sign in', () => {
  const seed = fs.readFileSync(path.join(ROOT, 'backend', 'seed', 'seed.js'), 'utf8');
  assert.match(seed, /resolveDemoPassword\(process\.env\)/, 'the seed asks the resolver instead of holding a constant');
  assert.match(seed, /\[seed\] demo password: \$\{demoPassword\.password\}/, 'the seed still prints the password');
  assert.match(seed, /demoPassword\.generated \?/, 'and says when it made one up for this run');
  assert.ok(!/DEMO_PASSWORD \|\| 'HuntYourTrack2026!'/.test(seed), 'the constant fallback is gone from the seed');
});

test('a re-seed prints no password, because the value it would print matches nothing', () => {
  const seed = fs.readFileSync(path.join(ROOT, 'backend', 'seed', 'seed.js'), 'utf8');
  /* Resolving at import time generated a fresh password on every run, including a run that created
     nothing: the printed value then belonged to no account. It is resolved only when an account is
     actually created, and the print is guarded by whether that happened. */
  assert.match(seed, /let demoPassword = null;/, 'the password is resolved lazily');
  assert.match(seed, /if \(!demoPassword\) demoPassword = resolveDemoPassword/, 'and only once, when an account is being created');
  assert.match(seed, /if \(demoPassword\) \{[\s\S]{0,400}already existed, so their passwords are unchanged/, 'a run that created nothing says so instead of printing a stale value');
});

test('the password is printed and never written to a file', () => {
  const seed = fs.readFileSync(path.join(ROOT, 'backend', 'seed', 'seed.js'), 'utf8');
  assert.ok(!seed.includes('writeFileSync'), 'the seed writes no file at all, so the password cannot land in one');
  assert.ok(!/JSON\.stringify\([^)]*demoPassword/.test(seed), 'and it is not serialised into the run summary either');
});
