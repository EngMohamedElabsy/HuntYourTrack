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

async function health() {
  const started = Date.now();
  const d = await connect();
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
