'use strict';
/* GET /internships is one list built from two tables: the catalogue in internships, and the
 * employer postings an admin approved in employer_postings. The approved ones lead the list, and
 * they are placed before the page window is cut - not appended to each page after it.
 *
 * Appending was measured on the real stack at 992e1aaf: ?limit=200 answered 201 rows on page 1 and
 * 133 on page 2, 334 rows for 333 ids, with the one approved posting the last row of both pages. So
 * a row was served once per page, a page carried one row more than it asked for, and the row a
 * student was looking for sat behind the whole catalogue on whatever page it turned up on.
 *
 * No MySQL server is involved: the pool is the only thing replaced, and it answers what the real
 * queries answer - the catalogue slice for the LIMIT/OFFSET the route asked for, and the approved
 * rows for the postings query.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const express = require('express');

const CATALOGUE_SIZE = 5;
const APPROVED = {
  posting_id: 'posting-approved-a-minute-ago',
  title: 'Approved a minute ago',
  org: 'Ajax Systems',
  kind: 'internship',
  faculty: 'computing',
  location: 'Cairo, Egypt',
  deadline: null,
  apply_url: 'https://example.test/apply',
  description: 'Approved by an administrator seconds before this read.',
  seat: null,
  status: 'approved_permanent',
  decided_at: '2026-12-11 22:40:00',
  decided_by: 1,
  employer_user_id: 7,
  employer_name: 'Ajax Systems',
  created_at: '2026-12-11 22:39:00',
};

function catalogueRow(i) {
  return {
    id: i + 1,
    external_id: `opp-catalogue-${i}`,
    title: `Catalogue row ${i}`,
    org_name: `Organisation ${i}`,
    org_logo_text: 'OR',
    type: 'internship',
    discipline: 'computing',
    faculty_track: 'computing',
    target_faculty: 'computing',
    description: `Row ${i}`,
    deadline: '2030-01-0' + ((i % 9) + 1),
    apply_url: 'https://example.test/' + i,
    stipend: null,
    term: null,
    location: 'Cairo, Egypt',
    verified: 1,
    region: 'MENA',
    language: 'English',
    start_date: null,
    end_date: null,
    applicants_count: 0,
    image_url: null,
    verified_at: null,
    provider_slug: null,
  };
}

const CATALOGUE = Array.from({ length: CATALOGUE_SIZE }, (_, i) => catalogueRow(i));

/* One stub for the whole file, reading a state object the tests change: the route destructures
   queryAll/one when it loads, so re-stubbing require.cache later would not reach it. */
const STATE = { approved: [APPROVED], asked: [], noPostingsTable: false };

function resetState() {
  STATE.approved = [APPROVED];
  STATE.asked = [];
  STATE.noPostingsTable = false;
}

function stubDb(state) {
  const mysqlPath = require.resolve(path.join(__dirname, '..', '..', 'backend', 'db', 'mysql'));
  const mongoPath = require.resolve(path.join(__dirname, '..', '..', 'backend', 'db', 'mongo'));
  require.cache[mysqlPath] = {
    id: mysqlPath,
    filename: mysqlPath,
    loaded: true,
    exports: {
      queryAll: async (sql) => {
        if (/FROM employer_postings/.test(sql)) {
          if (state.noPostingsTable) {
            const err = new Error("Table 'huntyourtrack.employer_postings' doesn't exist");
            err.code = 'ER_NO_SUCH_TABLE';
            throw err;
          }
          return state.approved;
        }
        if (/FROM internship_skills/.test(sql)) return [];
        if (/FROM internships i/.test(sql)) {
          const m = sql.match(/LIMIT (\d+) OFFSET (\d+)/);
          const limit = m ? Number(m[1]) : CATALOGUE.length;
          const offset = m ? Number(m[2]) : 0;
          state.asked.push({ limit, offset });
          return CATALOGUE.slice(offset, offset + limit);
        }
        return [];
      },
      one: async (sql) => {
        if (/COUNT\(\*\)/.test(sql)) return { total: CATALOGUE.length };
        return null;
      },
    },
  };
  require.cache[mongoPath] = {
    id: mongoPath,
    filename: mongoPath,
    loaded: true,
    exports: { logEvent: async () => {} },
  };
}

