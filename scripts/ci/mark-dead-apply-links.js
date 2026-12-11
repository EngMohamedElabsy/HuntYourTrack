#!/usr/bin/env node
'use strict';
/**
 * A posting whose own apply link is dead at build time does not ship as a live card.
 *
 * The catalogue links every card straight at the employer's applicant-tracking page. Some of those
 * pages are gone while the board's feed still lists the posting, so the nightly harvest keeps the
 * row and the card keeps promising an application: measured 2026-12-11, 10 of 2,500 apply targets
 * answered a 404 or landed on the board's own "job not found" page.
 *
 * This is not a freshness claim and it does not need the harvest's sweep. It is one build-time
 * fact per row: the address the Apply button points at, asked now. The answer is written where the
 * rest of the pipeline already looks for it - `stale`, the field the collector sets, the browser
 * drops cards by (frontend/js/catalog-store.js usableJob), the full-mode API filters on
 * (`stale = 0`) and the details page now explains.
 *
 * What it will not do:
 *   - mark a row on a single answer. A 404 is a claim the page is gone, and boards hand one out for
 *     a moment's trouble, so a gone answer is asked once more and the second answer decides
 *     (scripts/verify/records.js keeps the same rule for the same reason).
 *   - read a refusal as death. A 403, a 406, a 429, a 5xx or a timeout says nothing about the
 *     posting: measured the same day, 474 of 2,500 rows answered 403 to a plain GET and to a real
 *     headless Chrome from this host, and they are unknown here, not dead.
 *   - touch a row it did not ask about.
 *
 * Usage:
 *   node scripts/ci/mark-dead-apply-links.js [--check] [--limit=N] [--source=lever]
 *                                            [--concurrency=6] [--timeout=15000]
 *
 *   --check  ask, report, change nothing, exit 1 when a row that answered gone is still offered
 *
 * The write path also rebuilds counts.json, because a mark moves a count the site prints
 * (jobsAtsFeed) and a data file that disagrees with counts.json fails verify-data-counts.
 */
const fs = require('fs');
const path = require('path');
const ing = require('../ingestion/ats-jobs-ingestion.js');
const { countsFromFiles } = require('../../backend/lib/counts-from-files');

const ROOT = path.join(__dirname, '..', '..');
const SHIPPED = path.join(ROOT, 'frontend', 'data', 'jobs-live.json');
const REGISTRY = path.join(ROOT, 'database', 'registry', 'jobs-live.json');
const COUNTS = path.join(ROOT, 'frontend', 'data', 'counts.json');

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function parseArgs(argv) {
  const args = { limit: 0, source: null, check: false, concurrency: 6, timeoutMs: 15000 };
  for (const raw of argv.slice(2)) {
    const [flag, value] = raw.replace(/^--/, '').split('=');
    if (flag === 'limit') args.limit = Number(value);
    else if (flag === 'source') args.source = String(value || '');
    else if (flag === 'check') args.check = true;
    else if (flag === 'concurrency') args.concurrency = Number(value);
    else if (flag === 'timeout') args.timeoutMs = Number(value);
  }
  return args;
}

async function mapWithConcurrency(items, limit, worker) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.max(1, limit) }, async () => {
    while (index < items.length) {
      const current = items[index];
      index += 1;
      await worker(current);
    }
  }));
}

/** counts.json as the export builds it: the same function, so the two cannot drift */
function rebuildCounts() {
  const read = (file) => readJson(path.join(ROOT, 'frontend', 'data', file));
  const current = readJson(COUNTS);
  return {
    generated: current.generated,
    ...countsFromFiles({
      courses: read('courses-catalog.json'),
      providers: read('providers.json'),
      listings: read('provider-courses.json'),
      opportunities: read('opportunities.json'),
      arabic: read('courses-arabic.json'),
      logos: read('provider-logos.json'),
      jobsFile: read('jobs-live.json'),
    }),
    jobsGenerated: current.jobsGenerated,
  };
}

async function markDeadLinks(options = {}) {
  const doc = readJson(SHIPPED);
  const rows = Array.isArray(doc.jobs) ? doc.jobs : [];
  let candidates = rows.filter((row) => row && row.apply_url && !row.stale);
  if (options.source) candidates = candidates.filter((row) => String(row.source || '') === options.source);
  if (options.limit > 0) candidates = candidates.slice(0, options.limit);

  const refused = new Set();
  const stats = { requests: 0, skipped: 0 };
  const answers = new Map();
  await mapWithConcurrency(candidates, Math.max(1, Number(options.concurrency || 6)), async (row) => {
    const first = await ing.probeForGone(row, { refused, stats });
    if (!ing.isGoneAnswer(row, first)) { answers.set(row.apply_url, first); return; }
    // a gone answer is asked once more before it is written down
    const second = await ing.probeForGone(row, { refused, stats });
    answers.set(row.apply_url, second);
  });

  const today = new Date().toISOString().slice(0, 10);
  const gone = candidates.filter((row) => ing.isGoneAnswer(row, answers.get(row.apply_url)));
  const marked = options.check ? 0 : ing.markGoneRows(gone, answers, today);
  return { doc, rows, candidates: candidates.length, gone, marked, stats, refused: [...refused] };
}

async function main() {
  const args = parseArgs(process.argv);
  const result = await markDeadLinks(args);
  const line = `[dead links] ${result.candidates} apply target(s) asked in ${result.stats.requests} request(s): `
    + `${result.gone.length} answered gone twice, ${result.candidates - result.gone.length} live or unprovable`
    + `${result.refused.length ? `; ${result.refused.join(', ')} refused and was left alone` : ''}`;
  console.log(line);
  for (const row of result.gone) console.log(`  GONE ${row.source} | ${row.company} | ${row.title} | ${row.apply_url}`);
  if (args.check) {
    if (result.gone.length) {
      console.error(`[dead links] ${result.gone.length} row(s) still offer a dead apply target; run without --check to mark them`);
      process.exit(1);
    }
    console.log('[dead links] every row that answered gone is already marked');
    return;
  }
  if (!result.marked) {
    console.log('[dead links] nothing to mark');
    return;
  }
  /* The rows are written in the order the export writes them, not in the order this script
     happened to touch them. markGoneRows appends `stale` and `stale_since` to the object it is
     given, which puts them after `last_seen`; the export's shaper places them where JOB_ORDER puts
     them, before it. data-diff compares a row field by field in order, so a marker that skipped
     this step produced ten rows that differed from the export only in key order - a drift the
     round trip was accused of, when the round trip was carrying the mark correctly all along. */
  ing.writeDataset({ ...result.doc, jobs: ing.orderJobRows(result.doc.jobs) }, { shipped: SHIPPED, registry: REGISTRY });
  const rebuilt = rebuildCounts();
  fs.writeFileSync(COUNTS, `${JSON.stringify(rebuilt, null, 1)}\n`);
  console.log(`[dead links] marked ${result.marked} row(s) in both copies, and rebuilt counts.json from the rows`);
}

module.exports = { markDeadLinks, rebuildCounts };

if (require.main === module) {
  main().catch((err) => { console.error('[dead links] failed:', err.message); process.exit(1); });
}
