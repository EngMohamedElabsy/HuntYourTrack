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
            connectTimeout: 2500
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

async function seedMongoIfEmpty(db) {
    const coursesCol = db.collection('courses');
    await coursesCol.createIndex({ id: 1 }, { unique: true });
    await coursesCol.createIndex({ track: 1, faculty: 1, level: 1 });
    await coursesCol.createIndex({ title: 'text', description: 'text', provider: 'text', skills: 'text' });

    if ((await coursesCol.countDocuments()) === 0) {
        const coursesPath = path.resolve(__dirname, '..', '..', 'database', 'nosql', 'courses-catalog.json');
        if (fs.existsSync(coursesPath)) {
            const docs = JSON.parse(fs.readFileSync(coursesPath, 'utf-8'));
            if (Array.isArray(docs) && docs.length > 0) {
                await coursesCol.insertMany(docs, { ordered: false }).catch(() => {});
            }
        }
    }

    const oppsCol = db.collection('opportunities');
    await oppsCol.createIndex({ id: 1 }, { unique: true });
    await oppsCol.createIndex({ discipline: 1, type: 1, deadline: 1 });

    if ((await oppsCol.countDocuments()) === 0) {
        const oppsPath = path.resolve(__dirname, '..', '..', 'database', 'nosql', 'opportunities.json');
        if (fs.existsSync(oppsPath)) {
            const docs = JSON.parse(fs.readFileSync(oppsPath, 'utf-8'));
            if (Array.isArray(docs) && docs.length > 0) {
                await oppsCol.insertMany(docs, { ordered: false }).catch(() => {});
            }
        }
    }
}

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

    lastMongoCheck = now;
    try {
        mongoClient = new MongoClient(process.env.MONGO_URI, {
            serverSelectionTimeoutMS: 2500,
            connectTimeoutMS: 2500
        });
        await mongoClient.connect();
        mongoDb = mongoClient.db(process.env.MONGO_DB_NAME || 'huntyourtrack_catalog');
        await mongoDb.command({ ping: 1 });
        await seedMongoIfEmpty(mongoDb);
        mongoAvailable = true;
        return mongoDb;
    } catch {
        mongoAvailable = false;
        mongoDb = null;
        return null;
    }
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
    getDbHealth
};
