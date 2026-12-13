'use strict';
/**
 * Production has no token secret from the repository.
 *
 * WHY. `backend/config/env.js` read `process.env.TOKEN_SECRET || 'huntyourtrack-local-development-
 * secret'`. That constant is committed, and it is the value `backend/lib/token.js` signs bearer
 * tokens with, so a deployment that forgot the variable came up healthy and signed tokens anyone who
 * can read the repository could forge for any account. `backend/controllers/auth.controller.js` had
 * its own production refusal, which made the gap harder to see: the controller refused, but the
 * token library had already been handed the public value.
 *
 * A laptop still needs no configuration, so the constant survives - gated on the environment, where
 * production cannot reach it. These tests pin both halves: the refusal, and the fact that the
 * fallback is not what a production process uses even when it is reachable by import.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { resolveTokenSecret, DEVELOPMENT_TOKEN_SECRET, MIN_TOKEN_SECRET_LENGTH } = require('../backend/config/env');

test('production with no secret refuses, and the message says what to set', () => {
  assert.throws(() => resolveTokenSecret({ NODE_ENV: 'production' }), (err) => {
    assert.match(err.message, /TOKEN_SECRET is not set/);
    assert.match(err.message, /openssl rand -hex 32/, 'the message names a way to make one');
    assert.doesNotMatch(err.message, new RegExp(DEVELOPMENT_TOKEN_SECRET), 'and never prints the public value as if it were the answer');
    return true;
  });
});

test('production with a secret under the minimum refuses too', () => {
  assert.throws(() => resolveTokenSecret({ NODE_ENV: 'production', TOKEN_SECRET: 'x'.repeat(MIN_TOKEN_SECRET_LENGTH - 1) }),
    /at least 16 characters/);
});

test('production with a real secret uses it', () => {
  const secret = 'a'.repeat(MIN_TOKEN_SECRET_LENGTH);
  assert.strictEqual(resolveTokenSecret({ NODE_ENV: 'production', TOKEN_SECRET: secret }), secret);
});

test('outside production the laptop default still applies, and a set value wins', () => {
  assert.strictEqual(resolveTokenSecret({}), DEVELOPMENT_TOKEN_SECRET);
  assert.strictEqual(resolveTokenSecret({ NODE_ENV: 'development' }), DEVELOPMENT_TOKEN_SECRET);
  assert.strictEqual(resolveTokenSecret({ NODE_ENV: 'test', TOKEN_SECRET: 'short' }), DEVELOPMENT_TOKEN_SECRET,
    'a short value is ignored outside production rather than refused, which is what a test constant needs');
  assert.strictEqual(resolveTokenSecret({ NODE_ENV: 'development', TOKEN_SECRET: 'b'.repeat(20) }), 'b'.repeat(20));
});

test('the module itself exits in production without a secret, before anything can serve a request', () => {
  /* The unit above proves the decision; this proves the process. A refusal that only fires on the
     first sign-in would still let a deployment come up, pass its health check and look fine. */
  const root = path.join(__dirname, '..');
  const run = (env) => spawnSync(process.execPath, ['-e', "require('./backend/config/env')"], {
    cwd: root,
    encoding: 'utf-8',
    env: { PATH: process.env.PATH, ...env },
    timeout: 30000,
  });

  const refused = run({ NODE_ENV: 'production' });
  assert.notStrictEqual(refused.status, 0, 'a production process with no TOKEN_SECRET must not exit 0');
  assert.match(refused.stderr + refused.stdout, /TOKEN_SECRET is not set/);

  const started = run({ NODE_ENV: 'production', TOKEN_SECRET: 'c'.repeat(32) });
  assert.strictEqual(started.status, 0, started.stderr);
});
