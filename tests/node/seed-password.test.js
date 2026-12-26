'use strict';
/**
 * The seed's password decision, as a pure function.
 *
 * Two behaviours are load-bearing and neither had a test. A re-seed on a laptop has to put the demo
 * seats back on the password the repository publishes - a database seeded once with a different
 * DEMO_PASSWORD used to keep that hash forever, and the documented password then failed as if it had
 * been typed wrong. A deployment must never have a password overwritten and must never fall back to
 * the literal in this repository, and "NODE_ENV is unset" counts as a deployment for that purpose:
 * a container that forgot to set it is not a statement that this is somebody's laptop.
 */
const test = require('node:test');
const assert = require('node:assert');
const { demoPasswordPlan, DOCUMENTED } = require('../../backend/lib/seed-password');

const generated = () => 'GENERATED-FOR-THIS-RUN';

test('an existing demo seat outside production is reset to the documented password', () => {
  for (const NODE_ENV of ['development', 'test', 'local']) {
    const plan = demoPasswordPlan({ NODE_ENV }, generated);
    assert.equal(plan.allowReset, true, `${NODE_ENV} allows the reset`);
    assert.equal(plan.value, DOCUMENTED, `${NODE_ENV} keeps the documented password`);
    assert.equal(plan.isProduction, false);
    assert.equal(plan.why, 'the documented demo password');
  }
});

test('in production an existing seat is never touched and no default is applied', () => {
  const plan = demoPasswordPlan({ NODE_ENV: 'production' }, generated);
  assert.equal(plan.allowReset, false, 'production never overwrites a password');
  assert.notEqual(plan.value, DOCUMENTED, 'production never falls back to the repository literal');
  assert.equal(plan.value, 'GENERATED-FOR-THIS-RUN', 'production generates and prints instead');
  assert.equal(plan.why, 'generated for this run: DEMO_PASSWORD was not set');
});

test('an unset NODE_ENV is not a non-production signal', () => {
  const plan = demoPasswordPlan({}, generated);
  assert.equal(plan.allowReset, false, 'a deployment that forgot NODE_ENV must not reset passwords');
  assert.equal(plan.explicitNonProduction, false);
  assert.equal(plan.isProduction, false, 'it is not production either, so creation keeps the documented constant');
  assert.equal(plan.value, DOCUMENTED);
});

test('a set DEMO_PASSWORD wins everywhere and is still never applied over a production seat', () => {
  const dev = demoPasswordPlan({ NODE_ENV: 'development', DEMO_PASSWORD: 'ChosenByTheOperator1' }, generated);
  assert.equal(dev.value, 'ChosenByTheOperator1');
  assert.equal(dev.allowReset, true, 'outside production the operator password is re-applied too');
  assert.equal(dev.why, 'from DEMO_PASSWORD');

  const prod = demoPasswordPlan({ NODE_ENV: 'production', DEMO_PASSWORD: 'ChosenByTheOperator1' }, generated);
  assert.equal(prod.value, 'ChosenByTheOperator1');
  assert.equal(prod.allowReset, false, 'production still never overwrites');
});

test('a blank DEMO_PASSWORD counts as unset', () => {
  const blank = demoPasswordPlan({ NODE_ENV: 'development', DEMO_PASSWORD: '' }, generated);
  assert.equal(blank.set, false);
  assert.equal(blank.value, DOCUMENTED);
});

test('both seeders ask the one rule instead of holding their own copy', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const file of ['backend/seed/seed.js', 'backend/seed/test-accounts.js']) {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
    assert.match(source, /require\('\.\.\/lib\/seed-password'\)/, `${file} asks backend/lib/seed-password.js`);
    assert.doesNotMatch(source, /'HuntYourTrack2026!'/, `${file} does not hold the documented password itself`);
  }
  const testAccounts = fs.readFileSync(path.join(__dirname, '..', '..', 'backend/seed/test-accounts.js'), 'utf8');
  assert.match(testAccounts, /TEST_PASSWORD_PLAN\.allowReset/, 'the test seats are reset under the same rule');
  assert.match(testAccounts, /out\.reset\.push/, 'and the reset is reported rather than done in silence');
});
