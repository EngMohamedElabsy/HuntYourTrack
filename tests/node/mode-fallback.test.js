'use strict';
/**
 * The mode switch, and the fallback nobody asked for.
 *
 * WHY. DATABASE_MODE defaults to `auto`, which probes MySQL for four seconds and serves the shipped
 * dataset when it does not answer. That is the right default for a fresh clone and the wrong thing
 * to do silently in a deployment: the container answers /api/v1/health with 200 "ok", the pages
 * render, sign-in works, and every write lands in .data/lite-state.json inside the container, which
 * the next restart throws away. The trap is not hypothetical - .env.example sets `auto`, and
 * Dockerfile.app documents `docker run --env-file .env`.
 *
 * Two things change here. A fallback in production is refused at start-up rather than served, and
 * anywhere else it is loud and visible on /api/v1/health instead of being one line in a log.
 */
const test = require('node:test');
const assert = require('node:assert');

// a port nothing listens on (binding 1 needs root), so the auto probe fails the way a missing
// database does. The probe's own timeout bounds it either way.
process.env.MYSQL_HOST = '127.0.0.1';
process.env.MYSQL_PORT = '1';
process.env.MODE_PROBE_MS = '400';
process.env.DATABASE_MODE = 'auto';

const { resolveMode, rememberMode, modeInfo, fallbackRefusal } = require('../../backend/mode');

test('an explicit full mode is never overridden, whatever the database is doing', async () => {
  const resolved = await resolveMode('full');
  assert.equal(resolved.mode, 'full');
  assert.equal(resolved.fallback, false);
  assert.equal(fallbackRefusal(resolved, 'production'), null);
});

test('an explicit lite mode is a choice, not a fallback', async () => {
  const resolved = await resolveMode('lite');
  assert.equal(resolved.mode, 'lite');
  assert.equal(resolved.fallback, false);
  assert.equal(fallbackRefusal(resolved, 'production'), null, 'asking for lite in production is allowed');
});

test('auto against a database that does not answer falls back, and says it fell back', async () => {
  const resolved = await resolveMode('auto');
  assert.equal(resolved.mode, 'lite');
  assert.equal(resolved.fallback, true);
  assert.match(resolved.reason, /unreachable|ECONNREFUSED/i);
});

test('that fallback is refused in production, and the refusal names both ways out', async () => {
  const resolved = await resolveMode('auto');
  const refusal = fallbackRefusal(resolved, 'production');
  assert.ok(refusal, 'production must not start on a guess');
  assert.match(refusal, /DATABASE_MODE=full/);
  assert.match(refusal, /DATABASE_MODE=lite/);
});

test('a fallback the probe decided on is refused wherever it is handed to the guard', async () => {
  /* This used to say the fallback was refused in every environment, and that is not the whole
     contract any more: boot has one case where it is not refused - an empty machine, nothing
     listening on the MySQL port or the MongoDB port - which serves the shipped dataset loudly
     rather than leaving a fresh clone unusable. tests/node/boot-fallback.test.js pins that, both
     halves of it. What this test asserts is the guard itself, which has not moved: every fallback
     handed to it is refused, in every environment, so production cannot serve the dataset and no
     process can serve it without saying so. Boot decides whether the empty machine reaches the
     guard at all; a machine where either database answers still does. */
  const resolved = await resolveMode('auto');
  for (const nodeEnv of ['development', 'test', 'production']) {
    const refusal = fallbackRefusal(resolved, nodeEnv);
    assert.ok(refusal, `the fallback must be refused in ${nodeEnv}`);
    assert.match(refusal, /refusing to start/);
    assert.match(refusal, /DATABASE_MODE=lite/);
  }
});

test('what the process decided is readable, and reads as no-fallback before it decides', () => {
  assert.deepEqual(modeInfo(), { mode: null, fallback: false, reason: '' });
  rememberMode({ mode: 'lite', fallback: true, reason: 'MySQL unreachable at 127.0.0.1:1' });
  const info = modeInfo();
  assert.equal(info.mode, 'lite');
  assert.equal(info.fallback, true);
  assert.match(info.reason, /unreachable/);
  rememberMode({ mode: 'full' });
  assert.equal(modeInfo().fallback, false);
});

/* ---- the health surface ---------------------------------------------------------------------- */

test('/api/v1/health in lite mode carries the fallback, so a deployment can see it', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-mode-test-${process.pid}.json`);
  const { createApp } = require('../../backend/app');

  const app = createApp({ mode: 'lite' });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    rememberMode({ mode: 'lite', fallback: true, reason: 'MySQL unreachable at 127.0.0.1:1 (ECONNREFUSED)' });
    const fell = await (await fetch(`${base}/api/v1/health`)).json();
    assert.equal(fell.mode, 'lite');
    assert.equal(fell.fallback, true);
    assert.match(fell.fallbackReason, /unreachable/);
    assert.match(fell.warning, /nothing written here reaches a database/);

    rememberMode({ mode: 'lite', fallback: false, reason: 'DATABASE_MODE=lite' });
    const chosen = await (await fetch(`${base}/api/v1/health`)).json();
    assert.equal(chosen.fallback, false);
    assert.strictEqual(chosen.fallbackReason, null);
    assert.strictEqual(chosen.warning, null);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch { /* never written */ }
  }
});
