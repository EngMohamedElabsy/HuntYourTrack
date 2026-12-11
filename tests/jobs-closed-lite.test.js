'use strict';
/**
 * A posting the collector marked closed leaves the catalogue, and stays resolvable by id.
 *
 * The mark exists upstream: scripts/ingestion/ats-jobs-ingestion.js writes `stale: true` and
 * `stale_since` on a row whose own page answered 404 or 410, and the full-mode API answers only
 * `stale = 0` rows. The lite store used to answer `stale: 0` for every row it read, so the demo
 * server listed and counted postings the site had already dropped, and the two modes disagreed
 * about the same file.
 *
 * The shipped dataset has no stale row most days, so this suite links a copy of it into a temp
 * directory, marks one real row the way the collector does, and starts the app on that copy.
 * Hard links keep the copy free: the files are read, never written.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SHIPPED = path.join(__dirname, '..', 'frontend', 'data');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-closed-'));

(function linkTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) linkTree(source, target);
    else fs.linkSync(source, target);
  }
})(SHIPPED, DATA);

const FILE = path.join(DATA, 'jobs-live.json');
const doc = JSON.parse(fs.readFileSync(FILE, 'utf8'));
// a real row from the shipped file, marked the way markGoneRows marks one
const closedRow = doc.jobs.find((row) => row && row.apply_url && row.source === 'lever') || doc.jobs[0];
closedRow.stale = true;
closedRow.stale_since = '2026-12-11';
closedRow.verification = 'page answered HTTP 404 on 2026-12-11';
fs.unlinkSync(FILE);
fs.writeFileSync(FILE, JSON.stringify(doc));

const { jobExternalId } = require('../backend/lib/job-identity');
const CLOSED_ID = jobExternalId(closedRow);
const CLOSED_TITLE = closedRow.title;

// the store keys postings by their external id and keeps the first row it sees for one, exactly
// as backend/lite/store.js does, so the expected total is counted the same way
const seen = new Set();
for (const row of doc.jobs) {
  const id = jobExternalId(row);
  if (id) seen.add(id);
}
const ROWS_BY_ID = new Map();
for (const row of doc.jobs) {
  const id = jobExternalId(row);
  if (id && !ROWS_BY_ID.has(id)) ROWS_BY_ID.set(id, row);
}
const LIVE_TOTAL = [...ROWS_BY_ID.values()].filter((row) => !row.stale).length;
const ALL_TOTAL = ROWS_BY_ID.size;
const STALE_TOTAL = ALL_TOTAL - LIVE_TOTAL;

process.env.DATABASE_MODE = 'lite';
process.env.DATA_DIR = DATA;
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-closed-state-${process.pid}.json`);

const { createApp } = require('../backend/app');

let server;
let base;

test.before(async () => {
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
  fs.rmSync(DATA, { recursive: true, force: true });
});

async function json(pathname) {
  const res = await fetch(base + pathname);
  return { status: res.status, body: await res.json() };
}

test('the fixture holds a closed posting, and the rest of the copy is live', () => {
  assert.ok(closedRow && closedRow.stale === true, 'the row this suite marks is closed');
  assert.ok(STALE_TOTAL >= 1, 'the copy carries at least the one row this suite marked');
  assert.equal(LIVE_TOTAL, ALL_TOTAL - STALE_TOTAL);
});

test('the catalogue does not list a closed posting, and its total says so', async () => {
  const jobs = await json('/api/v1/jobs?limit=1');
  assert.equal(jobs.status, 200);
  assert.equal(jobs.body.total, LIVE_TOTAL, 'the list total counts the postings it offers');
  assert.ok(jobs.body.total < ALL_TOTAL);

  const search = await json(`/api/v1/jobs?q=${encodeURIComponent(CLOSED_TITLE)}&limit=100`);
  assert.equal(search.status, 200);
  const titles = search.body.jobs.map((job) => job.title);
  assert.ok(!search.body.jobs.some((job) => job.id === CLOSED_ID),
    'the closed posting is not in the answer: ' + JSON.stringify(titles.slice(0, 3)));
});

test('the closed posting still resolves by its own id, and says it is closed', async () => {
  const detail = await json(`/api/v1/jobs/${encodeURIComponent(CLOSED_ID)}`);
  assert.equal(detail.status, 200, 'a save or a shared link points at this id, so it keeps answering');
  assert.equal(detail.body.job.id, CLOSED_ID);
  assert.equal(detail.body.job.stale, true);
  assert.equal(detail.body.job.stale_since, '2026-12-11');
});

test('the totals a page reads count the catalogue, not the file', async () => {
  const stats = await json('/api/v1/stats');
  assert.equal(stats.status, 200);
  assert.equal(stats.body.jobs.total, LIVE_TOTAL);
  assert.equal(stats.body.verification.either, LIVE_TOTAL);
  const health = await json('/api/v1/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.data.counts.jobs, LIVE_TOTAL);
});
