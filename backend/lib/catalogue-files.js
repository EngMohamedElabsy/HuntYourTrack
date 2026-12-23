'use strict';
/**
 * The two catalogue files the site reads as files, filtered by the rows an administrator retired.
 *
 * The pages load `../data/opportunities.json` and `../data/jobs-live.json` straight off the frontend
 * folder, so they are answered by the static handler and not by /api/v1/data. A row retired in the
 * console has to leave the file at that point, or the console says "removed" while the site keeps
 * serving it - the console telling the person reading it something untrue. Both modes therefore
 * answer these two names in front of the static handler: lite from the state file the decision was
 * written to, full from the table the decision was written to.
 *
 * The id a row is known by is not the same in the two files. An opportunity carries its public id;
 * a job carries none, and the site names a job by the address it applies to (js/job-identity.js).
 * Both are the same rule the retire routes use, which is why the filter can match what they wrote.
 */
const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const { jobExternalId } = require('./job-identity');

const NAMES = new Set(['opportunities.json', 'jobs-live.json']);

function isFilteredName(name) {
  return NAMES.has(String(name));
}

/**
 * The file's own JSON with every retired row left out, or null when this is not one of the two
 * names or the file is not there (the caller then falls through to the static handler).
 */
function filterCatalogueFile(name, hiddenIds) {
  const file = String(name || '');
  if (!NAMES.has(file)) return null;
  const full = path.join(env.dataDir, file);
  if (!full.startsWith(env.dataDir) || !fs.existsSync(full)) return null;
  const parsed = JSON.parse(String(fs.readFileSync(full)));
  const hidden = hiddenIds || new Set();
  if (file === 'opportunities.json') {
    return JSON.stringify((Array.isArray(parsed) ? parsed : [])
      .filter((row) => !hidden.has(String(row && row.id))));
  }
  const jobs = ((parsed && parsed.jobs) || [])
    .filter((row) => !hidden.has(String(jobExternalId(row))));
  return JSON.stringify(Object.assign({}, parsed, { jobs }));
}

module.exports = { isFilteredName, filterCatalogueFile, FILTERED_NAMES: [...NAMES] };
