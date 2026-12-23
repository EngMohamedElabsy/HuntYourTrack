#!/usr/bin/env node
'use strict';
/*
 * Writes today's Coursera link check.
 *
 * The check in database/checks/ has been one file, dated 8 December 2026, produced by a pass that was
 * never committed. Every run since read it as though it were today's, so the guard held the catalogue
 * to what four hundred URLs answered fifteen days ago. scripts/lib/link-check.js now refuses a file
 * older than seven days; this script is what keeps that refusal the exception, by writing the file
 * the nightly reads.
 *
 * What it asks: every distinct Coursera enrollment URL the shipped catalogue carries, once, following
 * redirects. The columns are the ones the 8 December file carries, so the two readers and a person
 * reading the diff all see the same shape: enrollment_url,title,provider,http_code,redirects,
 * final_url,seconds. A URL that redirects to /projects/ is a Guided Project rather than a course, and
 * the guard reads that from final_url exactly as it read it from the old file.
 *
 *   node scripts/ci/coursera-linkcheck.js                 # write database/checks/coursera-linkcheck-<today>.csv
 *   node scripts/ci/coursera-linkcheck.js --limit 50      # a sample, for proving the writer works
 *   node scripts/ci/coursera-linkcheck.js --dry-run       # ask every URL and print the tally, write nothing
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CATALOGUE = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const CHECKS = path.join(ROOT, 'database', 'checks');
const CONCURRENCY = 16;
const TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 5;

const argv = process.argv.slice(2);
const flag = (name) => argv.find((a) => a.startsWith(`--${name}=`)) || '';
const LIMIT = Number((flag('limit').split('=')[1] || '').trim()) || 0;
const DRY = argv.includes('--dry-run');
const RESUME = argv.includes('--resume');

function today() {
  return new Date().toISOString().slice(0, 10);
}

function cell(value) {
  const text = String(value === null || value === undefined ? '' : value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function rowsToCheck() {
  const doc = JSON.parse(fs.readFileSync(CATALOGUE, 'utf-8'));
  const rows = Array.isArray(doc) ? doc : doc.courses || [];
  const seen = new Map();
  for (const row of rows) {
    const url = String(row.enrollmentUrl || '').trim();
    if (!url || !/coursera\.org/i.test(url)) continue;
    const key = url.replace(/\/+$/, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.set(key, { url, title: row.title || '', provider: row.provider || '' });
  }
  return Array.from(seen.values());
}

async function ask(row) {
  const started = Date.now();
  let url = row.url;
  let redirects = 0;
  let code = 0;
  let finalUrl = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let res;
    try {
      res = await fetch(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'user-agent': 'HuntYourTrack link check' } });
    } catch (err) {
      code = 0;
      break;
    }
    code = res.status;
    finalUrl = url;
    const location = res.headers.get('location');
    if (code >= 300 && code < 400 && location) {
      redirects += 1;
      url = new URL(location, url).toString();
      continue;
    }
    break;
  }
  /* A dead answer is asked once more, the way a browser asks. Reading the page is the only way to
     tell a page that is gone from a host that refuses an agent it does not recognise. */
  let confirmedBy = 'head';
  if (code === 404) {
    try {
      const res = await fetch(row.url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'user-agent': BROWSER_UA, accept: 'text/html,application/xhtml+xml' } });
      code = res.status;
      finalUrl = res.url || row.url;
      confirmedBy = 'browser';
      if (res.body) { try { await res.body.cancel(); } catch (err) { /* the body is not read */ } }
    } catch (err) {
      confirmedBy = 'head';
    }
  }
  return {
    enrollment_url: row.url,
    title: row.title,
    provider: row.provider,
    http_code: code,
    redirects,
    final_url: finalUrl,
    seconds: ((Date.now() - started) / 1000).toFixed(6),
    confirmed_by: confirmedBy,
  };
}

