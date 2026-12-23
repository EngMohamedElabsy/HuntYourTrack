#!/usr/bin/env node
/*
 * Whether the jobs catalogue still holds a posting the employer has taken down.
 *
 * The internships catalogue has had this pass since 2026-12-12 (scripts/ci/opportunity-link-health.js).
 * The jobs catalogue had none: its only check is the ingestion's stale probe, which asks about a
 * bounded number of rows per run and reads a single page's status. Measured on origin/main bc5d687a,
 * 2026-12-15, by asking every one of the 2,500 shipped apply URLs once: 15 named a posting that is
 * gone. Six of those 15 had been returned by their own ATS feed that same night and carried
 * "ATS feed returned this posting on 2026-12-15" - the feed lists a posting after the employer has
 * closed it, so a row's verification sentence is not evidence that the posting exists. That is what
 * made this invisible, and it is why the verdict here comes from the board's own inventory.
 *
 * The rules are the internships pass's rules, imported rather than copied: a row is
 *
 *   open       the board lists this posting: its id is in the inventory, or its title is
 *   repointed  the id is gone but a posting with the same title is on the board, so the row is
 *              moved to the live posting instead of being thrown away
 *   closed     the board answered with its full inventory and lists neither the id nor the title
 *   unproven   the board did not answer, answered with a partial list, or is not a board this pass
 *              reads (Workable's apply links carry no account name, Amazon and Recruitee have no
 *              inventory endpoint this pass reads): nothing is written, because unprovable is not
 *              closed. A 403 from a datacentre is a refusal, never a closed posting.
 *
 *   node scripts/ci/job-link-health.js             # check and rewrite
 *   node scripts/ci/job-link-health.js --check     # exit 1 if a shipped row is closed
 *   node scripts/ci/job-link-health.js --dry-run   # print the verdicts, write nothing
 */
'use strict';
const fs = require('fs');
const path = require('path');

const { boardOf, classifyRow, postingUrl, inventoryFor } = require('./opportunity-link-health.js');
const { countsFromFiles } = require('../../backend/lib/counts-from-files.js');

const ROOT = path.resolve(__dirname, '..', '..');
const SHIPPED = path.join(ROOT, 'frontend', 'data', 'jobs-live.json');
const REGISTRY = path.join(ROOT, 'database', 'registry', 'jobs-live.json');
const ARCHIVE = path.join(ROOT, 'database', 'registry', 'closed-job-postings.json');
const SHIPPED_ARCHIVE = path.join(ROOT, 'frontend', 'data', 'closed-job-postings.json');
const COUNTS = path.join(ROOT, 'frontend', 'data', 'counts.json');
const TODAY = new Date().toISOString().slice(0, 10);

/* Each file keeps the shape it already had: rewriting a two-space file with one space turns a
   fifteen-row change into a diff of the whole file, which is how a reviewer stops reading it. */
function writeLike(file, value) {
  let prior = '';
  try { prior = fs.readFileSync(file, 'utf8'); } catch (err) { /* a new file */ }
  const match = /^[\[\{]\n( +)["\[]/.exec(prior);
  const indent = match ? match[1].length : 2;
  const trailing = prior && !prior.endsWith('\n') ? '' : '\n';
  fs.writeFileSync(file, JSON.stringify(value, null, indent) + trailing);
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { return fallback; }
}

/* Lever's postings API answers with every posting and its whole description: measured 2026-12-15,
   35,038,812 bytes for tsmg, 7,393,388 for weloglobal and 6,068,194 for palantir. The reader shared
   with the internships pass caps a body at 4MB, so those three boards did not parse and read as
   silence - 350 rows written down as unproven, and a live board looking dead. The address was never
   wrong: the slug in jobs.lever.co/{org}/{id} is the API token. So Lever is read here, with no cap
   small enough to truncate a board, and only the two fields a verdict needs are kept. */
const https = require('https');
function leverInventory(org) {
  return new Promise((resolve) => {
    const req = https.get(`https://api.lever.co/v0/postings/${org}?mode=json`,
      { headers: { 'User-Agent': 'HuntYourTrack link health (jobs)', Accept: 'application/json' } }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          if (res.statusCode !== 200) return resolve({ status: res.statusCode, postings: [], complete: false });
          let body;
          try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (err) {
            return resolve({ status: 0, postings: [], complete: false });
          }
          if (!Array.isArray(body)) return resolve({ status: 0, postings: [], complete: false });
          resolve({ status: 200, postings: body.map((j) => ({ id: String(j.id), title: String(j.text || '') })), complete: true });
        });
      });
    req.on('error', () => resolve({ status: 0, postings: [], complete: false }));
    req.setTimeout(90000, () => { req.destroy(); resolve({ status: 0, postings: [], complete: false }); });
  });
}

