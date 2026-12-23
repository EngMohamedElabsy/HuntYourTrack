#!/usr/bin/env node
/* Writes frontend/data/job-titles.json: the compact index the topbar dropdown reads so a posting
   can be found from the search box. Same shape as course-titles.json and for the same reason - the
   dropdown needs a few words per row, not 2.9MB of postings.

   The filter is the jobs page's own: a posting with an openable apply link, not marked stale. A row
   the board would not show must not be offered by the box above it.

   Shape: one array per posting, [id, title, company], where id is jobExternalId(j) - the same id
   the search page puts in its details link. Measured 136KB raw, 26KB gzipped, against
   jobs-live.json's 2.9MB.

   --check IS THE GUARD, AND IT EXISTS BECAUSE THE FILE WENT STALE ON MAIN. On 12 December the index
   was written from the board of that day and then left alone while jobs-live.json moved: 365 ids it
   offered were no longer postings at all, 332 live postings were missing from it, and 20 rows
   carried a title the posting had since changed. The dropdown offered postings that were gone and
   hid ones that were not, and every check in the repository was green, because nothing read this
   file except the browser. A generator with no check is a file that is right once.

   What --check holds the committed file to, all of it against frontend/data/jobs-live.json:
     - every row is a posting the board would show (no ghost row, no stale row, no unopenable link)
     - every posting the board would show has a row (nothing live is hidden from the box)
     - each row carries that posting's title and company, not an older pair
     - no id appears twice, and the rows are in the board's own order
   It writes nothing and reads no network.

     node scripts/build/build-job-titles.js           # rewrite the index
     node scripts/build/build-job-titles.js --check   # fail if it is not what the board says
 */
'use strict';
const fs = require('fs');
const path = require('path');
/* The same rule the pages and the server use for a posting's id (js/job-identity.js, which
   backend/lib/job-identity.js re-exports). A row's link has to open the posting the search page
   would open for it, so the id here is that id and not something this script invents. */
const { jobExternalId } = require(path.join(__dirname, '..', '..', 'frontend', 'js', 'job-identity.js'));

const SRC = path.join(__dirname, '..', '..', 'frontend', 'data', 'jobs-live.json');
const OUT = path.join(__dirname, '..', '..', 'frontend', 'data', 'job-titles.json');

/* THE BOARD'S OWN RULE, COPIED HERE ON PURPOSE. frontend/js/jobs.js:184 decides whether a posting
   can be shown at all, and frontend/js/catalog-store.js:544 asks the same question of the dropdown's
   data. This is the third copy, and tests/job-titles-index.test.js fails when the three stop saying
   the same thing: a filter that drifts here would offer a row the page refuses to render. */
function offeredPosting(j) {
  return !!(j && typeof j.apply_url === 'string' && /^https?:\/\//i.test(j.apply_url) && !j.stale);
}

/** the rows of jobs-live.json, whichever shape the file arrived in */
function postingsOf(doc) {
  if (Array.isArray(doc)) return doc;
  if (doc && Array.isArray(doc.jobs)) return doc.jobs;
  return [];
}

/** the index the board produces: [id, title, company] per posting it would show, in board order */
function indexOf(doc) {
  return postingsOf(doc).filter(offeredPosting).map((job) => [
    String(jobExternalId(job) || ''),
    String(job.title || ''),
    String(job.company || ''),
  ]);
}

function isRow(row) {
  return Array.isArray(row) && row.length === 3 && row.every((cell) => typeof cell === 'string');
}

/**
 * @param {unknown} committed the parsed frontend/data/job-titles.json
 * @param {unknown} doc the parsed frontend/data/jobs-live.json
 * @returns {string[]} problems; empty means the index is what the board produces
 */
function verify(committed, doc) {
  if (!Array.isArray(committed)) return ['frontend/data/job-titles.json is not an array of rows'];
  const problems = [];
  const bad = committed.filter((row) => !isRow(row));
  if (bad.length) {
    problems.push(`${bad.length} row(s) are not [id, title, company] triples of strings (e.g. ${JSON.stringify(bad[0])})`);
    return problems;
  }
  const expected = indexOf(doc);
  const want = new Map();
  for (const row of expected) if (!want.has(row[0])) want.set(row[0], row);
  const have = new Map();
  for (const row of committed) {
    if (have.has(row[0])) problems.push(`offers ${row[0]} twice`);
    else have.set(row[0], row);
  }

  const ghosts = [...have.keys()].filter((id) => !want.has(id));
  if (ghosts.length) {
    problems.push(`offers ${ghosts.length} posting(s) the board would not show (stale, closed or with no openable apply link), e.g. ${ghosts.slice(0, 3).join(', ')}`);
  }
  const hidden = [...want.keys()].filter((id) => !have.has(id));
  if (hidden.length) {
    problems.push(`hides ${hidden.length} posting(s) the board would show, e.g. ${hidden.slice(0, 3).join(', ')}`);
  }
  const retitled = [];
  const recompagnied = [];
  for (const [id, row] of have) {
    const source = want.get(id);
    if (!source) continue;
    if (row[1] !== source[1]) retitled.push(`${id}: "${row[1]}" -> "${source[1]}"`);
    if (row[2] !== source[2]) recompagnied.push(`${id}: "${row[2]}" -> "${source[2]}"`);
  }
  if (retitled.length) {
    problems.push(`${retitled.length} row(s) carry a title the posting no longer has, e.g. ${retitled.slice(0, 3).join('; ')}`);
  }
  if (recompagnied.length) {
    problems.push(`${recompagnied.length} row(s) carry a company the posting no longer has, e.g. ${recompagnied.slice(0, 3).join('; ')}`);
  }
  if (!problems.length && JSON.stringify(committed) !== JSON.stringify(expected)) {
    problems.push('the rows are the right rows in a different order; the dropdown reads them in the board\'s order');
  }
  return problems;
}

function main() {
  const check = process.argv.includes('--check');
  const doc = JSON.parse(fs.readFileSync(SRC, 'utf8'));
  if (check) {
    const committed = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    const problems = verify(committed, doc);
    if (problems.length) {
      console.error('[job-titles:check] frontend/data/job-titles.json is not what frontend/data/jobs-live.json offers');
      for (const problem of problems.slice(0, 10)) console.error(`  - ${problem}`);
      console.error('  rebuild it with: node scripts/build/build-job-titles.js');
      process.exit(1);
    }
    console.log(`[job-titles:check] ${committed.length} posting(s), every one a posting the board would show`);
    return;
  }
  const out = indexOf(doc);
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${out.length} postings, ${fs.statSync(OUT).size} bytes`);
}

if (require.main === module) main();

module.exports = { offeredPosting, postingsOf, indexOf, verify, SRC, OUT };