/* `confirmed_by` says which request produced the verdict. A 404 from a HEAD request with a
 * non-browser agent is not evidence that a page is gone: Coursera's host answers its own 404 page to
 * anything that is not a browser, and on 23 December that recorded 154 live pages as dead and queued
 * 154 real courses for removal. So a 404 is asked again the way a browser asks, and the file records
 * which answer it kept. scripts/lib/link-check.js treats only a browser-confirmed 404 as dead. */
const HEADER = 'enrollment_url,title,provider,http_code,redirects,final_url,seconds,confirmed_by';
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

function fileFor(day) {
  return path.join(CHECKS, `coursera-linkcheck-${day}.csv`);
}

/* A run that is killed half way must not leave a file a reader will trust. Rows are appended as they
   come back, and the file only counts as evidence when the companion .complete.json says the run
   finished and how many rows it wrote; scripts/lib/link-check.js refuses anything else. That is what
   makes the nightly step safe to interrupt and this writer safe to run in slices: --resume skips the
   urls already in today's file and asks the rest. */
function completeFile(day) {
  return path.join(CHECKS, `coursera-linkcheck-${day}.csv.complete.json`);
}

function askedAlready(day) {
  const done = new Set();
  try {
    const text = fs.readFileSync(fileFor(day), 'utf-8');
    const lines = text.split(/\r?\n/).filter(Boolean);
    lines.shift();
    for (const line of lines) {
      const cells = line.match(/^("[^"]*"|[^,]*),/);
      if (cells) done.add(cells[1].replace(/^"|"$/g, '').toLowerCase());
    }
  } catch (err) {
    return done;
  }
  return done;
}

async function main() {
  const day = today();
  const all = rowsToCheck();
  const sample = LIMIT ? all.slice(0, LIMIT) : all;
  const done = RESUME ? askedAlready(day) : new Set();
  const todo = sample.filter((row) => !done.has(String(row.url).replace(/\/+$/, '').toLowerCase()));
  const file = fileFor(day);
  if (!done.size) fs.writeFileSync(file, `${HEADER}\n`, 'utf-8');
  let wrote = done.size;
  let next = 0;
  const flush = (batch) => {
    if (!batch.length) return;
    const body = batch.map((r) => [r.enrollment_url, r.title, r.provider, r.http_code, r.redirects, r.final_url, r.seconds, r.confirmed_by || 'head'].map(cell).join(','));
    fs.appendFileSync(file, `${body.join('\n')}\n`, 'utf-8');
    wrote += batch.length;
  };
  const workers = Array.from({ length: Math.min(CONCURRENCY, todo.length || 1) }, async () => {
    while (next < todo.length) {
      const index = next;
      next += 1;
      const one = await ask(todo[index]);
      if (!DRY) flush([one]);
    }
  });
  await Promise.all(workers);
  const text = fs.readFileSync(file, 'utf-8');
  const rows = text.split(/\r?\n/).filter(Boolean).length - 1;
  const dead = (text.match(/,\d+,/g) || []).length ? text.split(/\r?\n/).filter((l) => /,404,\d+,/.test(l)).length : 0;
  const projects = text.split(/\r?\n/).filter((l) => /\/projects\//.test(l)).length;
  if (DRY) {
    console.log(`asked ${todo.length} url(s), nothing written`);
    return;
  }
  const complete = rows >= sample.length;
  if (complete) {
    fs.writeFileSync(completeFile(day), `${JSON.stringify({ day, rows, expected: sample.length, dead, projects, finishedAt: new Date().toISOString() }, null, 2)}\n`, 'utf-8');
  }
  console.log(`${path.relative(ROOT, file)}: ${rows} of ${sample.length} url(s) asked, ${dead} 404, ${projects} project${complete ? '' : ' - INCOMPLETE, run again with --resume'}`);
}

if (require.main === module) {
  // A finished run has to end: fetch keeps its connections open, so without this the process prints
  // its line and then sits there, which in a workflow is a step that never returns.
  main().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
}

module.exports = { rowsToCheck, ask };
