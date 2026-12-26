'use strict';
/**
 * A health probe for a database that is down has to answer quickly, and has to leave nothing behind.
 *
 * WHY. /api/v1/health is a readiness probe: Kubernetes calls it every ten seconds per replica. It
 * used to call mongo.health(), which reused the application's cached client - so with MongoDB
 * stopped the probe waited out the application's five-second selection timeout (measured: 5.01s),
 * and the k8s readiness probe is `timeoutSeconds: 5` (deploy/k8s/05-backend.yaml:86). The pod therefore
 * flapped between "not ready" and "probe timed out" instead of settling on "not ready". Every
 * failed probe also built a MongoClient that was never closed, so a database that stayed down
 * leaked one client per probe.
 *
 * The probe now makes its own connection with a short selection timeout and closes it. This file
 * pins both halves: the time it takes to say "down", and that the application's own connection is
 * not disturbed by a failed probe.
 */
const test = require('node:test');
const assert = require('node:assert');

// a port nothing listens on (binding 1 needs root): the probe finds no server, the way a stopped
// MongoDB presents itself
process.env.MONGO_URI = 'mongodb://127.0.0.1:1';
process.env.MONGO_PROBE_TIMEOUT_MS = '700';

const mongo = require('../../backend/db/mongo');

test('a stopped MongoDB is reported in about the probe budget, not the application timeout', async () => {
  const started = Date.now();
  await assert.rejects(() => mongo.health(), /ECONNREFUSED|Server selection timed out|connect/i);
  const took = Date.now() - started;
  assert.ok(took < 3000, `the probe answered in ${took}ms; the application client's 5s timeout is what this replaces`);
});

test('a failed probe leaves the application connection alone', () => {
  // getDb() is what every request path uses. A probe that reached into that state and left it
  // half-open would turn one down database into "MongoDB not connected yet" for unrelated routes.
  assert.throws(() => mongo.getDb(), /not connected yet/);
});

test('the probe answers "down" every time, not only the first time', async () => {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await assert.rejects(() => mongo.health());
  }
  assert.throws(() => mongo.getDb(), /not connected yet/);
});
