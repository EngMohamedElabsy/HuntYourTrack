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
  'providers.json',
  'providers-registry.json',
  'provider-logos.json',
  'provider-coverage.json',
  'courses-catalog.json',
  'provider-courses.json',
  'opportunities.json',
  'jobs-live.json',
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
const readRegistry = (name) => readJson(registryPath(name));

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
