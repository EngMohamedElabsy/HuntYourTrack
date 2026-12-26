/**
 * HuntYourTrack — Hybrid Database Connector (MySQL 8.0 + MongoDB)
 * Connects to live MySQL & MongoDB instances via .env credentials,
 * with graceful fallback for offline unit tests.
 */

const fs = require('fs');
const path = require('path');

try {
    require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '.env') });
} catch {
    // dotenv optional if environment variables are injected by Docker/K8s
}

// One place resolves the Mongo database name (config/env.js), because two places is how the
// API came to read a different database than the seed wrote whenever only MONGO_DB was set.
const env = require('./env');
const { passwordOf, safeText } = require('../lib/log-endpoint');

let mysql2 = null;
let MongoClient = null;
try { mysql2 = require('mysql2/promise'); } catch { mysql2 = null; }
try { ({ MongoClient } = require('mongodb')); } catch { MongoClient = null; }

let mysqlPool = null;
let mysqlAvailable = null;
let lastMysqlCheck = 0;

let mongoClient = null;
let mongoDb = null;
let mongoAvailable = null;
let lastMongoCheck = 0;
/* The error that made the last connect fail. A caller that gets null back from getMongoDb() has no
   way to know whether the driver is missing, the password was refused or the port is closed, and the
   start-up refusal is built from that difference. Kept here because this is where the connect is. */
let lastMongoFailure = null;

const CHECK_RETRY_MS = 10000;

async function getMysqlPool() {
    if (!mysql2 || !process.env.MYSQL_HOST || !process.env.MYSQL_USER) {
        return null;
    }
    const now = Date.now();
    if (mysqlAvailable === false && now - lastMysqlCheck < CHECK_RETRY_MS) {
        return null;
    }

    if (!mysqlPool) {
        mysqlPool = mysql2.createPool({
            host: process.env.MYSQL_HOST || '127.0.0.1',
            port: Number(process.env.MYSQL_PORT || 3306),
            user: process.env.MYSQL_USER,
            password: process.env.MYSQL_PASSWORD || '',
            database: process.env.MYSQL_DB || 'huntyourtrack',
            waitForConnections: true,
            connectionLimit: 10,
            connectTimeout: 2500,
            /* A DATE column is a day, not an instant: read it as the string the database holds,
               exactly as backend/db/mysql.js does, or a DATE comes back as a JS Date at local
               midnight and every reader that formats it prints the day before. */
            dateStrings: true,
            timezone: 'Z'
        });
    }

    if (mysqlAvailable !== true) {
        lastMysqlCheck = now;
        try {
            const conn = await mysqlPool.getConnection();
            await conn.ping();
            conn.release();
            mysqlAvailable = true;
        } catch {
            mysqlAvailable = false;
            return null;
        }
    }

    return mysqlPool;
}

/* The shipped file is the truth; the collection is its mirror. Seeding only when the
 * collection is empty is not enough: a collection seeded from an older copy of the
 * file stays wrong for ever, and looks like data. So every startup compares the ids
 * and re-seeds when they disagree, and says so in the log.
 *
 * The opportunity file holds 309 rows with 309 distinct ids, one posting per id, and the
 * collection has a unique index on id, so the comparison is on the distinct set. */
function distinctIds(rows) {
    return [...new Set(rows.map((row) => String(row.id)))].sort();
}

async function reconcileCollection(collection, documents, label) {
    const existing = await collection.find({}, { projection: { id: 1, _id: 0 } }).toArray();
    const held = distinctIds(existing);
    const shipped = distinctIds(documents);
    const duplicates = documents.length - shipped.length;
    if (held.length === shipped.length && held.every((id, i) => id === shipped[i])) {
        return { changed: false, held: held.length, shipped: documents.length, inserted: 0, duplicates };
    }
    await collection.deleteMany({});
    // The unique index on id would reject a repeat, and an ordered insert stops at the
    // first one, so insert one document per id rather than per row.
    const seen = new Set();
    const unique = documents.filter((row) => {
        const id = String(row.id);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
    });
    const result = await collection.insertMany(unique, { ordered: false });
    const inserted = result.insertedCount;
    console.log(`[mongo] re-seeded ${label}: the collection held ${held.length} documents, the shipped file has ${shipped.length} distinct ids (${documents.length} rows, ${duplicates} repeated ids); ${inserted} documents inserted`);
    return { changed: true, held: held.length, shipped: documents.length, inserted, duplicates };
}

