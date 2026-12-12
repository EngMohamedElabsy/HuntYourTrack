'use strict';
const fs = require('fs');
const path = require('path');
// .env is optional. It is read from the server directory, or from the project
// root when the server sits one folder inside a package. Every value has a
// working default, so a fresh unzip starts with no .env at all.
const rootEnv = path.join(__dirname, '..', '..', '.env');
const serverEnv = path.join(__dirname, '..', '.env');
// The package is optional for the same reason the file is: the ingestion scripts are run straight
// from a clone, before anyone has installed dependencies, and every value below has a default.
// db.js already guards this same require; unguarded here it stopped a fresh clone with
// "Cannot find module 'dotenv'" before the ingestion read a single source.
try {
  require('dotenv').config({ path: fs.existsSync(rootEnv) ? rootEnv : serverEnv });
} catch {
  // no dotenv installed: the environment is the only source, which is the documented default
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  mysql: {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'hyt_app',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DB || 'huntyourtrack',
  },
  mongo: {
    uri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017',
    // MONGO_DB_NAME is the name docker-compose sets; MONGO_DB is the older alias
    db: process.env.MONGO_DB || process.env.MONGO_DB_NAME || 'huntyourtrack_catalog',
  },
  auth: {
    ttlSeconds: Number(process.env.TOKEN_TTL_SECONDS || 604800),
    bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),
    // signs the bearer token; the session row is what actually authenticates
    secret: process.env.TOKEN_SECRET || 'huntyourtrack-local-development-secret',
  },
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim()).filter(Boolean),
  // auto: use MySQL when it answers, otherwise serve the shipped dataset.
  databaseMode: String(process.env.DATABASE_MODE || 'auto').trim().toLowerCase(),
  liteStateFile: process.env.LITE_STATE_FILE || path.join(__dirname, '..', '..', '.data', 'lite-state.json'),
  dataDir: process.env.DATA_DIR || path.join(__dirname, '..', '..', 'frontend', 'data'),
  // the harvest registry: the only record of the full description text, the page-checked
  // corrections and the 80-skill list. Overridable so a test can point the seed at a tree it owns.
  registryDir: process.env.REGISTRY_DIR || path.join(__dirname, '..', '..', 'database', 'registry'),
  frontendDir: path.join(__dirname, '..', '..', 'frontend'),
};

module.exports = env;
