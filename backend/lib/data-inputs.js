'use strict';
/**
 * The files the seed cannot run without, and what happens when one is not there.
 *
 * A missing input used to be a quiet default in five places: an empty correction map, an empty
 * skill index, an empty coverage document, a fallback catalogue, and a board list with no labels.
 * Each one produced a seed that printed success and wrote different rows. The one that reached a
 * merged branch put two rows a page check had removed back into the catalogue and dropped five
 * corrections, and nothing in the run said so.
 *
 * So: a file the seed needs to produce the shipped output fails the run with its path in the
 * message. Only a genuinely optional enrichment may be skipped, and then it says so in the run's
 * own output (see backend/seed/connectors.js, the board display names).
 */
const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const registryIds = require('./registry-ids');

class InputError extends Error {
  constructor(file, why) {
    super(`[seed] ${why}: ${file}`);
    this.name = 'InputError';
    this.code = 'BAD_INPUT';
    this.file = file;
  }
}

/**
 * The shipped data files the seed reads. Every one of them fills a table that the export writes
 * back out, so an absent file is a checkout that cannot reproduce what it ships.
 */
const DATA_FILES = [
  'providers-registry.json',
  'provider-logos.json',
  'provider-coverage.json',
  'courses-catalog.json',
  'courses-arabic.json',
  'tracks-hierarchy.json',
  'counts.json',
  'provider-identity.json',
];

/**
 * The registry documents. Each is the only record of something the database holds: the full
 * description text, the page-checked corrections, and the 80-skill list.
 */
const REGISTRY_FILES = [
  'courses-catalog.json',
  'course-corrections.json',
  'skill-list.json',
  'provider-course-order.json',
  // The provider directory and the opportunities document are the harvest's records, and the
  // shipped copies are this repository's projection of them through the database. Reading the
  // shipped copy made the seed and the export read and write one path, so a hand edit to it was
  // seeded into MySQL and exported back unchanged and data:check reported a match: a check whose
  // two sides come from one file cannot fail.
  'providers.json',
  'opportunities.json',
  // The jobs document is the ingest's own record: scripts/ingestion/ats-jobs-ingestion.js writes
  // database/registry/jobs-live.json, and frontend/data/jobs-live.json is its projection through
  // the database. The seed reads the ingest's copy, because reading the shipped one made
  // data:check compare the database with the file it had just been built from - a check whose two
  // sides come from one source proves nothing. Now a refresh that lands in the registry copy and
  // not in the shipped file (or the other way round) fails the build instead of being noticed by
  // hand.
  'jobs-live.json',
];

const dataPath = (name) => path.join(env.dataDir, name);
const registryPath = (name) => path.join(env.registryDir, name);

/** read one JSON file, or fail naming it: missing, unreadable and corrupt are three messages */
function readJson(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') throw new InputError(file, 'a file the seed needs is not there');
    throw new InputError(file, `a file the seed needs could not be read (${err.code || err.message})`);
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new InputError(file, `a file the seed needs is not valid JSON (${err.message})`);
  }
}

const readData = (name) => readJson(dataPath(name));
/**
 * A registry document, read the one way the seed reads one.
 *
 * A registry that lists records by id is turned into a Map keyed by that id by nearly every reader,
 * and a second record for one id does not merge with the first: it makes it unreachable. That is how
 * a language correction for course-mslearn-ai-01 stopped a page-checked title from being applied and
 * put COPY-DRIFT on two mirrors, with every check green. So the document is refused here, on the way
 * in, naming the id and both records, rather than silently losing one of them.
 */
const readRegistry = (name) => {
  const doc = readJson(registryPath(name));
  const duplicates = registryIds.duplicatesInDocument(name, doc);
  if (duplicates.length) {
    throw new InputError(registryPath(name), `this registry lists the same id twice, and every reader keeps only the last record:\n  ${duplicates.join('\n  ')}`);
  }
  return doc;
};

/**
 * Presence first for every file, so a missing one is named before the largest document in the
 * tree is parsed, then parse each one. Runs before the first database write.
 */
function preflight() {
  const wanted = [
    ...DATA_FILES.map(dataPath),
    ...REGISTRY_FILES.map(registryPath),
  ];
  const absent = wanted.filter((file) => !fs.existsSync(file));
  if (absent.length) {
    throw new InputError(absent.join('\n  '), `the seed needs ${absent.length} file(s) that are not there`);
  }
  for (const file of wanted) readJson(file);
  return { files: wanted.length, dataDir: env.dataDir, registryDir: env.registryDir };
}

module.exports = {
  InputError,
  DATA_FILES,
  REGISTRY_FILES,
  dataPath,
  registryPath,
  readJson,
  readData,
  readRegistry,
  preflight,
};