async function reconcileMongoCatalogue(db) {
    const seeded = { courses: { changed: false, inserted: 0 }, opportunities: { changed: false, inserted: 0 } };

    // The catalogue documents live in course_details, written by backend/seed/seed.js.
    // This file used to seed a second `courses` collection from database/mongodb, which
    // nothing read and which the legacy controller answered from instead of the seeded
    // 8,805 documents. One collection, one shape.

    // Two writers own this collection and they disagree, on purpose and by accident.
    //
    //   * the ingestion prune (scripts/ingestion/reverse-api-ingestion.js) deletes rows whose
    //     deadline has passed, so it wants the collection smaller than the file;
    //   * this reconcile treats the shipped file as the truth and, on any id mismatch, replaces
    //     the whole collection with it (deleteMany then insertMany below), so it wants the
    //     collection equal to the file.
    //
    // Which one ran last therefore decides the size: a prune leaves the collection short, and the
    // next app start puts every pruned row back. That is how the 287 blank-deadline rows removed
    // on 10 Dec 2026 came back, and why the collection read 45 after the run and 332 after the
    // restart. Not fixed here: the two need one policy (either the file is the truth and the prune
    // writes the file, or the collection is the truth and the reconcile stops restoring), and that
    // is a decision about what the site should ship, not a line to change at the end of a night.
    const oppsCol = db.collection('opportunities');
    await oppsCol.createIndex({ id: 1 }, { unique: true });
    await oppsCol.createIndex({ discipline: 1, type: 1, deadline: 1 });
    // database/registry/opportunities.json is the input the seed reads and the copy the fallback
    // ships in frontend/data. One list, one count, whichever store answers.
    const oppsPath = path.resolve(__dirname, '..', '..', 'database', 'registry', 'opportunities.json');
    if (fs.existsSync(oppsPath)) {
        const documents = JSON.parse(fs.readFileSync(oppsPath, 'utf-8'));
        if (Array.isArray(documents) && documents.length > 0) {
            seeded.opportunities = await reconcileCollection(oppsCol, documents, 'opportunities');
        }
    }
    return seeded;
}

let connectPromise = null;

async function getMongoDb() {
    if (!MongoClient || !process.env.MONGO_URI) {
        return null;
    }
    const now = Date.now();
    if (mongoAvailable === false && now - lastMongoCheck < CHECK_RETRY_MS) {
        return null;
    }

    if (mongoDb && mongoAvailable === true) {
        return mongoDb;
    }

    // One connect per process: a second caller while the first is still connecting
    // waits for that same attempt instead of starting a second client and a second
    // seed of the same documents.
    if (connectPromise) return connectPromise;

    lastMongoCheck = now;
    connectPromise = (async () => {
        try {
            mongoClient = new MongoClient(process.env.MONGO_URI, {
                serverSelectionTimeoutMS: 2500,
                connectTimeoutMS: 2500
            });
            await mongoClient.connect();
            const db = mongoClient.db(env.mongo.db);
            await db.command({ ping: 1 });
            const seeded = await reconcileMongoCatalogue(db);
            mongoDb = db;
            mongoAvailable = true;
            if (seeded.courses.changed || seeded.opportunities.changed) {
                console.log(`[mongo] connected to ${db.databaseName}; the mirror was behind and has been re-seeded (courses ${seeded.courses.inserted}, opportunities ${seeded.opportunities.inserted} inserted)`);
            } else {
                console.log(`[mongo] connected to ${db.databaseName}; the mirror matches the shipped files (${seeded.opportunities.held} opportunities)`);
            }
            return db;
        } catch (err) {
            // Said out loud, with the reason: a seed that throws used to look exactly
            // like a machine with no MongoDB, and the API quietly served the smaller
            // file instead of the list the site shows.
            lastMongoFailure = err;
            /* Full mode does not serve that file: it refuses to start a few lines later. Saying the
               API will serve it is only true of the modes that can fall back, and a line that
               promises a fallback which then does not happen is worse than no line. */
            const canFallBack = String(process.env.DATABASE_MODE || '').trim().toLowerCase() !== 'full';
            console.warn(canFallBack
                ? `[mongo] not available, the API will serve the JSON in database/mongodb: ${safeText(err && err.message ? err.message : err, [passwordOf(env.mongo.uri)])}`
                : `[mongo] not available: ${safeText(err && err.message ? err.message : err, [passwordOf(env.mongo.uri)])}`);
            mongoAvailable = false;
            mongoDb = null;
            return null;
        } finally {
            connectPromise = null;
        }
    })();
    return connectPromise;
}

// Called once at startup in full mode so the first visitor does not pay for the
// first connect and the catalogue insert. Safe to call more than once.
async function warmMongoCatalogue() {
    const started = Date.now();
    const db = await getMongoDb();
    if (db) {
        const opportunities = await db.collection('opportunities').countDocuments().catch(() => null);
        console.log(`[mongo] catalogue ready in ${Date.now() - started}ms (${opportunities === null ? 'count unavailable' : opportunities + ' opportunity documents'})`);
    } else {
        console.warn(`[mongo] catalogue not warmed after ${Date.now() - started}ms; the API serves database/registry/opportunities.json`);
    }
    return db;
}

async function getDbHealth() {
    const [mysql, mongo] = await Promise.all([getMysqlPool(), getMongoDb()]);
    return {
        mysql: mysql ? 'connected' : 'fallback',
        mongodb: mongo ? 'connected' : 'fallback'
    };
}

module.exports = {
    getMysqlPool,
    getMongoDb,
    lastMongoError: () => lastMongoFailure,
    warmMongoCatalogue,
    getDbHealth
};
