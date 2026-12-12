#!/usr/bin/env node
/* Writes frontend/data/job-titles.json: the compact index the topbar dropdown reads so a posting
   can be found from the search box. Same shape as course-titles.json and for the same reason - the
   dropdown needs a few words per row, not 2.9MB of postings.

   The filter is the jobs page's own: a posting with an openable apply link, not marked stale. A row
   the board would not show must not be offered by the box above it.

   Shape: one array per posting, [id, title, company], where id is jobExternalId(j) - the same id
   the search page puts in its details link. Measured 136KB raw, 26KB gzipped, against
   jobs-live.json's 2.9MB. */
'use strict';
const fs = require('fs');
const path = require('path');
/* The same rule the pages and the server use for a posting's id (js/job-identity.js, which
   backend/lib/job-identity.js re-exports). A row's link has to open the posting the search page
   would open for it, so the id here is that id and not something this script invents. */
const { jobExternalId } = require(path.join(__dirname, '..', 'frontend', 'js', 'job-identity.js'));

const SRC = path.join(__dirname, '..', 'frontend', 'data', 'jobs-live.json');
const OUT = path.join(__dirname, '..', 'frontend', 'data', 'job-titles.json');

const file = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const raw = (file && Array.isArray(file.jobs)) ? file.jobs : (Array.isArray(file) ? file : []);
const usable = raw.filter(j => j && typeof j.apply_url === 'string' && /^https?:\/\//i.test(j.apply_url) && !j.stale);
const out = usable.map(j => [String(jobExternalId(j) || ''), String(j.title || ''), String(j.company || '')]);
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${out.length} postings, ${fs.statSync(OUT).size} bytes`);
