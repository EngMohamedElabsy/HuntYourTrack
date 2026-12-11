'use strict';
/**
 * Which data layer this process serves.
 *
 *   DATABASE_MODE=auto  (default) use MySQL when it answers, otherwise serve the
 *                       dataset that ships in frontend/data
 *   DATABASE_MODE=full  always the MySQL + MongoDB stack
 *   DATABASE_MODE=lite  always the file-backed dataset
 *
 * The API paths and the response bodies are the same in both modes, so the
 * frontend needs no configuration either way.
 */
const env = require('./config/env');

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(Object.assign(new Error(`${label} did not answer within ${ms}ms`), { code: 'ETIMEOUT' }));
    }, ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

async function resolveMode() {
  const configured = env.databaseMode;
  if (configured === 'lite') return { mode: 'lite', reason: 'DATABASE_MODE=lite' };
  if (configured === 'full') return { mode: 'full', reason: 'DATABASE_MODE=full' };

  const probeMs = Number(process.env.MODE_PROBE_MS || 4000);
  try {
    const { one } = require('./db/mysql');
    await withTimeout(one('SELECT 1 AS ok'), probeMs, 'MySQL');
    return { mode: 'full', reason: `MySQL answered at ${env.mysql.host}:${env.mysql.port}` };
  } catch (err) {
    /* A person on a fresh clone has no .env, so the probe looks at 3306 while this repository's own
       stack publishes MySQL on 3307, and the only thing they see is "unreachable". The hint names
       the fix rather than leaving them to guess it; it is printed only when the mode was decided
       by the probe, never when somebody asked for lite on purpose. */
    return {
      mode: 'lite',
      reason: `MySQL unreachable at ${env.mysql.host}:${env.mysql.port} (${err.code || err.message})`,
      hint: [
        'If you meant to run the full stack: this repository publishes MySQL on 3307, not 3306.',
        '.env.example already carries the right values — copy it and start again:',
        '  cp .env.example .env   then   npm start',
      ],
    };
  }
}

module.exports = { resolveMode };
