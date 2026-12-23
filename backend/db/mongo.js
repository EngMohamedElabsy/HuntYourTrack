'use strict';
const { MongoClient } = require('mongodb');
const env = require('../config/env');

let client = null;
let db = null;

async function connect() {
  if (db) return db;
  client = new MongoClient(env.mongo.uri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  db = client.db(env.mongo.db);
  return db;
}

function getDb() {
  if (!db) throw new Error('MongoDB not connected yet');
  return db;
}

function collections() {
  const d = getDb();
  return {
    courseDetails: d.collection('course_details'),
    localizations: d.collection('course_localizations'),
    threads: d.collection('message_threads'),
    events: d.collection('event_log'),
    savedSearches: d.collection('saved_searches'),
    taxonomies: d.collection('taxonomies'),
  };
}

/* How long the health probe may spend finding a server. The application client keeps the driver's
 * default five seconds (backend/db/mongo.js connect()), because a real request would rather wait
 * than fail; a probe would rather fail than hang. Measured: with MongoDB stopped, /api/v1/health
 * took 5.01s - and the Kubernetes readiness probe is timeoutSeconds: 5 (deploy/k8s/05-backend.yaml:86),
 * so the pod flapped at exactly that boundary instead of settling on "not ready". */
const PROBE_TIMEOUT_MS = Number(process.env.MONGO_PROBE_TIMEOUT_MS || 1500);

async function health() {
  const started = Date.now();
  /* Its own client, closed on the way out. This used to reuse the application's cached client, and
   * that had two costs: a stopped server left every probe waiting out the app client's five-second
   * selection timeout, and each failed probe built a MongoClient that was never closed - a probe
   * every ten seconds leaked one for as long as the database stayed down. A probe should also be
   * measuring a connection it just made, not one that happened to be open. */
  const probe = new MongoClient(env.mongo.uri, { serverSelectionTimeoutMS: PROBE_TIMEOUT_MS });
  try {
    await probe.connect();
    const d = probe.db(env.mongo.db);
    const ping = await d.command({ ping: 1 });
    const collectionsList = await d.listCollections().toArray();
    const counts = {};
    for (const c of collectionsList) {
      counts[c.name] = await d.collection(c.name).estimatedDocumentCount();
    }
    return {
      connected: ping.ok === 1,
      engine: 'mongodb',
      version: (await d.admin().serverInfo()).version,
      database: d.databaseName,
      collections: counts,
      latencyMs: Date.now() - started,
    };
  } finally {
    await probe.close().catch(() => {});
  }
}

async function logEvent(type, payload = {}) {
  try {
    const { events } = collections();
    await events.insertOne({ type, at: new Date(), ...payload });
  } catch (err) {
    // Audit logging must never break a request.
    console.error('[mongo] event log failed:', err.message);
  }
}

async function close() {
  if (client) await client.close();
  client = null;
  db = null;
}

module.exports = { connect, getDb, collections, health, logEvent, close };