let server;
let base;

test.before(async () => {
  stubDb(STATE);
  const routePath = require.resolve(path.join(__dirname, '..', '..', 'backend', 'routes', 'opportunities.api.routes'));
  delete require.cache[routePath];
  const router = require(routePath);
  const app = express();
  app.use(express.json());
  app.use('/api/v1', router);
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1/internships`;
});

test.after(() => { if (server) server.close(); });

async function page(n, limit) {
  const res = await fetch(`${base}?limit=${limit}&page=${n}`);
  assert.strictEqual(res.status, 200);
  return res.json();
}

test('the approved posting is the first row of page 1', async () => {
  const body = await page(1, 2);
  assert.strictEqual(body.total, CATALOGUE_SIZE + 1, 'the posting is counted in the total');
  assert.strictEqual(body.totalPages, 3, '6 rows at 2 a page is 3 pages');
  assert.strictEqual(body.opportunities[0].id, APPROVED.posting_id,
    `page 1 starts with the approved posting, not ${body.opportunities[0].id}`);
  assert.strictEqual(body.opportunities[1].id, 'opp-catalogue-0', 'the catalogue fills the rest of the page');
  assert.strictEqual(body.opportunities.length, 2, 'a full page is still exactly `limit` rows');
});

test('it is served once across every page, and no page carries more rows than it asked for', async () => {
  const seen = [];
  for (let n = 1; n <= 3; n += 1) {
    const body = await page(n, 2);
    assert.ok(body.opportunities.length <= 2,
      `page ${n} answered ${body.opportunities.length} rows for limit=2`);
    body.opportunities.forEach((opp) => seen.push(String(opp.id)));
  }
  assert.strictEqual(seen.length, CATALOGUE_SIZE + 1, `collected ${seen.length} rows for ${CATALOGUE_SIZE + 1} ids`);
  assert.strictEqual(new Set(seen).size, seen.length, `a row was served twice: ${seen.join(', ')}`);
  assert.strictEqual(seen.filter((id) => id === APPROVED.posting_id).length, 1, 'the posting is served once, not once per page');
  assert.strictEqual(seen[0], APPROVED.posting_id, 'and it is still the first row of the first page');
});

test('the window over the merged list asks the catalogue only for what the page still needs', async () => {
  resetState();
  STATE.approved = [APPROVED, Object.assign({}, APPROVED, { posting_id: 'posting-second' })];
  const first = await page(1, 3);
  assert.deepStrictEqual(first.opportunities.map((o) => o.id),
    ['posting-approved-a-minute-ago', 'posting-second', 'opp-catalogue-0'],
    'two postings then the top of the catalogue');
  assert.deepStrictEqual(STATE.asked[STATE.asked.length - 1], { limit: 1, offset: 0 },
    'the catalogue was asked for one row, not three, because the postings filled the rest');
  const second = await page(2, 3);
  assert.deepStrictEqual(second.opportunities.map((o) => o.id), ['opp-catalogue-1', 'opp-catalogue-2', 'opp-catalogue-3'],
    'page 2 is the catalogue shifted by the two postings, not the postings again');
});

test('the posting carries the date it was submitted, so a page can place it', async () => {
  const body = await page(1, 2);
  assert.strictEqual(body.opportunities[0].submittedAt, new Date(APPROVED.created_at).toISOString(),
    'submittedAt is on the row, not only on the employer page shape');
});

test('a database with no employer_postings table serves the catalogue in its own order', async () => {
  resetState();
  STATE.noPostingsTable = true;
  const body = await page(1, 2);
  assert.strictEqual(body.total, CATALOGUE_SIZE, 'the catalogue is counted without postings');
  assert.strictEqual(body.opportunities[0].id, 'opp-catalogue-0', 'the catalogue order is untouched when there is nothing to lead with');
  assert.strictEqual(body.opportunities.length, 2);
});
