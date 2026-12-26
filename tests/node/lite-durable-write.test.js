/**
 * Lite mode must not answer "stored" for a row that is still only in memory.
 *
 * The state file used to be written on a 50ms timer, so a route could return 200
 * and lose the row if the process died before the timer fired. This kills the
 * child process at the moment the 201 comes back and then looks for the row: a
 * write-behind store fails here, a store that writes before answering passes.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const STATE_FILE = path.join(os.tmpdir(), `hyt-durable-write-${process.pid}.json`);
const EMAIL = 'durable.write@university.edu.eg';

test('an account the API said it created survives the process dying at once', () => {
  fs.rmSync(STATE_FILE, { force: true });

  const script = `
    process.env.DATABASE_MODE = 'lite';
    process.env.LITE_STATE_FILE = ${JSON.stringify(STATE_FILE)};
    const { createApp } = require(${JSON.stringify(path.join(__dirname, '..', '..', 'backend', 'app'))});
    // createApp defaults to the full stack; lite has to be asked for explicitly
    const server = createApp({ mode: 'lite' }).listen(0, '127.0.0.1', async () => {
      const base = 'http://127.0.0.1:' + server.address().port;
      const res = await fetch(base + '/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: ${JSON.stringify(EMAIL)}, password: 'Passw0rd!2345', name: 'Durable Write' }),
      });
      if (res.status !== 201) {
        console.error('register answered ' + res.status + ': ' + (await res.text()));
        process.exit(2);
      }
      process.exit(0);
    });
  `;

  const child = spawnSync(process.execPath, ['-e', script], { encoding: 'utf8', timeout: 20000 });
  assert.strictEqual(child.status, 0, `the child process failed: ${child.stderr || child.stdout}`);

  const raw = fs.readFileSync(STATE_FILE, 'utf8');
  const state = JSON.parse(raw);
  const stored = (state.users || []).find((u) => u.email === EMAIL);
  assert.ok(stored, 'the account the API said it created is in the state file after an immediate kill');
});
