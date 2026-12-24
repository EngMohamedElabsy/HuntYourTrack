'use strict';
/**
 * The catalogue files the site reads as files, filtered by the rows an administrator retired.
 *
 * The pages load `../data/<file>.json` straight off the frontend folder, so they are answered by
 * the static handler and not by /api/v1/data. A row retired in the console has to leave the file at
 * that point, or the console says "removed" while the site keeps serving it - the console telling
 * the person reading it something untrue. Both modes therefore answer these names in front of the
 * static handler: lite from the state file the decision was written to, full from the table the
 * decision was written to.
 *
 * The id a row is known by is not the same in every file. A course and an opportunity carry their
 * public id; a job carries none, and the site names a job by the address it applies to
 * (js/job-identity.js). Both are the rule the retire routes use, which is why the filter can match
 * what they wrote.
 *
 * THE ANSWER IS BUILT ONCE AND KEPT. The course file is 38 MB: parsing it on every request would put
 * a parse in front of every catalogue load. The built string is cached against the set of retired
 * ids it was built from, so a request with the same retired set costs a map lookup, and the first
 * request after a change pays the parse once. The cache is dropped when a retire route changes a
 * row's visibility (both modes call invalidate), with a short TTL behind that for a change made
 * some other way - direct SQL, a second process - so a stale answer cannot outlive the TTL.
 */
const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const { jobExternalId } = require('./job-identity');

const NAMES = new Set(['courses-catalog.json', 'opportunities.json', 'jobs-live.json']);

/* How long a built answer may stand after its retired set was read, when nothing told us the set
   changed. Long enough that the parse is paid once, short enough that a change made outside these
   routes reaches the site without a restart. */
const TTL_MS = 5 * 60 * 1000;

const built = new Map();   // name -> { signature, json, at }

function isFilteredName(name) {
  return NAMES.has(String(name));
}

/** Forget what was built for one file, or for all of them. Called when a retire route writes. */
function invalidate(name) {
  if (name) built.delete(String(name));
  else built.clear();
}

function signatureOf(hidden) {
  return [...hidden].sort().join('\u0000');
}

function build(file, parsed, hidden, postings) {
  if (file === 'opportunities.json') {
    const rows = (Array.isArray(parsed) ? parsed : [])
      .filter((row) => !hidden.has(String(row && row.id)));
    /* The postings an employer submitted and an administrator approved lead the list, the way the
       API list already leads with them (backend/routes/opportunities.api.routes.js): one list, one
       order, whichever read a page makes. */
    return JSON.stringify((postings || []).concat(rows));
  }
  if (file === 'jobs-live.json') {
    const jobs = ((parsed && parsed.jobs) || [])
      .filter((row) => !hidden.has(String(jobExternalId(row))));
    return JSON.stringify(Object.assign({}, parsed, { jobs }));
  }
  /* the course catalogue: a flat array, each row named by its public id */
  return JSON.stringify((Array.isArray(parsed) ? parsed : (parsed && parsed.rows) || [])
    .filter((row) => !hidden.has(String(row && row.id))));
}

/**
 * The file's own JSON with every retired row left out, or null when this is not one of the names or
 * the file is not there (the caller then falls through to the static handler).
 */
function filterCatalogueFile(name, hiddenIds, extras) {
  const file = String(name || '');
  if (!NAMES.has(file)) return null;
  const full = path.join(env.dataDir, file);
  if (!full.startsWith(env.dataDir) || !fs.existsSync(full)) return null;
  const hidden = hiddenIds || new Set();
  const postings = (extras && Array.isArray(extras.postings)) ? extras.postings : [];
  /* The cache is keyed on everything that decides the answer: the retired ids and the ids of the
     postings in front of the list. An approval changes the second half, so it rebuilds. */
  const signature = signatureOf(hidden) + '\u0001' + postings.map((row) => String(row && row.id)).join('\u0000');
  const cached = built.get(file);
  if (cached && cached.signature === signature && (Date.now() - cached.at) < TTL_MS) return cached.json;
  const parsed = JSON.parse(String(fs.readFileSync(full)));
  const json = build(file, parsed, hidden, postings);
  built.set(file, { signature, json, at: Date.now() });
  return json;
}

module.exports = { isFilteredName, filterCatalogueFile, invalidate, FILTERED_NAMES: [...NAMES] };
