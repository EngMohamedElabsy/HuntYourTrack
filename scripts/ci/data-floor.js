#!/usr/bin/env node
'use strict';
/*
 * The floor the shipped data may never fall below, and the only place that floor lives.
 *
 * Why this file exists. The nightly sync fetches the catalogue and then commits it, so the only
 * numbers it could compare itself against were numbers it had just written. The guard grew two
 * defences against that: three absolute floors, and a no-regression test against the counts.json
 * at git HEAD. Both have the same hole. HEAD is whatever last night's run committed, so a night
 * that passes at a 1% drop becomes the baseline for the next night, and the absolute floors sat
 * about 17% below the real catalogue (8,500 against 10,241 courses), so they caught a collapse
 * and not a truncation.
 *
 * database/registry/data-floor.json is a record, not a mirror. It holds the count the site is
 * known to have shipped and no tolerance: the floor is the count. A green run raises it; nothing
 * lowers it except a person editing the file in a commit that says why. A tolerance was tried and
 * removed, because a percentage is a second opinion about how much of the data may vanish, and at
 * these sizes it hid the loss it existed to catch.
 *
 *   node scripts/ci/data-floor.js --check   compare what the run produced against the floor
 *   node scripts/ci/data-floor.js --raise   raise the floor to what the run produced (green runs only)
 *
 * The counts are measured from the shipped files directly. counts.json is one of the files the
 * exporter writes, so reading it here would put the run back where it started.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
// DATA_DIR and DATA_FLOOR_FILE exist so a test can point this at a tree it owns; the run itself
// uses the defaults, which are the files the site serves and the floor that ships beside them.
const DATA = process.env.DATA_DIR || path.join(root, 'frontend', 'data');
const FLOOR_FILE = process.env.DATA_FLOOR_FILE || path.join(root, 'database', 'registry', 'data-floor.json');
const INGESTION_REPORT = path.join(root, 'database', 'registry', 'ingestion-run-report.json');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}

/** a file the run needs is an input: missing or corrupt fails with the path, never a default */
function readShipped(name) {
  const file = path.join(DATA, name);
  try {
    return readJson(file);
  } catch (err) {
    console.error(`[data-floor] cannot read ${name} (${err.code || err.message}): ${file}`);
    process.exit(1);
  }
}

const lengthOf = (value) => (Array.isArray(value) ? value.length : 0);

/**
 * The eight counts, each measured from the file the site serves. Every one of them is a number a
 * thin night would move, and each has its own tolerance in the floor file.
 */
function measure() {
  const catalogue = readShipped('courses-catalog.json');
  const providers = readShipped('providers.json');
  const opportunities = readShipped('opportunities.json');
  const arabic = readShipped('courses-arabic.json');
  const countries = readShipped('country-courses.json');
  const jobsDoc = readShipped('jobs-live.json');
  const jobs = jobsDoc && Array.isArray(jobsDoc.jobs) ? jobsDoc.jobs : [];

  let descriptionEntries = 0;
  const shardsDir = path.join(DATA, 'descriptions');
  let shards = 0;
  for (const file of fs.readdirSync(shardsDir)) {
    if (!file.endsWith('.json')) continue;
    shards += 1;
    const doc = readShipped(path.join('descriptions', file));
    descriptionEntries += Object.keys(doc || {}).length;
  }

  // The job posting bodies are the other half of jobs-live.json: each row points at the shard that
  // holds its full text. An export that writes the rows and not the shards leaves the jobs page
  // fetching files that are not there, so the entries are a count the night has to hold.
  let jobDescriptionEntries = 0;
  let jobShards = 0;
  const jobShardsDir = path.join(DATA, 'job-descriptions');
  if (fs.existsSync(jobShardsDir)) {
    for (const file of fs.readdirSync(jobShardsDir)) {
      if (!file.endsWith('.json')) continue;
      jobShards += 1;
      const doc = readShipped(path.join('job-descriptions', file));
      jobDescriptionEntries += Object.keys(doc || {}).length;
    }
  }

  return {
    counts: {
      courses: lengthOf(catalogue),
      providers: lengthOf(providers),
      jobs: jobs.length,
      internships: lengthOf(opportunities),
      arabicEditions: lengthOf(arabic),
      descriptionEntries,
      jobDescriptions: jobDescriptionEntries,
      countryKeys: countries && typeof countries === 'object' ? Object.keys(countries).length : 0,
    },
    shards,
    jobShards,
  };
}

