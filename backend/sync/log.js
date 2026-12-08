'use strict';
/** One place for the sync log that both `npm run sync` and the admin page read. */
const fs = require('fs');
const path = require('path');

const LOG_FILE = path.join(__dirname, '..', '..', '.data', 'sync-log.json');

function readLog() {
  try {
    const parsed = JSON.parse(fs.readFileSync(LOG_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

function writeLog(entry) {
  const all = readLog();
  all.unshift(entry);
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  fs.writeFileSync(LOG_FILE, JSON.stringify(all.slice(0, 100), null, 2));
  return entry;
}

function latestLog() {
  const [first] = readLog();
  return first || null;
}

module.exports = { LOG_FILE, readLog, writeLog, latestLog };
