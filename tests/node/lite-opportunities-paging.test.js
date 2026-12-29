'use strict';
/**
 * Paging over the opportunity list.
 *
 * The list is two collections behind one read path: the internships that ship in
 * frontend/data/opportunities.json, and the employer postings an admin approved, which live in
 * the lite state file. The approved ones used to be appended to every page after the slice, so a
 * posting came back once per page and any count built by summing pages was too high - measured on
 * the merged tree as 311 rows for 310 unique ids at limit=200, and the same posting three times
 * across boundaries at limit=100.
 *
 * What this asserts, at both page sizes: the rows collected across every page equal the unique ids
 * (no row served twice) and equal the total the server reports (no row invented, none dropped).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-paging-${process.pid}.json`);
process.env.SEED_DEMO_ADMIN = 'true';
process.env.LITE_ADMIN_PASSWORD = 'HuntYourTrack2026!';

const { createApp } = require('../../backend/app');

const DATA_DIR = path.join(__dirname, '..', '..', 'frontend', 'data');
const INTERNSHIPS = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'opportunities.json'), 'utf8')).length;
// Three approved postings is enough to collide with a boundary at limit 100 and at limit 200:
// 309 + 3 = 312 rows, so both page sizes need more than one page.
const APPROVED = 3;

function posting(i) {
  const now = new Date().toISOString();
  return {
    posting_id: `post-paging-${i}`,
    employer_user_id: 3,
    employer_name: 'Paging Employer',
    title: `Paging Proof Posting ${i}`,
    org: 'Paging Proof',
    kind: 'job',
    faculty: 'computers-ai',
    location: 'Cairo, Egypt',
    deadline: '2030-01-01',
    apply_url: `https://huntyourtrack.local/paging-proof-${i}`,
    description: 'A posting that exists to sit on a page boundary.',
    seat: 1,
    status: 'approved_permanent',
    decided_by: 1,
    decided_at: now,
    created_at: now,
  };
}

let server;
let base;

test.before(async () => {
  const state = {
    users: [],
    sessions: [],
    follows: [],
    saves: [],
    notifications: [],
    reports: [],
    threads: [],
    messages: [],
    roadmaps: {},
    applications: [],
    postings: Array.from({ length: APPROVED }, (_, i) => posting(i + 1)),
    pulledCourses: [],
    approvalLog: [],
    seq: 1,
  };
  fs.writeFileSync(process.env.LITE_STATE_FILE, JSON.stringify(state, null, 2));
  const app = createApp({ mode: 'lite' });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
});

async function page(limit, pageNo) {
  const res = await fetch(`${base}/api/v1/opportunities?limit=${limit}&page=${pageNo}`);
  assert.equal(res.status, 200, `GET page ${pageNo} at limit ${limit}`);
  return res.json();
}

for (const limit of [100, 200]) {
  test(`every row is served exactly once across pages at limit=${limit}`, async () => {
    const first = await page(limit, 1);
    const total = first.total;
    const pages = first.totalPages;
    assert.equal(total, INTERNSHIPS + APPROVED, 'the total counts the internships plus the approved postings');

    const ids = [];
    for (let p = 1; p <= pages; p += 1) {
      const body = p === 1 ? first : await page(limit, p);
      for (const row of body.opportunities || []) ids.push(String(row.id));
    }

    const unique = new Set(ids);
    const duplicated = ids.filter((id, i) => ids.indexOf(id) !== i);
    assert.deepEqual(
      duplicated.slice(0, 5), [],
      `no row may be served twice; ${ids.length} rows came back for ${unique.size} ids (limit ${limit})`
    );
    assert.equal(ids.length, total, `rows collected (${ids.length}) must equal the reported total (${total})`);
    assert.equal(unique.size, total, `unique ids (${unique.size}) must equal the reported total (${total})`);
  });
}
