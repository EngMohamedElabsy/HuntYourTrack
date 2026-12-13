'use strict';
const fs = require('fs');
const path = require('path');
// .env is optional. It is read from the server directory, or from the project
// root when the server sits one folder inside a package. Every value has a
// working default, so a fresh unzip starts with no .env at all.
const rootEnv = path.join(__dirname, '..', '..', '.env');
const serverEnv = path.join(__dirname, '..', '.env');
require('dotenv').config({ path: fs.existsSync(rootEnv) ? rootEnv : serverEnv });

/* The value a laptop run signs tokens with. It is in the repository, which is fine for a laptop and
   fatal for a deployment: anyone who can read this file could mint a token for any account. It is
   therefore reachable only outside production - see resolveTokenSecret below. */
const DEVELOPMENT_TOKEN_SECRET = 'huntyourtrack-local-development-secret';
const MIN_TOKEN_SECRET_LENGTH = 16;

/**
 * The secret the bearer token is signed with.
 *
 * In production there is no fallback. A process that is asked to serve real accounts with a secret
 * published in the repository is worse than one that refuses to start, because it looks healthy and
 * signs tokens anyone can forge, so this throws instead. The message names the fix.
 *
 * Outside production the old behaviour stands: TOKEN_SECRET when it is set, the development
 * constant when it is not, so `node backend/server.js` on a laptop still needs no configuration.
 */
function resolveTokenSecret(environment = process.env) {
  const fromEnvironment = environment.TOKEN_SECRET;
  const nodeEnv = String(environment.NODE_ENV || '').trim().toLowerCase();
  /* A value that is set is used as it is outside production, however short: refusing or quietly
     replacing it would make a laptop sign tokens with a different secret than the one it was given,
     which is a far worse surprise than a weak local secret. The length rule is a production rule. */
  if (typeof fromEnvironment === 'string' && fromEnvironment.length > 0 && nodeEnv !== 'production') {
    return fromEnvironment;
  }
  if (typeof fromEnvironment === 'string' && fromEnvironment.length >= MIN_TOKEN_SECRET_LENGTH) {
    return fromEnvironment;
  }
  if (nodeEnv === 'production') {
    throw new Error(fromEnvironment
      ? `TOKEN_SECRET is ${fromEnvironment.length} characters; production needs at least ${MIN_TOKEN_SECRET_LENGTH} characters. Generate one with \`openssl rand -hex 32\`.`
      : 'TOKEN_SECRET is not set. Production refuses to sign tokens with the development fallback, because that value is in the repository: anyone who reads it could forge a token for any account. Set TOKEN_SECRET (for example `openssl rand -hex 32`).');
  }
  return DEVELOPMENT_TOKEN_SECRET;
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
    // signs the bearer token; the session row is what actually authenticates. Production has no
    // fallback: see resolveTokenSecret, which refuses to start rather than sign with a public value.
    secret: resolveTokenSecret(),
  },
  /* Unset is the permissive default this has always had, for `node backend/server.js` on a laptop.
     An explicitly empty value is different and means no extra origins, which is what the deploy path
     sets: there the site and the API are one process, so the browser is already same-origin. Read
     as `|| '*'` the empty string fell back to the wildcard, and the stack stayed open. */
  allowedOrigins: (process.env.ALLOWED_ORIGINS === undefined ? '*' : String(process.env.ALLOWED_ORIGINS))
    .split(',').map((s) => s.trim()).filter(Boolean),
  // auto: use MySQL when it answers, otherwise serve the shipped dataset.
  databaseMode: String(process.env.DATABASE_MODE || 'full').trim().toLowerCase(),
  liteStateFile: process.env.LITE_STATE_FILE || path.join(__dirname, '..', '..', '.data', 'lite-state.json'),
  dataDir: process.env.DATA_DIR || path.join(__dirname, '..', '..', 'frontend', 'data'),
  // the harvest registry: the only record of the full description text, the page-checked
  // corrections and the 80-skill list. Overridable so a test can point the seed at a tree it owns.
  registryDir: process.env.REGISTRY_DIR || path.join(__dirname, '..', '..', 'database', 'registry'),
  frontendDir: path.join(__dirname, '..', '..', 'frontend'),
};

module.exports = env;
module.exports.resolveTokenSecret = resolveTokenSecret;
module.exports.DEVELOPMENT_TOKEN_SECRET = DEVELOPMENT_TOKEN_SECRET;
module.exports.MIN_TOKEN_SECRET_LENGTH = MIN_TOKEN_SECRET_LENGTH;
