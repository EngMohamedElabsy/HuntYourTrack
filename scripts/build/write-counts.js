#!/usr/bin/env node
'use strict';
/*
 * counts.json, written where the data is, from the files themselves.
 *
 * The export builds counts.json out of the database - it opens MySQL and Mongo before it builds
 * anything - so a box with no database cannot produce the file, and on 24 December the figure the
 * site printed stayed on the old numbers while the data and the producer had both moved on. The
 * producer itself needs no database: backend/lib/counts-from-files.js is a pure function of the
 * files. This is that function, called over the shipped tree, writing the same file the export
 * writes.
 *
 * One producer, two callers - the harvest after it writes the catalogue, and the export when it has
 * a database. They cannot disagree, because they are the same function over the same rows.
 *
 *   node scripts/build/write-counts.js [--root DIR] [--check]
 *
 * --check writes nothing and exits 1 if the file on disk is not what the producer would write.
 */
const fs = require('fs');
const path = require('path');
const { countsFromFiles, jobsGeneratedFrom } = require('../../backend/lib/counts-from-files');

const ROOT = path.join(__dirname, '..', '..');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return null;
  }
}

/** the payloads the producer counts, read from the tree the run just wrote */
function inputs(dataDir) {
  return {
    courses: readJson(path.join(dataDir, 'courses-catalog.json')) || [],
    providers: readJson(path.join(dataDir, 'providers.json')) || [],
    listings: readJson(path.join(dataDir, 'provider-courses.json')) || {},
    opportunities: readJson(path.join(dataDir, 'opportunities.json')) || [],
    arabic: readJson(path.join(dataDir, 'courses-arabic.json')) || [],
    logos: readJson(path.join(dataDir, 'provider-logos.json')) || {},
    jobsFile: readJson(path.join(dataDir, 'jobs-live.json')) || { meta: {}, jobs: [] },
    manual: readJson(path.join(dataDir, 'manual-postings.json')) || [],
  };
}

/** the document counts.json holds, built the same way the export builds it */
function buildCounts(dataDir, options = {}) {
  const input = inputs(dataDir);
  const generated = options.generated || '';
  const counts = countsFromFiles(input);
  return {
    generated,
    ...counts,
    jobsGenerated: jobsGeneratedFrom(input.jobsFile && input.jobsFile.meta, options.meta),
  };
}

function main(argv) {
  const rootArg = argv.indexOf('--root');
  const root = rootArg > -1 ? path.resolve(argv[rootArg + 1]) : ROOT;
  const dataDir = path.join(root, 'frontend', 'data');
  const file = path.join(dataDir, 'counts.json');
  const check = argv.includes('--check');

  /* the day the catalogue was written, from the stamp the writer leaves beside it: the same date the
     export publishes, and the one thing here a file cannot tell us on its own */
  let generated = '';
  try {
    const stamp = JSON.parse(fs.readFileSync(path.join(root, 'database', 'registry', 'catalogue-generation.json'), 'utf8'));
    generated = String((stamp && stamp.generated) || '').slice(0, 10);
  } catch (err) {
    generated = '';
  }
  if (!generated) {
    const existing = readJson(file);
    generated = String((existing && existing.generated) || '').slice(0, 10);
  }

  const doc = buildCounts(dataDir, { generated });
  const text = `${JSON.stringify(doc, null, 1)}\n`;

  if (check) {
    const onDisk = readJson(file);
    if (!onDisk) {
      console.error('[counts] counts.json is missing');
      return 1;
    }
    const differs = Object.keys(doc).filter((key) => JSON.stringify(doc[key]) !== JSON.stringify(onDisk[key]));
    if (differs.length) {
      console.error(`[counts] counts.json is not what the files produce: ${differs.join(', ')}`);
      return 1;
    }
    console.log('[counts] counts.json is what the files produce');
    return 0;
  }

  fs.writeFileSync(file, text, 'utf8');
  console.log(`[counts] wrote ${path.relative(root, file)}: courses ${doc.courses} (${doc.catalogueCourses} catalogue + ${doc.handAddedCourses} hand-added), `
    + `internships ${doc.internships}, providers ${doc.providers}, jobs ${doc.jobs}`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { buildCounts, inputs };