/* A posting with no country of its own is the bucket the product already names "Remote / global"
 * (backend/lib/counts-from-files.js:55, scripts/ingestion/ats-jobs-ingestion.js:1822,
 * scripts/ci/verify-data-counts.js:648, and the pages that print it). This function used to call the
 * same rows "Unknown", so a pass that rewrote meta.by_country renamed the bucket: on 23 December the
 * shipped file said "Remote / global": 724 and the registry copy said "Unknown": 724, the same 2,266
 * rows in both, and the export then reported the two files as differing before it had written
 * anything. One bucket, one name. */
const NO_COUNTRY = 'Remote / global';

function byCountry(jobs) {
  const out = {};
  for (const j of jobs) {
    const k = String(j.country || '').trim() || NO_COUNTRY;
    out[k] = (out[k] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

async function main() {
  const check = process.argv.includes('--check');
  const dry = process.argv.includes('--dry-run');
  const data = readJson(SHIPPED, null);
  if (!data || !Array.isArray(data.jobs)) throw new Error('jobs-live.json does not hold a jobs list');
  const jobs = data.jobs;

  /* One board at a time. The first version started every board's request while awaiting them one
     by one, so 49 boards were asked at once and the ones that answered 429 were written down as
     unproven - a measurement of our own impatience rather than of the posting. A pass that runs
     nightly can afford a second per board. */
  const boards = new Map();
  const order = [];
  for (const row of jobs) {
    const board = boardOf(row.apply_url);
    if (!board) continue;
    const key = `${board.kind}|${board.org}`;
    if (!boards.has(key)) { boards.set(key, null); order.push({ key, board }); }
  }
  /* A board that did not answer is asked again before it is written down as unproven. Measured
     2026-12-15: twelve Lever boards answered nothing to a pass that ran beside a sweep of 2,500
     apply URLs, and 350 rows were unproven for it; asked again a minute later, all three boards
     checked answered 200 with their postings. The slug in jobs.lever.co/{org}/{id} is the API
     token, so there was nothing to fix in the address - only the impatience. */
  const ask = (board) => (board.kind === 'lever' ? leverInventory(board.org) : inventoryFor(board));
  for (const { key, board } of order) {
    let inventory = await ask(board);
    if (!inventory || Number(inventory.status) !== 200 || !inventory.complete) {
      await new Promise((r) => setTimeout(r, 2000));
      inventory = await ask(board);
    }
    boards.set(key, inventory);
  }
  const verdicts = [];
  for (const row of jobs) {
    const board = boardOf(row.apply_url);
    if (!board) {
      verdicts.push({ row, board: null, verdict: { state: 'unproven', why: 'the link is not on a board this pass reads' } });
      continue;
    }
    const inventory = boards.get(`${board.kind}|${board.org}`);
    verdicts.push({ row, board, inventory, verdict: classifyRow(row, board, inventory) });
  }

  const tally = verdicts.reduce((acc, v) => { acc[v.verdict.state] = (acc[v.verdict.state] || 0) + 1; return acc; }, {});
  console.log('job link health: ' + JSON.stringify(tally) + ' of ' + jobs.length + ' rows, ' + boards.size + ' board(s) asked');
  const unread = new Set(verdicts.filter((v) => !v.board).map((v) => {
    try { return new URL(v.row.apply_url).hostname; } catch (err) { return '(no url)'; }
  }));
  if (unread.size) console.log('  not read by this pass: ' + [...unread].sort().join(', '));
  const reasons = {};
  for (const v of verdicts) if (v.verdict.state === 'unproven') reasons[v.verdict.why] = (reasons[v.verdict.why] || 0) + 1;
  for (const [why, n] of Object.entries(reasons).sort((a, b) => b[1] - a[1])) console.log(`  unproven x${n}: ${why}`);
  for (const v of verdicts) {
    if (v.verdict.state === 'closed' || v.verdict.state === 'repointed') {
      console.log(`  ${v.verdict.state.toUpperCase()} ${v.row.company} | ${v.row.title} | ${v.verdict.why}`);
    }
  }

  if (check) {
    const closed = verdicts.filter((v) => v.verdict.state === 'closed');
    const repointed = verdicts.filter((v) => v.verdict.state === 'repointed');
    if (closed.length) {
      console.error(`CLOSED-POSTING: ${closed.length} shipped job row(s) name a posting the board no longer lists`);
      for (const v of closed) console.error(`  ${v.row.company} | ${v.row.title} | ${v.row.apply_url} | ${v.verdict.why}`);
    }
    if (repointed.length) {
      console.error(`STALE-POSTING-LINK: ${repointed.length} job row(s) point at a posting id the board has retired while the role is still open`);
      for (const v of repointed) console.error(`  ${v.row.company} | ${v.row.title} | ${v.verdict.why}`);
    }
    if (closed.length || repointed.length) process.exit(1);
    console.log('the shipped jobs catalogue holds no posting the boards have taken down');
    return;
  }
  if (dry) return;

  /* The archive keeps every closed row whole, with the answer that closed it, and is the list the
     ingestion reads before it writes a row back: an employer who reposts the role takes its row out
     of here, and a feed that keeps listing a closed posting cannot put it back on the site. */
  let archive = readJson(ARCHIVE, { generated: TODAY, note: '', rows: [] });
  if (!Array.isArray(archive.rows)) archive.rows = [];
  const archived = new Map(archive.rows.map((r) => [String(r.apply_url || ''), r]));

  const kept = [];
  const archivedThisRun = [];
  const repointedRows = [];
  const duplicatesThisRun = [];
  /* every address the catalogue already holds, so a repoint cannot land on one of them */
  const liveUrls = new Set(jobs.map((r) => String(r.apply_url || '')));
  for (const v of verdicts) {
    const key = String(v.row.apply_url || '');
    if (v.verdict.state === 'closed') {
      if (!archived.has(key)) {
        archivedThisRun.push({
          company: v.row.company || '',
          title: v.row.title || '',
          apply_url: key,
          board: v.board ? `${v.board.kind} ${v.board.org}` : '',
          why: v.verdict.why,
          checkedAt: TODAY,
        });
      }
      archived.set(key, {
        ...v.row,
        closure: {
          state: 'closed',
          verdict: 'not_on_board',
          checkedAt: TODAY,
          board: v.board ? `${v.board.kind} ${v.board.org}` : '',
          why: v.verdict.why,
        },
      });
      continue;
    }
    if (v.verdict.state === 'repointed' && v.verdict.posting) {
      const url = postingUrl(v.board, v.verdict.posting.id);
      /* The board has retired this row's id and serves the role under an id another row already
         names. Repointing it would leave two rows on one posting, and a save, a bookmark or an
         application names a row by its posting address: two rows sharing one address means the
         student's save lands on whichever row wins. Measured 2026-12-15: four such pairs, every
         one of them made by this pass repointing a row onto a posting that was already shipped.
         The duplicate goes to the archive instead of into the list. */
      if (url && liveUrls.has(url)) {
        archived.set(key, {
          ...v.row,
          closure: {
            state: 'duplicate',
            verdict: 'already_listed',
            checkedAt: TODAY,
            board: v.board ? `${v.board.kind} ${v.board.org}` : '',
            why: `the board serves this role at ${url}, which another row in the catalogue already names`,
          },
        });
        duplicatesThisRun.push({ company: v.row.company || '', title: v.row.title || '', apply_url: key, at: url, why: 'duplicate of a posting already listed' });
        continue;
      }
      /* The board has retired this row's id and serves the role under a new one. The row is not moved
         onto it: a row's address is the key its description shard, its saves and its applications are
         written under, so changing it here leaves the shard describing a posting the row no longer
         names (verify-data-counts: "the shard text does not continue its excerpt", three rows) and the
         posting landing in the table twice. The row goes to the archive with the address the board
         serves now, and the next ingestion writes the live posting as its own row from the feed.
         The internships pass repoints because an internship row carries no shard. */
      if (url) {
        archived.set(key, {
          ...v.row,
          closure: {
            state: 'moved',
            verdict: 'id_retired_role_still_open',
            checkedAt: TODAY,
            board: v.board ? `${v.board.kind} ${v.board.org}` : '',
            nowAt: url,
            why: `the board no longer lists posting ${v.board.id} and serves "${v.verdict.posting.title}" at ${url}`,
          },
        });
        repointedRows.push({
          company: v.row.company || '',
          title: v.row.title,
          at: TODAY,
          oldUrl: key,
          newId: v.verdict.posting.id,
          newUrl: url,
          why: v.verdict.why,
        });
        continue;
      }
    }
    if (v.verdict.state === 'open' && archived.has(key)) archived.delete(key);
    kept.push(v.row);
  }

  /* One posting, one row. Two rows on one address is the fault this pass itself made when it
     repointed a row onto a posting that was already shipped: a save or an application names a row by
     its address, so two rows sharing one means the student's save lands on whichever row wins. The
     first row keeps the posting, the rest go to the archive with the reason. */
  const seenUrl = new Set();
  const unique = [];
  for (const row of kept) {
    const url = String(row.apply_url || '');
    if (url && seenUrl.has(url)) {
      archived.set(url + '#' + String(row.title || ''), {
        ...row,
        closure: { state: 'duplicate', verdict: 'already_listed', checkedAt: TODAY, why: `another row in the catalogue already names ${url}` },
      });
      duplicatesThisRun.push({ company: row.company || '', title: row.title || '', apply_url: url, why: 'duplicate of a posting already listed' });
      continue;
    }
    if (url) seenUrl.add(url);
    unique.push(row);
  }
  kept.length = 0;
  kept.push(...unique);

  archive = {
    generated: TODAY,
    rows: [...archived.values()].sort((a, b) => String(a.apply_url).localeCompare(String(b.apply_url))),
    repointed: repointedRows.sort((a, b) => String(a.apply_url || a.oldUrl).localeCompare(String(b.apply_url || b.oldUrl))),
    counts: { archived: archived.size, repointed: repointedRows.length, duplicates: duplicatesThisRun.length, catalogue: kept.length },
    note: 'Job postings removed from the jobs catalogue because the employer\'s own board no longer lists them. The verdict comes from the board\'s inventory (Greenhouse boards API, Lever postings API, Ashby job-board API, SmartRecruiters postings API), not from the status a page returned and not from the feed that returned the row: measured 2026-12-15, 6 of the 15 closed rows had been returned by their own feed that night. A row that names a board this pass does not read is left alone as unproven. Written by scripts/ci/job-link-health.js; scripts/ingestion/ats-jobs-ingestion.js refuses to write a row back while it is listed here.',
  };

  writeLike(ARCHIVE, archive);
  writeLike(SHIPPED_ARCHIVE, archive);
  data.jobs = kept;
  data.meta = data.meta || {};
  data.meta.rows_shipped = kept.length;
  data.meta.total = kept.length;
  data.meta.by_country = byCountry(kept);
  /* meta.boards[].included is documented in this file's own notes as "how many of each board are
     here", so it counts rows in the file and not what the board offered: `returned` is that. A pass
     that removes rows has to bring it down with them, or the file says a board holds 160 rows while
     holding 158. Recomputed from the rows that survived, per board, never lowered by hand. */
  if (Array.isArray(data.meta.boards)) {
    for (const board of data.meta.boards) {
      const company = String(board.company || '').trim();
      const source = String(board.source || '').trim();
      board.included = kept.filter((row) => String(row.source || '') === source
        && (company ? String(row.company || '') === company : true)).length;
    }
  }
  data.meta.link_health = {
    checked: TODAY,
    boards_asked: boards.size,
    closed_removed: archivedThisRun.length,
    repointed: repointedRows.length,
    unproven: tally.unproven || 0,
    note: 'The verdict is the board\'s own inventory, not a page status and not the feed. A row on a board this pass does not read stays as it is and is counted as unproven.',
  };
  writeLike(SHIPPED, data);
  if (fs.existsSync(REGISTRY)) writeLike(REGISTRY, data);
  /* The counts are not this pass's arithmetic. counts.json is a pure function of the files it
     counts (backend/lib/counts-from-files.js), the export builds it with that function and
     scripts/ci/verify-data-counts.js holds the shipped file to it. This pass used to set
     counts.jobs = kept.length and nothing else, so after it ran the file said 2,266 jobs while the
     same function counted 2,264 (livePostings drops a row whose posting has no live apply link),
     jobsAtsFeed still carried the previous run's figure, and jobsByCountry still carried the map of
     a catalogue 161 rows larger. Recompute the job figures with the one function rather than a
     second opinion about what a count is. */
  const counts = readJson(COUNTS, null);
  if (counts) {
    const fresh = countsFromFiles({
      courses: readJson(path.join(ROOT, 'frontend', 'data', 'courses-catalog.json')),
      providers: readJson(path.join(ROOT, 'frontend', 'data', 'providers.json')),
      listings: readJson(path.join(ROOT, 'frontend', 'data', 'provider-courses.json')),
      opportunities: readJson(path.join(ROOT, 'frontend', 'data', 'opportunities.json')),
      arabic: readJson(path.join(ROOT, 'frontend', 'data', 'courses-arabic.json')),
      logos: readJson(path.join(ROOT, 'frontend', 'data', 'provider-logos.json')),
      jobsFile: data,
    });
    counts.jobs = fresh.jobs;
    counts.jobsPageChecked = fresh.jobsPageChecked;
    counts.jobsAtsFeed = fresh.jobsAtsFeed;
    counts.jobsByCountry = fresh.jobsByCountry;
    writeLike(COUNTS, counts);
  }
  console.log(`catalogue ${kept.length} row(s), archived ${archived.size}, repointed ${repointedRows.length}, duplicates ${duplicatesThisRun.length}, ${archivedThisRun.length} removed this run, ${tally.unproven || 0} unproven`);
}

if (require.main === module) {
  main().catch((err) => { console.error(err); process.exit(1); });
}

module.exports = { NO_COUNTRY, byCountry, leverInventory };
