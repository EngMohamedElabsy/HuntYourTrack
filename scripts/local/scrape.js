#!/usr/bin/env node
'use strict';
/**
 * Read pages from a local clone, the way the nightly does, without GitHub.
 *
 * The page reader has only ever run inside the workflow. Nothing in this repository could run it on
 * a laptop, so "does the scraping work" was answered by a scheduled job nobody was watching, and a
 * reader that broke on this machine could stay broken until the next night. This is the local door
 * into the same reader: it picks a source, reads its pages with scripts/ingestion/lib/page-reader.js,
 * writes what it read to a local folder, and prints the same summary line the workflow prints.
 *
 * Two kinds of source:
 *   curated   the open-courseware pages the catalogue declares, read out of the fetch script
 *   <board>   one job board's postings, from the apply links the shipped jobs file already holds
 *             (greenhouse, lever, ashby, workable, smartrecruiters, recruitee, amazon)
 *
 *   node scripts/local/scrape.js                          the curated list, 5 pages
 *   node scripts/local/scrape.js --limit=0                every page in the source
 *   node scripts/local/scrape.js --source=greenhouse --limit=10
 *   node scripts/local/scrape.js --source=curated --browser=auto
 *
 * Writes only its own output file, under .data/local-scrape/ by default: a local run must not move
 * the shipped tree, and a person trying this should not have to clean up after it.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

function arg(name, fallback) {
  const hit = process.argv.slice(2).find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

/** The curated page list, read out of the script that fetches it, so the list has one owner. */
function curatedUrls() {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'ingestion', 'reverse-api-ingestion.js'), 'utf8');
  const start = src.indexOf('const CANONICAL_OPEN_COURSES = [');
  const end = start === -1 ? -1 : src.indexOf('\n];', start);
  const block = start !== -1 && end !== -1 ? src.slice(start, end) : '';
  const urls = [];
  const re = /enrollmentUrl:\s*'([^']+)'/g;
  let m;
  while ((m = re.exec(block))) if (urls.indexOf(m[1]) === -1) urls.push(m[1]);
  return urls;
}

/** One board's posting pages, taken from the rows the shipped jobs file already holds. */
function boardUrls(source) {
  const file = path.join(ROOT, 'frontend', 'data', 'jobs-live.json');
  if (!fs.existsSync(file)) return { urls: [], error: 'frontend/data/jobs-live.json is not in this checkout' };
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = Array.isArray(doc.jobs) ? doc.jobs : [];
  const urls = [];
  rows.forEach((row) => {
    if (String(row.source || '') !== source) return;
    const url = String(row.apply_url || row.url || '');
    if (url && urls.indexOf(url) === -1) urls.push(url);
  });
  return { urls, error: '' };
}

function sourcesInJobs() {
  const file = path.join(ROOT, 'frontend', 'data', 'jobs-live.json');
  try {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    const seen = {};
    (doc.jobs || []).forEach((row) => { if (row.source) seen[row.source] = (seen[row.source] || 0) + 1; });
    return seen;
  } catch (e) { return {}; }
}

(async () => {
  const source = arg('source', 'curated');
  const limit = Number(arg('limit', '5'));
  const browser = arg('browser', 'never');
  const concurrency = Number(arg('concurrency', '4'));

  let urls;
  if (source === 'curated') {
    urls = curatedUrls();
  } else {
    const found = boardUrls(source);
    if (found.error) {
      console.error('scrape: ' + found.error);
      process.exit(2);
    }
    if (!found.urls.length) {
      const known = Object.keys(sourcesInJobs()).sort();
      console.error(`scrape: no posting in frontend/data/jobs-live.json names the source "${source}".`);
      console.error('scrape: the sources in this checkout are: ' + (known.join(', ') || 'none') + ', and "curated" for the open-courseware pages.');
      process.exit(2);
    }
    urls = found.urls;
  }
  if (!urls.length) {
    console.error('scrape: that source named no page to read.');
    process.exit(2);
  }
  const wanted = limit > 0 ? urls.slice(0, limit) : urls;

  /* The reader is loaded here rather than at the top, so a clone without the root dependencies
     gets a sentence naming the install instead of a stack trace from a missing module. */
  let readPages;
  let summarise;
  try {
    ({ readPages, summarise } = require(path.join(ROOT, 'scripts', 'ingestion', 'lib', 'page-reader.js')));
  } catch (err) {
    console.error('scrape: the page reader could not load (' + (err && err.message ? err.message : err) + ').');
    console.error('scrape: it needs this checkout\'s root dependencies - run `npm ci` at the top of the clone first.');
    process.exit(3);
  }

  const startedAt = Date.now();
  let records;
  try {
    records = await readPages(wanted, { browser, concurrency });
  } catch (err) {
    /* The reader loads its two tiers when it is asked to read, not when it is imported, so a clone
       without the root dependencies fails here rather than at the require above. That is still a
       missing install, and it says which one. */
    const message = String((err && err.message) || err);
    if (/Cannot find module/.test(message)) {
      console.error('scrape: the page reader needs this checkout\'s root dependencies and one is missing (' + message.split('\n')[0] + ').');
      console.error('scrape: run `npm ci` at the top of the clone, then run this again.');
      process.exit(3);
    }
    throw err;
  }
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  const summary = summarise(records.values());

  const out = path.resolve(arg('out', path.join(ROOT, '.data', 'local-scrape', `${source}.json`)));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({
    source,
    readAt: new Date().toISOString(),
    where: 'a local clone, not a workflow',
    options: { browser, concurrency, requested: wanted.length },
    summary,
    records: Array.from(records.values())
  }, null, 1));

  /* The same line the workflow prints, then the part a local run exists for: what each page said. */
  console.log(`[page-reader] ${source} · pages ${summary.pages} · http ${summary.readByHttp} · browser ${summary.readByBrowser}`
    + ` · jobposting ${summary.withJobPosting} · images ${summary.images} (alt ${summary.imagesWithAlt})`
    + ` · ok ${summary.ok} · errors ${summary.errors} · ${seconds}s`);
  Array.from(records.values()).slice(0, 12).forEach((record) => {
    const title = String((record.title || '')).slice(0, 70);
    console.log(`  ${record.status || 'no status'} · ${record.url}${title ? ' · "' + title + '"' : ''}`);
  });
  if (records.size > 12) console.log(`  and ${records.size - 12} more page(s) in the file`);
  console.log(`[page-reader] wrote ${path.relative(ROOT, out)}`);
})().catch((err) => {
  console.error('scrape failed:', err && err.message ? err.message : err);
  process.exit(1);
});