function floorDoc() {
  try {
    return readJson(FLOOR_FILE);
  } catch (err) {
    console.error(`[data-floor] cannot read the floor (${err.code || err.message}): ${FLOOR_FILE}`);
    console.error('[data-floor] a floor that cannot be read is not a floor. Commit the file before enabling the run.');
    process.exit(1);
  }
}

/** what the ingesters themselves said came back, so a thin night names its own cause */
function sourceCounts() {
  try {
    const doc = readJson(INGESTION_REPORT);
    const sources = Array.isArray(doc.sources) ? doc.sources : Array.isArray(doc.runs) ? doc.runs : null;
    if (!sources) return null;
    return sources
      .map((row) => {
        const name = row.source || row.name || row.provider || '?';
        const got = row.fetched || row.count || row.courses || row.rows || 0;
        return `${name} ${got}`;
      })
      .join(', ');
  } catch (err) {
    return null;
  }
}

function check() {
  const doc = floorDoc();
  const { counts, shards, jobShards } = measure();
  const floors = doc.counts || {};
  const failures = [];

  for (const [name, actual] of Object.entries(counts)) {
    const entry = floors[name];
    if (!entry || !Number.isFinite(Number(entry.floor))) {
      failures.push(`${name}: no floor recorded in database/registry/data-floor.json, so a run that lost it would pass`);
      continue;
    }
    const floor = Number(entry.floor);
    const tolerance = Number(entry.tolerance || 0);
    const lowest = Math.ceil(floor * (1 - tolerance / 100));
    const line = tolerance ? `${floor} less ${tolerance}% churn is ${lowest}` : `${floor}, and there is no tolerance`;
    if (actual < lowest) {
      const short = lowest - actual;
      failures.push(`${name} ${actual} is below the floor: ${line}, short by ${short}`);
    } else {
      console.log(`ok floor ${name}: ${actual} >= ${lowest} (${line})`);
    }
  }
  for (const name of Object.keys(floors)) {
    if (!(name in counts)) {
      failures.push(`${name}: the floor file names a count this script does not measure; one of the two is out of date`);
    }
  }

  if (failures.length) {
    console.error('');
    for (const line of failures) console.error(`FLOOR ${line}`);
    const sources = sourceCounts();
    if (sources) console.error(`\nwhat the ingesters reported this run: ${sources}`);
    console.error('\nThe repository was not committed. A run that fetched less than the floor has lost data,');
    console.error('not found it: fix the connector that went quiet, or lower the floor in a commit that says why.');
    process.exit(1);
  }
  console.log(`data volumes hold: ${Object.keys(counts).length} counts, ${shards} description shard(s), ${jobShards} job description shard(s)`);
}

function raise() {
  const doc = floorDoc();
  const { counts } = measure();
  const floors = doc.counts || {};
  const raised = [];
  for (const [name, actual] of Object.entries(counts)) {
    const entry = floors[name] || { tolerance: 0, why: 'recorded when the floor was first raised for this count' };
    if (!Number.isFinite(Number(entry.floor)) || actual > Number(entry.floor)) {
      if (Number(entry.floor) !== actual) raised.push(`${name} ${Number(entry.floor) || 0} -> ${actual}`);
      entry.floor = actual;
      floors[name] = entry;
    }
  }
  doc.counts = floors;
  doc.generated = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(FLOOR_FILE, `${JSON.stringify(doc, null, 2)}\n`);
  if (raised.length) {
    console.log(`floor raised: ${raised.join(', ')}`);
  } else {
    console.log('floor unchanged: no count is above its recorded floor');
  }
}

const mode = process.argv.includes('--raise') ? 'raise' : process.argv.includes('--check') ? 'check' : null;
if (!mode) {
  console.error('usage: node scripts/ci/data-floor.js --check | --raise');
  process.exit(2);
}
if (mode === 'check') check();
else raise();
